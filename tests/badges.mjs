import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const base = "http://127.0.0.1:18787/api/";
const code = readFileSync(".env", "utf8").match(/ADMIN_CODE=(.+)/)[1];
async function account(prefix, admin = false) {
  const name = prefix + Date.now(),
    password = "TestPico1234";
  let token = "";
  async function call(op, body = {}) {
    const response = await fetch(base + op, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
      },
      body: JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error);
    return data;
  }
  await call("register", {
    name,
    nick: name,
    password,
    email: name + "@example.com",
    code: admin ? code : "",
  });
  token = (await call("login", { name, password })).token;
  return { call, uid: (await call("state")).me.uid };
}
const root = await account("admin", true),
  user = await account("tester");
const grant = (badges, uid = user.uid) =>
  root.call("admin", { cmd: "badges", uid, badges });
const wear = (badges) => user.call("wearBadges", { badges });
const profile = () => root.call("find", { q: String(user.uid) });
assert.deepEqual((await root.call("state")).me.wornBadges, []);
await assert.rejects(grant(["owner"], root.uid));
await grant(["picodev"], root.uid);
await assert.rejects(root.call("admin", { cmd: "ban", uid: root.uid }));
await assert.rejects(
  user.call("admin", { cmd: "badges", uid: root.uid, badges: ["picodev"] }),
);
await assert.rejects(wear(["picodev"]));
await assert.rejects(grant(["<svg>"]));
await assert.rejects(grant(["picodev", "picodev"]));
await assert.rejects(grant(["PicoDev"]));
await grant(["picodev", "tester"]);
assert.deepEqual((await profile()).wornBadges, []);
assert.equal((await profile()).ownedBadges, undefined);
await wear(["tester", "picodev"]);
assert.equal((await profile()).badge, "Tester");
assert.deepEqual((await profile()).wornBadges, ["tester", "picodev"]);
await grant(["tester"]);
assert.deepEqual((await profile()).wornBadges, ["tester"]);
await assert.rejects(wear(["picodev"]));
await wear([]);
assert.deepEqual((await profile()).wornBadges, []);
assert.equal((await profile()).badge, "");
assert.deepEqual((await user.call("state")).me.ownedBadges, ["tester"]);
await grant([]);
assert.deepEqual((await user.call("state")).me.ownedBadges, []);
console.log("Badge grants, visibility, revocation and role checks OK");
