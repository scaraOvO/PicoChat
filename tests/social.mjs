import assert from "node:assert/strict";
import { once } from "node:events";
import WebSocket from "ws";
import { readFileSync } from "node:fs";
const base = "http://127.0.0.1:18787",
  code = readFileSync(".env", "utf8").match(/ADMIN_CODE=(.+)/)[1];
async function api(token, op, data = {}) {
  const res = await fetch(base + "/api/" + op, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(data),
  });
  const v = await res.json();
  if (!res.ok) throw Error(v.error);
  return v;
}
async function account(i) {
  let name = "u" + Date.now() + i,
    password = "testOnlyPass9",
    data = {
      name,
      password,
      email: name + "@example.org",
      nick: "同名",
      code: i === 0 ? code : "",
    };
  await api("", "register", data);
  await assert.rejects(
    api("", "register", { ...data, name: name.toUpperCase() }),
  );
  const { token } = await api("", "login", data);
  const call = (op, d) => api(token, op, d);
  const { me } = await call("state");
  const ws = new WebSocket(base.replace("http", "ws") + "/live");
  await once(ws, "open");
  ws.send(JSON.stringify({ token }));
  await once(ws, "message");
  return { call, ws, uid: me.uid, name, password };
}
const a = await account(3),
  b = await account(4),
  c = await account(5);
try {
  await a.call("request", { uid: b.uid });
  await b.call("respond", { uid: a.uid, accept: true });
  const dm = (await a.call("state")).rooms[0].room;
  const room = dm,
    send = (d) => a.call("send", { room, ...d }),
    card = (widget) => send({ widget }),
    history = (since) => b.call("history", { room, since });
  const { mid } = await send({
    text: "保密 https://example.com",
    spoiler: true,
  });
  const start = await history();
  assert.equal(start.rows[0].text, "[剧透]");
  assert.equal(start.rows[0].links, undefined);
  assert.equal((await b.call("state")).rooms[0].last, "[剧透]");
  assert.deepEqual((await history(start.version)).rows, []);
  const edit = { room, mid, cmd: "edit", text: "更新" };
  await assert.rejects(b.call("message", edit));
  await a.call("message", edit);
  await assert.rejects(a.call("message", edit));
  assert.equal((await history(start.version)).rows[0].spoiler, "更新");
  const note = await card({ kind: "note", value: "abc" });
  const change = (who, data) =>
    who.call("widget", { room, mid: note.mid, base: "abc", ...data });
  await change(a, { value: "🌸abc" });
  const result = await change(b, { value: "abc!" });
  assert.equal(result.widget.value, "🌸abc!");
  await assert.rejects(change(c, { value: "123" }));
  await assert.rejects(change(a, { value: "xyz" }));
  const todo = await card({ kind: "todo", items: ["吃饭"] });
  assert.deepEqual(
    (await change(b, { mid: todo.mid, index: 0, done: true })).widget.done,
    [0],
  );
  await assert.rejects(
    card({ kind: "location", title: "bad", lat: 91, lon: 0 }),
  );
  await card({ kind: "timer", title: "test", end: Date.now() + 60000 });
  await card({ kind: "location", title: "test", lat: 0, lon: 0 });
  await card({ kind: "weather", title: "test", value: "晴" });
  await assert.rejects(card({ kind: "contact", uid: c.uid }));
  await card({ kind: "contact", uid: b.uid });
  assert.equal(
    (await a.call("friendQR", { base })).url,
    base + "/?friend=" + a.uid,
  );
  const data = Buffer.from("RIFF1234WAVE").toString("base64");
  const { key: file } = await a.call("upload", { data, name: "audio.wav" });
  await send({ file, widget: { kind: "voice" } });
  assert.equal((await b.call("download", { room, key: file })).data, data);
  const song = await send({ file, widget: { kind: "music" } });
  assert.equal(
    (await change(b, { mid: song.mid, position: 20, playing: true })).widget
      .position,
    20,
  );
  assert.equal((await b.call("stats", { room })).counts[0].voice, 1);
  assert.equal((await a.call("state")).rooms[0].shared, true);
  await b.call("pref", { room, typing: false });
  assert.equal((await a.call("state")).rooms[0].shared, false);
  await b.call("pref", { room, typing: true });
  const image = await a.call("upload", {
    name: "icon.png",
    data: readFileSync("public/icon.png").toString("base64"),
  });
  const shot = await send({ file: image.key });
  assert.equal((await b.call("album", { room })).rows[0]._id, shot.mid);
  await assert.rejects(c.call("album", { room }));
  await a.call("message", { room, mid: shot.mid, cmd: "recall" });
  assert.deepEqual((await b.call("album", { room })).rows, []);
  const snap = await history();
  await b.call("message", { room, mid, cmd: "delete" });
  const delta = await history(snap.version);
  assert.deepEqual(delta.ids, [mid]);
  assert.deepEqual(delta.rows, []);
  console.log(
    "Social integration OK",
    snap.rows.length,
    "rows →",
    JSON.stringify(delta).length,
    "bytes for delete",
  );
} finally {
  for (const x of [a, b, c]) x.ws.close();
}
