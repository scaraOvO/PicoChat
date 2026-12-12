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
  return { call, ws, uid: me.uid };
}
const a = await account(0),
  b = await account(1),
  c = await account(2);
for (const x of [b, c]) {
  await a.call("request", { uid: x.uid });
  await assert.rejects(a.call("respond", { uid: x.uid, accept: true }));
  await x.call("respond", { uid: a.uid, accept: true });
}
const dm = (await b.call("state")).rooms[0]._id;
const { room } = await a.call("group", {
  title: "测试群",
  members: [b.uid, c.uid],
});
async function type(r, text, expect) {
  const result = new Promise((resolve) => {
    const fn = (m) => {
      const v = JSON.parse(m);
      if (v.type === "typing" && v.room === r) {
        b.ws.off("message", fn);
        resolve(v.text);
      }
    };
    b.ws.on("message", fn);
  });
  a.ws.send(JSON.stringify({ room: r, text }));
  assert.equal(await result, expect);
}
await type(dm, "你好", "你好");
await type(dm, "你", "你");
await type(dm, "", "");
await type(room, "保密", "…");
const manage = (x, cmd, y) => x.call("manage", { room, cmd, uid: y?.uid });
await assert.rejects(manage(b, "kick", c));
await manage(a, "admin", b);
await assert.rejects(manage(b, "mute", a));
await assert.rejects(manage(b, "delete"));
await manage(b, "mute", c);
await assert.rejects(c.call("send", { room, text: "abc" }));
await manage(b, "mute", c);
await c.call("send", { room, text: "abc" });
const backup = await c.call("export");
await c.call("clear", { room });
assert.equal((await c.call("history", { room })).rows.length, 0);
await assert.rejects(a.call("import", backup));
assert.equal((await c.call("import", backup)).count, 1);
assert.equal((await c.call("import", backup)).count, 0);
await manage(b, "kick", c);
await assert.rejects(c.call("history", { room }));
await manage(b, "leave");
await manage(a, "delete");
await b.call("profile", {
  nick: "用户2",
  invisible: true,
  avatar:
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
});
const v = (await a.call("state")).people.find((u) => u.uid === b.uid);
assert.equal(v.status, "离线");
assert.ok((await fetch(base + v.avatar)).ok);
await a.call("manage", { room: dm, cmd: "delete" });
assert.equal((await b.call("state")).rooms.length, 0);
await assert.rejects(b.call("admin"));
await a.call("admin", { cmd: "ban", uid: b.uid });
await assert.rejects(b.call("state"));
for (const x of [a, b, c]) x.ws.close();
console.log("PicoChat integration OK");
