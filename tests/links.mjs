import test from "node:test";
import assert from "node:assert/strict";
import {
  allowedAddress,
  linksFor,
  metadata,
  resolveCard,
} from "../preview.mjs";
const links = (text) => linksFor({ text });
test("plain, mixed and duplicate links", () => {
  assert.equal(links("github.com/scaraOvO/PicoChat")[0].host, "github.com");
  assert.equal(
    links("x.com/user/status/20")[0].url,
    "https://x.com/user/status/20",
  );
  assert.deepEqual(links("https://github.com/scaraOvO/PicoChat"), [
    {
      url: "https://github.com/scaraOvO/PicoChat",
      host: "github.com",
      only: true,
    },
  ]);
  assert.equal(
    links("推荐（https://example.org/wiki/Foo_(bar)）。")[0].url,
    "https://example.org/wiki/Foo_(bar)",
  );
  assert.equal(links("www.example.org  https://www.example.org/").length, 1);
  assert.equal(
    links("https://a.com https://b.com https://c.com https://d.com").length,
    3,
  );
  assert.equal(
    links("https://a.com/a?foo=1&bar=2#here")[0].url,
    "https://a.com/a?foo=1&bar=2#here",
  );
  for (const property of ["burn", "pat", "recalled"])
    assert.deepEqual(
      linksFor({ text: "https://www.example.org", [property]: true }),
      [],
    );
});
test("non-public targets and credentials", () => {
  for (const ip of [
    "0.0.0.0",
    "127.0.0.1",
    "192.168.0.12",
    "172.16.0.2",
    "169.254.169.254",
    "100.100.100.200",
    "168.63.129.16",
    "::1",
    "::ffff:127.0.0.1",
  ])
    assert.equal(allowedAddress(ip), false);
  for (const text of [
    "http://127.1",
    "http://0x7f000001/",
    "http://localhost",
    "http://[::1]",
    "https://abc:password@example.com",
    "https://example.org:9000",
    "file:///etc/hosts",
    "http://db.internal",
  ])
    assert.deepEqual(links(text), []);
  assert.equal(allowedAddress("8.8.8.8"), true);
});
test("parse metadata without executing markup", async () => {
  const html =
    '<title>Fallback</title><meta name="twitter:title" content="Tweet"><meta content="A &amp; B" property="og:title"><meta name="description" content="Test"><meta property="og:image" content="/img.jpg">';
  assert.deepEqual(metadata(html), {
    title: "A & B",
    description: "Test",
    image: "/img.jpg",
  });
  const calls = [];
  const result = await resolveCard(
    "https://example.org/",
    async (u, s, image) => {
      calls.push(u.href);
      if (image) throw Error("missing thumbnail");
      return { u, text: html };
    },
  );
  assert.deepEqual(calls, [
    "https://example.org/",
    "https://example.org/img.jpg",
  ]);
  assert.equal(result.title, "A & B");
  assert.equal(
    metadata("<title>Simple</title><p>Hello <b>world</b></p>").description,
    "Hello world",
  );
});
test("provider fallbacks and short links", async () => {
  for (const [url, data, expected] of [
    [
      "https://x.com/jack/status/20",
      { author_name: "Jack", html: "<p>Tweet</p>" },
      "Jack",
    ],
    [
      "https://www.bilibili.com/video/BV1xx411c7mD",
      { data: { title: "视频" } },
      "视频",
    ],
    ["https://youtu.be/dQw4w9WgXcQ?t=5", { title: "Video" }, "Video"],
  ]) {
    const card = await resolveCard(url, async () => ({
      text: JSON.stringify(data),
    }));
    assert.equal(card.title, expected);
    const fallback = await resolveCard(url, async (u) => {
      if (u.href !== url) throw Error();
      return { u, text: "<title>Page</title>" };
    });
    assert.equal(fallback.title, "Page");
  }
});
