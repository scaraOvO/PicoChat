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
// Run against an isolated empty instance on port 18787.
const data = (name) => ({
  name,
  nick: name,
  password: "testOnlyPass9",
  email: name + "@example.org",
});
const register = async (name, code) => {
  const { token } = await api("", "register", { ...data(name), code });
  const call = (op, args) => api(token, op, args);
  const { me } = await call("state");
  return {
    uid: me.uid,
    call,
    admin: (cmd, uid, enabled) => call("admin", { cmd, uid, enabled }),
  };
};
const owner = await register("owner", code);
assert((await owner.admin()).owner);
await assert.rejects(register("another", code), /站长/);
const mod = await register("moderator");
await assert.rejects(mod.admin());
await owner.admin("promote", mod.uid);
assert.equal((await mod.admin()).owner, false);
await assert.rejects(mod.admin("testing", null, true));
await assert.rejects(mod.admin("demote", owner.uid));
await assert.rejects(mod.admin("ban", owner.uid));
await owner.admin("testing", null, true);
await assert.rejects(register("applicant"), /申请已提交/);
await assert.rejects(api("", "login", data("applicant")), /审核中/);
await assert.rejects(owner.call("find", { q: "applicant" }));
const pending = (await mod.admin()).pending[0];
await assert.rejects(mod.admin("ban", pending.uid));
await owner.admin("testing", null, false);
await assert.rejects(api("", "login", data("applicant")), /审核中/);
await mod.admin("approve", pending.uid);
await assert.rejects(mod.admin("reject", pending.uid));
assert((await api("", "login", data("applicant"))).token);
await owner.admin("testing", null, true);
await assert.rejects(register("second"), /申请已提交/);
await mod.admin("reject", (await mod.admin()).pending[0].uid);
await owner.admin("testing", null, false);
await register("second");
const result = await owner.admin("demote", mod.uid);
await assert.rejects(mod.admin());
assert(result.events.some((x) => x.cmd === "approve" && x.actor === mod.uid));
console.log("Governance OK");
