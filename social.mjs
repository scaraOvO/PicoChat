import { randomUUID } from "node:crypto";
const streams = new Map();
export function stream(room) {
  if (!streams.has(room)) {
    if (streams.size >= 2048) streams.delete(streams.keys().next().value);
    streams.set(room, { log: [{ token: randomUUID() }] });
  }
  return streams.get(room);
}
export function changed(room, mid, days = false) {
  if (!mid) return streams.delete(room);
  const s = stream(room);
  s.log.push({ token: randomUUID(), mid });
  if (s.log.length > 128) s.log.shift();
  if (days) delete s.days;
}
export async function history(messages, room, uid, b, redact) {
  const log = stream(room).log,
    version = log.at(-1).token;
  const index = log.findIndex((x) => x.token === b.since);
  const ids =
    index < 0 ? null : [...new Set(log.slice(index + 1).map((x) => x.mid))];
  const paged = b.page === true && !ids;
  const before = Number.isSafeInteger(b.before) ? b.before : 0;
  const rows =
    ids?.length === 0
      ? []
      : await messages
          .find(
            {
              room,
              hidden: { $ne: uid },
              ...(paged && before ? { time: { $lt: before } } : {}),
              ...(ids ? { _id: { $in: ids } } : {}),
            },
            { projection: { hidden: 0 } },
          )
          .sort({ time: paged ? -1 : 1 })
          .limit(paged ? 41 : 0)
          .toArray();
  const more = paged && rows.length > 40;
  if (more) rows.pop();
  if (paged) rows.reverse();
  return { version, ids, more, rows: rows.map((m) => redact(m, uid)) };
}
const labels = {
  note: "共写",
  todo: "待办",
  timer: "倒计时",
  location: "位置",
  weather: "天气",
  music: "一起听",
  voice: "语音",
  contact: "名片",
};
export async function createCard(msg, w, { rooms, users, str, check }) {
  const kind = w.kind,
    uid = msg.from;
  check(typeof kind === "string" && Object.hasOwn(labels, kind));
  const card = { kind, rev: 0 };
  if (["music", "voice"].includes(kind)) {
    check(msg.file?.mime.startsWith("audio/"), "请使用 MP3、M4A 或 WAV");
    Object.assign(card, { position: 0, playing: false, stamp: Date.now() });
  } else {
    check(!msg.file);
    if (kind === "contact") {
      check(
        Number.isSafeInteger(w.uid) &&
          (uid === w.uid ||
            (await rooms.findOne({
              _id: [uid, w.uid].sort((a, b) => a - b).join("-"),
            }))),
      );
      const p = await users.findOne({ _id: w.uid, banned: { $ne: true } });
      check(p);
      card.uid = w.uid;
      card.title = p.nick;
    } else if (kind === "note") {
      card.value = str(w.value, 4000, 0);
    } else if (kind === "todo") {
      check(
        Array.isArray(w.items) && w.items.length > 0 && w.items.length <= 30,
      );
      card.items = w.items.map((x) => str(x, 120));
      card.done = [];
    } else {
      card.title = str(w.title, 80);
      if (kind === "timer") {
        check(
          Number.isSafeInteger(w.end) &&
            w.end > Date.now() &&
            w.end < 8640000000000000,
        );
        card.end = w.end;
      }
      if (kind === "location") {
        check(
          Number.isFinite(w.lat) &&
            Math.abs(w.lat) <= 90 &&
            Number.isFinite(w.lon) &&
            Math.abs(w.lon) <= 180,
        );
        card.lat = w.lat;
        card.lon = w.lon;
      }
      if (kind === "weather") {
        card.value = str(w.value, 80);
        if (w.forecast === true) card.forecast = true;
      }
    }
  }
  msg.widget = card;
  msg.text =
    "[" +
    labels[kind] +
    "] " +
    (card.title || (kind === "music" ? msg.file.name : ""));
}
// A single contiguous edit in Unicode code points. Refuse ambiguous overlapping changes.
function splice(base, next) {
  let start = 0,
    end = base.length,
    right = next.length;
  while (start < end && base[start] === next[start]) start++;
  while (end > start && right > start && base[end - 1] === next[right - 1]) {
    end--;
    right--;
  }
  return { start, end, insert: next.slice(start, right) };
}
export function merge(base, current, next, check) {
  if (base === current || current === next) return next;
  if (base === next) return current;
  const a = [...base],
    local = splice(a, [...next]),
    remote = splice(a, [...current]);
  check(
    local.end <= remote.start || remote.end <= local.start,
    "共写冲突，请核对两份内容",
  );
  const pos =
    local.start +
    (remote.end <= local.start
      ? remote.insert.length - remote.end + remote.start
      : 0);
  const out = [...current];
  out.splice(pos, local.end - local.start, ...local.insert);
  return out.join("");
}
export function updateCard(w, b, uid, check) {
  check(w);
  if (w.kind === "note") {
    check(
      [b.base, b.value].every((x) => typeof x === "string" && x.length <= 4000),
    );
    w.value = merge(b.base, w.value, b.value, check);
    check(w.value.length <= 4000);
  } else if (w.kind === "todo") {
    check(
      Number.isInteger(b.index) &&
        w.items[b.index] &&
        typeof b.done === "boolean",
    );
    w.done = w.done.filter((x) => x !== b.index);
    if (b.done) w.done.push(b.index);
  } else if (w.kind === "music") {
    check(
      typeof b.playing === "boolean" &&
        Number.isFinite(b.position) &&
        b.position >= 0 &&
        b.position <= 86400,
    );
    Object.assign(w, {
      playing: b.playing,
      position: b.position,
      stamp: Date.now(),
    });
  } else check(false);
  w.editor = uid;
  w.rev++;
  return w;
}
