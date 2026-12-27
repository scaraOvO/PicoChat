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
  const room = (await a.call("state")).rooms[0].room;
  const send = { room, text: "重试", clientId: "example1" };
  const [x, y] = await Promise.all([
    a.call("send", send),
    a.call("send", send),
  ]);
  assert.ok(x.mid);
  assert.equal(x.mid, y.mid);
  const read = async (user) => (await user.call("history", { room })).rows;
  assert.equal((await read(b)).length, 1);
  const batch = { room, ids: [x.mid], cmd: "delete" };
  await assert.rejects(c.call("batch", batch));
  await assert.rejects(b.call("batch", { ...batch, ids: [x.mid, "bogus"] }));
  await b.call("batch", batch);
  assert.equal((await read(b)).length, 0);
  assert.equal((await read(a)).length, 1);
  await assert.rejects(c.call("space", { room, text: "no" }));
  await a.call("space", { room, text: "one" });
  await b.call("space", { room, text: "two" });
  assert.deepEqual((await a.call("state")).rooms[0].memories, {
    [a.uid]: "one",
    [b.uid]: "two",
  });
  await assert.rejects(b.call("mood", { minutes: -1, text: "x" }));
  console.log("retry, batch, space, status OK");
} finally {
  for (let u of [a, b, c]) u.ws.close();
}
