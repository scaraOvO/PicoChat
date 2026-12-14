import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = "http://127.0.0.1:18787";
async function request(op, data, token = "") {
  return fetch(base + "/api/" + op, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: JSON.stringify(data),
  });
}
async function user(i) {
  const name = "link" + Date.now() + i;
  const { token } = await (
    await request("register", {
      name,
      nick: "卡片" + i,
      email: name + "@example.org",
      password: "LocalOnlyTest1",
    })
  ).json();
  assert.ok(token);
  async function api(op, data = {}) {
    const res = await request(op, data, token);
    assert.equal(res.status, 200, op);
    return res.json();
  }
  return { api, token, uid: (await api("state")).me.uid };
}
const a = await user(1),
  b = await user(2),
  c = await user(3);
await a.api("request", { uid: b.uid });
await b.api("respond", { uid: a.uid, accept: true });
const room = (await b.api("state")).rooms[0].room;
const url = "https://github.com/scaraOvO/PicoChat";
const { mid } = await a.api("send", { room, text: url });
const burn = await a.api("send", { room, text: url, burn: true });
const rows = (await b.api("history", { room })).rows;
assert.equal(rows[0].links[0].url, url);
assert.equal(rows[1].links, undefined);
for (const [token, body] of [
  [c.token, { room, mid }],
  [b.token, { room, mid: burn.mid }],
  [b.token, { room, mid, index: 1 }],
  [b.token, { room, url }],
]) {
  assert.ok((await request("preview", body, token)).status >= 400);
}
assert.equal((await request("preview", { room, mid })).status, 401);
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage();
  await page.addInitScript((t) => (localStorage["pico.token"] = t), b.token);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(base);
  await page.locator("aside .row").first().click();
  const link = page.locator(".link-card");
  await link.waitFor();
  assert.equal(await link.getAttribute("href"), url);
  assert.equal(await link.locator(".link-host").innerText(), "github.com");
  const data = await b.api("preview", { room, mid });
  if (data.title)
    await page
      .getByText(data.title, { exact: true })
      .waitFor({ timeout: 12000 });
  console.log(
    "Preview:",
    data.title?.slice(0, 50) || "fallback",
    Boolean(data.thumbnail),
  );
  await page.setViewportSize({ width: 390, height: 780 });
  await page.waitForTimeout(350);
  assert.ok(await link.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
  await page
    .locator(".bubble")
    .first()
    .screenshot({ path: "dist/link-bubble.png" });
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
await b.api("message", { cmd: "delete", room, mid });
assert.equal((await request("preview", { room, mid }, b.token)).status, 404);
await a.api("message", { cmd: "recall", room, mid });
assert.equal((await request("preview", { room, mid }, a.token)).status, 404);
console.log("Link permissions and layout OK");
