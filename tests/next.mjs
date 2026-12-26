import { chromium } from "playwright-core";
const browser = await chromium.launch({
  channel: "chrome",
  args: [
    "--use-fake-ui-for-media-stream",
    "--use-fake-device-for-media-stream",
  ],
});
const name = "p" + Date.now();
async function open(n) {
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  p.on("pageerror", console.error);
  // The legacy secure-chat and touch tools remain available in Windows.
  await p.goto("http://127.0.0.1:18787/?windows=1");
  await p.getByText("注册").click();
  for (const [k, v] of Object.entries({
    name: name + n,
    nick: n ? "小桃" : "小贺",
    email: name + n + "@example.org",
    password: "testPassword9",
  }))
    await p.locator("[name=" + k + "]").fill(v);
  await p.locator("form .primary").click();
  await p.getByTitle("添加好友").waitFor();
  return p;
}
try {
  const a = await open(0),
    b = await open(1);
  await a.getByTitle("添加好友").click();
  await a.locator("[name=q]").fill(name + "1");
  await a.locator("[aria-label=搜索]").click();
  await a.getByTitle("申请添加").click();
  await b.getByText(/好友申请/).click();
  await b.getByTitle("同意").click();
  await a.locator("aside .row").click();
  await b.locator("aside .row").click();
  const { execFileSync } = await import("node:child_process");
  const { default: assert } = await import("node:assert/strict");
  const call = (p, op, data = {}) =>
    p.evaluate(
      async ({ op, data }) => {
        const r = await fetch("/api/" + op, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + localStorage["pico.token"],
          },
          body: JSON.stringify(data),
        });
        if (!r.ok) throw Error(await r.text());
        return r.json();
      },
      { op, data },
    );
  const st = await call(a, "state"),
    room = st.rooms[0].room;
  const openPanel = async (p, name) => {
    await p.getByLabel("更多功能").click();
    await p.locator(".modal button").filter({ hasText: name }).first().click();
  };
  const close = (p) => p.locator(".modal header button").click();
  await a.locator("footer input").fill("验证码123456");
  await a.waitForTimeout(200);
  assert.equal(await b.locator(".preview").count(), 0);
  await a.locator("footer input").fill("");
  await openPanel(a, "密聊");
  await a.getByText("生成密钥").click();
  const key = await a.locator(".modal input").inputValue();
  await a.getByText("进入密聊").click();
  await a.locator("[name=message]").fill("密聊🍎");
  await a.getByText("加密发送").click();
  await b.getByText("打开密聊").waitFor();
  const h = await call(b, "history", { room });
  assert(!JSON.stringify(h).includes("密聊🍎"));
  const box = h.rows.at(-1).box;
  assert(box);
  if (process.platform === "darwin") {
    const input = JSON.stringify({
      key,
      box,
      context: "Pico1|" + room + "|" + st.me.uid + "|-",
    });
    const encrypted = execFileSync("swift", ["tests/Interop.swift"], { input })
      .toString()
      .trim();
    await call(a, "send", { room, box: encrypted });
    await a.getByText("来自 CryptoKit").waitFor();
  }
  await openPanel(b, "密聊");
  await b.locator(".modal input").fill(key);
  await b.getByText("进入密聊").click();
  await b.getByText("密聊🍎", { exact: true }).waitFor();
  await a
    .locator(".modal [name=attachment]")
    .setInputFiles({
      name: "secret.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("hidden contents"),
    });
  await a.getByText("加密发送").click();
  const downloaded = b.waitForEvent("download");
  await b.getByText(/↓ secret.txt/).click();
  const fs = await import("node:fs");
  assert.equal(
    fs.readFileSync(await (await downloaded).path(), "utf8"),
    "hidden contents",
  );
  const attachment = (await call(b, "history", { room })).rows.at(-1);
  assert.equal(attachment.file.name, "sealed.bin");
  assert(!JSON.stringify(attachment).includes("secret.txt"));
  await close(a);
  await close(b);
  console.log("E2EE interop passed");
  for (const p of [a, b]) {
    await openPanel(p, "碰一碰");
    const box = await p.locator(".touchpad").boundingBox();
    await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.mouse.down();
  }
  await a.getByText(/碰到了/).waitFor();
  for (const p of [a, b]) {
    await p.mouse.up();
    await close(p);
  }
  console.log("Touch passed");
  for (let i = 0; i < 42; i++)
    await call(a, "send", { room, text: "测试" + i });
  await call(b, "send", { room, text: "互聊成功" });
  assert.equal((await call(a, "stats", { room })).streak, 1);
  await a.reload();
  await a.locator("aside .row").click();
  await a.getByText("更早消息 ↑").waitFor();
  assert.equal(await a.locator(".stream .bubble").count(), 40);
  await a.getByText("更早消息 ↑").click();
  await a.getByText("打开密聊").first().waitFor();
  await a.getByTitle("个人设置").click();
  await a.getByText("应用锁", { exact: true }).click();
  await a.locator("[name=pin]").fill("LockTest123");
  await a.getByText("开启并锁定").click();
  await a.getByText("解锁", { exact: true }).waitFor();
  await a.locator("[name=pin]").fill("LockTest123");
  await a.getByText("解锁", { exact: true }).click();
  await a.locator("aside .row").click();
  await a
    .locator(".stream")
    .getByText(/互聊成功/)
    .waitFor();
  await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await a.context().setOffline(true);
  await a.reload();
  await a.locator("[name=pin]").fill("LockTest123");
  await a.getByText("解锁", { exact: true }).click();
  await a.locator("aside .row").click();
  await a
    .locator(".stream")
    .getByText(/互聊成功/)
    .waitFor();
  console.log("Streak, pages, lock and offline passed");
} finally {
  await browser.close();
}
