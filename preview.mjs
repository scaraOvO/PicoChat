import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { Parser } from "htmlparser2";
import ipaddr from "ipaddr.js";
import { imageSize } from "image-size";

const clean = (v, n = 180) =>
  typeof v === "string"
    ? v
        .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069\s]+/gu, " ")
        .trim()
        .slice(0, n)
    : "";
export function allowedAddress(ip) {
  return (
    ipaddr.IPv4.isValid(ip) &&
    ipaddr.parse(ip).range() === "unicast" &&
    ip !== "168.63.129.16"
  );
}
function validate(u) {
  const host = u.hostname;
  if (
    !["http:", "https:"].includes(u.protocol) ||
    u.username ||
    u.password ||
    u.port ||
    !host.includes(".") ||
    host.endsWith(".") ||
    /\.(localhost|internal|local|home|lan|invalid|test)$/i.test(host) ||
    (ipaddr.isValid(host) && !allowedAddress(host)) ||
    u.href.length > 2048
  )
    throw Error("Unsupported URL");
  return u;
}
export function linksFor(m) {
  if (m.burn || m.recalled || m.pat || !m.text) return [];
  const result = [];
  for (const match of m.text.matchAll(
    /(?:https?:\/\/|(?<![\w@./])(?:www\.|(?:github\.com|x\.com|twitter\.com|youtube\.com|youtu\.be|bilibili\.com|b23\.tv)\/))[^\s<>"\x60「」【】。，“”！？；、]+/giu,
  )) {
    let value = match[0].replace(/[.,!?:;'’]+$/u, "");
    for (const [left, right] of [
      ["(", ")"],
      ["[", "]"],
      ["（", "）"],
    ]) {
      let excess = value.split(right).length - value.split(left).length;
      while (excess-- > 0 && value.endsWith(right)) value = value.slice(0, -1);
    }
    try {
      const u = validate(
        new URL(/^https?:/i.test(value) ? value : "https://" + value),
      );
      if (result.some((v) => v.url === u.href)) continue;
      result.push({
        url: u.href,
        host: u.hostname,
        only: m.text.trim() === value,
      });
      if (result.length === 3) break;
    } catch {}
  }
  return result;
}

// Resolve once per hop and connect to that address only. Never forward credentials.
async function request(u, signal, image = false) {
  validate(u);
  const answers = await lookup(u.hostname, { family: 4, all: true });
  if (!answers.length || answers.some((v) => !allowedAddress(v.address)))
    throw Error("Non-public address");
  signal.throwIfAborted();
  const res = await new Promise((resolve, reject) => {
    (u.protocol === "https:" ? https : http)
      .get(
        u,
        {
          signal,
          agent: false,
          family: 4,
          autoSelectFamily: false,
          lookup: (_host, _opts, done) => done(null, answers[0].address, 4),
          headers: {
            "User-Agent": "PicoChat/0.3 LinkPreview",
            Accept: image
              ? "image/*"
              : "text/html,application/xhtml+xml,application/json",
            "Accept-Encoding": "identity",
          },
        },
        resolve,
      )
      .on("error", reject);
  });
  try {
    const { statusCode: code, headers } = res;
    if ([301, 302, 303, 307, 308].includes(code) && headers.location)
      return { next: new URL(headers.location, u) };
    if (
      code !== 200 ||
      (headers["content-encoding"] &&
        headers["content-encoding"] !== "identity")
    )
      throw Error("Unavailable");
    const mime = (headers["content-type"] || "").toLowerCase();
    const binary = mime.startsWith("image/");
    if (
      image
        ? !binary
        : !binary &&
          !/^(text\/html|application\/(xhtml\+xml|json))\b/.test(mime)
    )
      throw Error("Unsupported type");
    const cap = binary ? 460800 : 327680;
    const chunks = [];
    let size = 0;
    for await (const buf of res) {
      if (size + buf.length > cap && binary) throw Error("Large image");
      chunks.push(buf.subarray(0, cap - size));
      size += buf.length;
      if (size >= cap) break;
    }
    const bytes = Buffer.concat(chunks);
    if (binary) return { bytes };
    let charset =
      mime.match(/charset=["']?([\w-]+)/)?.[1] ||
      bytes
        .subarray(0, 2048)
        .toString("latin1")
        .match(/charset=["']?([\w-]+)/i)?.[1] ||
      "utf-8";
    if (!/^(gbk|gb2312|big5|shift_jis|windows-1252|gb18030)$/i.test(charset))
      charset = "utf-8";
    return { text: new TextDecoder(charset).decode(bytes) };
  } finally {
    res.destroy();
  }
}
async function fetchPage(u, signal, image = false) {
  for (let hops = 0; hops < 5; hops++) {
    const result = await request(u, signal, image);
    if (!result.next) return { ...result, u };
    u = result.next;
  }
  throw Error("Redirect limit");
}

export function metadata(text) {
  const tags = new Map();
  let title = "",
    paragraph = "",
    capture = "";
  new Parser(
    {
      onopentag(tag, a) {
        if (tag === "title" || (tag === "p" && !paragraph)) capture = tag;
        if (tag === "meta" || tag === "link") {
          const k = (
            a.property ||
            a.name ||
            a.itemprop ||
            a.rel ||
            ""
          ).toLowerCase();
          const v = a.content || a.href;
          if (k && v && !tags.has(k)) tags.set(k, v);
        }
      },
      ontext(v) {
        if (capture === "title") title += v;
        if (capture === "p") paragraph += v;
      },
      onclosetag(tag) {
        if (tag === capture) capture = "";
      },
    },
    { decodeEntities: true },
  ).end(text);
  const get = (...keys) => keys.map((k) => tags.get(k)).find(Boolean);
  return {
    title: clean(get("og:title", "twitter:title", "headline", "name") || title),
    description: clean(
      get("og:description", "twitter:description", "description") || paragraph,
      280,
    ),
    image: get(
      "og:image:secure_url",
      "og:image",
      "og:image:url",
      "twitter:image",
      "twitter:image:src",
      "image_src",
      "image",
    ),
  };
}

function imageData(bytes) {
  const signature = bytes.subarray(0, 4).toString("hex");
  if (
    !signature.startsWith("ffd8ff") &&
    signature !== "89504e47" &&
    signature !== "52494646"
  )
    return;
  const { type, width, height } = imageSize(bytes);
  if (
    !["jpg", "png", "webp"].includes(type) ||
    width < 48 ||
    height < 48 ||
    !width ||
    !height ||
    width * height > 12000000
  )
    return;
  return bytes.toString("base64");
}
async function provider(u, signal, load) {
  const host = u.hostname.replace(/^(www|mobile|m)\./, "");
  const json = async (url) =>
    JSON.parse((await load(new URL(url), signal)).text);
  if (["youtube.com", "youtu.be", "music.youtube.com"].includes(host)) {
    const id =
      host === "youtu.be"
        ? u.pathname.split("/")[1]
        : u.searchParams.get("v") ||
          u.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
    if (!/^[\w-]{11}$/.test(id)) return;
    const v = await json(
      "https://www.youtube.com/oembed?format=json&url=" +
        encodeURIComponent("https://www.youtube.com/watch?v=" + id),
    );
    return {
      title: v.title,
      description: v.author_name,
      image: v.thumbnail_url,
    };
  }
  if (["x.com", "twitter.com"].includes(host)) {
    const id = u.pathname.match(/^\/(?:\w+|i\/web)\/status\/(\d+)/)?.[1];
    if (!id) return;
    const v = await json(
      "https://publish.twitter.com/oembed?omit_script=true&dnt=true&url=" +
        encodeURIComponent("https://twitter.com/i/status/" + id),
    );
    const body = metadata(v.html || "").description;
    if (body) return { title: v.author_name, description: body };
  }
  if (host === "bilibili.com") {
    const id = u.pathname.match(/^\/video\/(BV[\w]+|av\d+)/i)?.[1];
    if (!id) return;
    const v = await json(
      "https://api.bilibili.com/x/web-interface/view?" +
        (id.startsWith("av") ? "aid=" + id.slice(2) : "bvid=" + id),
    );
    if (v.data?.title)
      return {
        title: v.data.title,
        description: [v.data.owner?.name, v.data.desc]
          .filter(Boolean)
          .join(" · "),
        image: v.data.pic,
      };
  }
}
export async function resolveCard(url, load = fetchPage) {
  const original = validate(new URL(url));
  const signal = AbortSignal.timeout(8500);
  let base = original;
  let data = await provider(base, AbortSignal.timeout(3500), load).catch(
    () => null,
  );
  if (!data?.title) {
    const page = await load(original, signal);
    base = page.u;
    if (page.bytes)
      return {
        title: base.pathname.split("/").pop() || base.hostname,
        thumbnail: imageData(page.bytes),
      };
    data = metadata(page.text);
    if (base.hostname !== original.hostname) {
      const enriched = await provider(base, signal, load).catch(() => null);
      if (enriched?.title) data = enriched;
    }
  }
  const card = {
    title: clean(data.title),
    description: clean(data.description, 280),
  };
  if (
    base.hostname === "github.com" &&
    /^\/[^/]+\/[^/]+\/?$/.test(base.pathname) &&
    card.title.startsWith("GitHub - ")
  ) {
    const [name, ...details] = card.title.slice(9).split(": ");
    card.title = name;
    if (details.length) card.description = details.join(": ");
  }
  if (data.image) {
    try {
      const src = validate(new URL(data.image, base));
      const { bytes } = await load(src, signal, true);
      card.thumbnail = imageData(bytes);
    } catch {}
  }
  return card;
}

const cache = new Map(),
  pending = new Map();
export async function preview(url) {
  const u = validate(new URL(url));
  u.hash = "";
  const key = u.href;
  const hit = cache.get(key);
  if (hit?.expires > Date.now()) return hit.card;
  if (pending.has(key)) return pending.get(key);
  if (pending.size >= 10) return {};
  const task = resolveCard(key)
    .catch(() => ({}))
    .then((card) => {
      cache.delete(key);
      if (cache.size >= 40) cache.delete(cache.keys().next().value);
      cache.set(key, {
        card,
        expires: Date.now() + (card.title ? 3600000 : 120000),
      });
      return card;
    })
    .finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}
