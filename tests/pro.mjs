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
  const { room } = await a.call("group", { title: "QA", members: [b.uid] });
  const group = (x, cmd, data) => x.call("groupEdit", { room, cmd, ...data });
  const message = (x, cmd, mid, data) =>
    x.call("message", { room: dm, mid, cmd, ...data });
  const history = async (x, r = dm) =>
    (await x.call("history", { room: r })).rows;
  const state = async (x, r = dm) =>
    (await x.call("state")).rooms.find((v) => v.room === r);
  await b.call("pref", {
    room: dm,
    pin: true,
    hidden: true,
    quiet: true,
    category: "QA",
    background: "#fedcba",
    typing: false,
  });
  assert.equal((await state(b)).pref.category, "QA");
  assert.equal((await state(a)).pref.category, undefined);
  const { mid } = await a.call("send", { room: dm, text: "消息" });
  assert.equal((await state(b)).unread, 1);
  await b.call("ack", { room: dm, mid, read: true });
  assert.equal((await state(b)).unread, 0);
  assert.ok((await state(a)).read[b.uid]);
  await message(b, "react", mid, { emoji: "👍" });
  await message(a, "react", mid, { emoji: "🥺" });
  await message(b, "react", mid, { emoji: "🥺" });
  const voted = (await history(b))[0];
  assert.equal(voted.reactions[a.uid], "🥺");
  assert.deepEqual(voted.extraReactions[b.uid], ["🥺"]);
  await message(b, "react", mid, { emoji: "👍" });
  assert.equal((await history(b))[0].reactions[b.uid], "🥺");
  await message(b, "react", mid, { emoji: "🥺" });
  const undone = (await history(b))[0];
  assert.equal(undone.reactions[b.uid], undefined);
  assert.equal(undone.reactions[a.uid], "🥺");
  await message(b, "react", mid, { emoji: "👍" });
  await message(b, "star", mid);
  assert.equal((await b.call("favorites")).rows[0].reactions[b.uid], "👍");
  await b.call("send", { room: dm, reply: mid, text: "回信" });
  await b.call("send", { room, forward: mid, source: dm });
  await assert.rejects(message(b, "recall", mid));
  await message(a, "recall", mid);
  assert.equal((await history(b))[0].recalled, true);
  const burn = await a.call("send", { room: dm, text: "秘密", burn: true });
  assert.ok(!JSON.stringify(await history(b)).includes("秘密"));
  assert.ok(!JSON.stringify(await b.call("export")).includes("秘密"));
  await assert.rejects(b.call("send", { room, source: dm, forward: burn.mid }));
  const result = await Promise.allSettled([
    message(b, "open", burn.mid),
    message(b, "open", burn.mid),
  ]);
  assert.equal(
    result.filter((x) => x.status === "fulfilled" && x.value.text === "秘密")
      .length,
    1,
  );
  const data = readFileSync("public/icon.png").toString("base64");
  const file = await a.call("upload", {
    name: "test.png",
    data,
    sticker: true,
  });
  await assert.rejects(b.call("download", { room: dm, key: file.key }));
  const wall = (x, cmd, extra = {}) =>
    x.call("wallpaper", { room: dm, cmd, key: file.key, ...extra });
  await wall(a, "set");
  assert.equal((await state(a)).wallpaper, file.key);
  assert.equal((await state(b)).wallpaper, undefined);
  await assert.rejects(b.call("download", { room: dm, key: file.key }));
  await assert.rejects(wall(b, "set"));
  await assert.rejects(wall(a, "offer", { room }));
  await wall(a, "offer");
  const offer = (await state(b)).wallOffer.id;
  await assert.rejects(wall(c, "accept", { offer }));
  await assert.rejects(wall(a, "accept", { offer }));
  await wall(b, "decline", { offer });
  await assert.rejects(b.call("download", { room: dm, key: file.key }));
  await wall(a, "offer");
  await assert.rejects(wall(b, "accept", { offer }));
  await wall(b, "accept", { offer: (await state(b)).wallOffer.id });
  assert.equal((await state(b)).wallpaper, file.key);
  await a.call("pref", { room: dm, background: "" });
  assert.equal(
    (await b.call("download", { room: dm, key: file.key })).data,
    data,
  );
  await b.call("pref", { room: dm, background: "" });
  await assert.rejects(b.call("download", { room: dm, key: file.key }));
  await a.call("send", { room: dm, file: file.key });
  assert.equal(
    (await b.call("download", { room: dm, key: file.key })).data,
    data,
  );
  await assert.rejects(c.call("download", { room: dm, key: file.key }));
  await a.call("send", { room: dm, pat: b.uid });
  await assert.rejects(b.call("inviteLink", { room, base }));
  const link = await a.call("inviteLink", { room, base });
  assert.ok(link.qr.startsWith("data:image/png"));
  await c.call("join", { code: new URL(link.url).searchParams.get("join") });
  await assert.rejects(group(b, "approve", { uid: c.uid }));
  await group(a, "approve", { uid: c.uid });
  await group(a, "profile", {
    title: "群组",
    announcement: "公告",
    intro: "简介",
    avatar: file.key,
  });
  await group(b, "alias", { alias: "新昵称" });
  assert.equal((await state(a, room)).aliases[b.uid], "新昵称");
  await assert.rejects(b.call("send", { room, text: "越权", mentions: [0] }));
  const poll = await a.call("send", {
    room,
    text: "选一个",
    mentions: [0],
    options: ["A", "B"],
  });
  await b.call("message", { room, mid: poll.mid, cmd: "vote", index: 1 });
  await a.call("message", { room, mid: poll.mid, cmd: "pin" });
  assert.equal((await history(c, room)).at(-1).votes[b.uid], 1);
  await group(a, "silent");
  await assert.rejects(c.call("send", { room, text: "禁言" }));
  await group(a, "silent");
  await a.call("manage", { room, cmd: "admin", uid: b.uid });
  await assert.rejects(group(b, "timed", { uid: a.uid, minutes: 1 }));
  await assert.rejects(group(b, "transfer", { uid: c.uid }));
  await c.call("send", { room, text: "禁言前定时", due: Date.now() + 1400 });
  await group(b, "timed", { uid: c.uid, minutes: 1 });
  await a.call("send", { room: dm, text: "定时发送", due: Date.now() + 1200 });
  await new Promise((done) => setTimeout(done, 3500));
  assert.equal((await history(b)).at(-1).text, "定时发送");
  assert.equal((await c.call("scheduled")).jobs[0].failed, true);
  await group(a, "transfer", { uid: b.uid });
  assert.equal((await state(a, room)).owner, b.uid);
  assert.ok((await b.call("groupInfo", { room })).log.length > 4);
  const { token } = await api("", "login", {
    name: a.name,
    password: a.password,
  });
  await a.call("password", { old: a.password, password: "NewPassword7" });
  await assert.rejects(api(token, "state"));
  assert.equal((await a.call("devices")).devices.length, 1);
  await a.call("request", { uid: c.uid });
  await c.call("respond", { uid: a.uid, accept: true });
  const other = await a.call("group", { title: "Invite", members: [b.uid] });
  const invite = (x, members) =>
    x.call("manage", { room: other.room, cmd: "invite", members });
  await assert.rejects(invite(b, [c.uid]));
  await assert.rejects(invite(a, [c.uid, b.uid]));
  await assert.rejects(invite(a, [c.uid, c.uid]));
  await invite(a, [c.uid]);
  assert.equal((await state(c, other.room)).members.length, 3);
  assert.equal((await a.call("groupInfo", other)).log.at(-1).target, c.uid);
  console.log("PicoChat Pro integration OK");
} finally {
  for (const x of [a, b, c]) x.ws.close();
}
