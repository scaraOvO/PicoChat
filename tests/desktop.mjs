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
  await p.goto("http://127.0.0.1:18787/" + (n === 1 ? "?windows=1" : ""));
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
  async function checkHeight(selector) {
    const gap = await a
      .locator(selector)
      .evaluate((el) => window.innerHeight - el.getBoundingClientRect().bottom);
    if (Math.abs(gap) > 1) throw Error(selector + " bottom gap: " + gap);
  }
  await a.setViewportSize({ width: 1300, height: 782 });
  await a.locator("section[aria-live]").waitFor({ state: "attached" });
  await checkHeight("nav");
  await checkHeight(".chat");
  const rect = await a.locator(".chat").boundingBox();
  if (rect.y !== 0 || rect.width + rect.x !== 1300) throw Error("Chat inset");
  await a.setViewportSize({ width: 390, height: 844 });
  await checkHeight("nav");
  const mobileList = await a.locator("aside").boundingBox();
  const mobileNav = await a.locator("nav").boundingBox();
  if (mobileList.height !== mobileNav.y) throw Error("Mobile navigation gap");
  await a.setViewportSize({ width: 1300, height: 782 });
  await a.getByTitle("添加好友").click();
  await a.locator("[name=q]").fill(name + "1");
  await a.locator("[aria-label=搜索]").click();
  await a.getByTitle("申请添加").click();
  await b.getByText(/好友申请/).click();
  await b.getByTitle("同意").click();
  await a.locator("aside .row").click();
  await b.locator("aside .row").click();
  const { default: assert } = await import("node:assert/strict");
  await checkHeight(".chat");
  await a.emulateMedia({ colorScheme: "dark" });
  await a.waitForSelector("html[data-theme=dark]");
  await a.getByTitle("个人设置").click();
  await a.getByRole("button", { name: "鸢尾", exact: true }).click();
  assert.equal(
    await a.locator(".tone-list [aria-pressed=true]").innerText(),
    "鸢尾",
  );
  await a.getByText("浅色", { exact: true }).click();
  await a.waitForSelector("html[data-theme=light]");
  await a.getByText("跟随系统", { exact: true }).click();
  await a.keyboard.press("Escape");
  const bar = await a.getByRole("separator").boundingBox();
  await a.mouse.move(bar.x + 5, 150);
  await a.mouse.down();
  await a.mouse.move(380, 150, { steps: 5 });
  await a.mouse.up();
  await a.waitForFunction(
    () => Math.abs(document.querySelector("aside").offsetWidth - 308) < 2,
  );
  await a.keyboard.press("Control+k");
  const command = a.getByPlaceholder("搜索会话与操作");
  await command.fill("个人设置");
  await command.press("Enter");
  await a.locator(".modal.preferences").waitFor();
  await a.keyboard.press("Escape");
  assert.deepEqual(await a.locator(".scopes button").allTextContents(), [
    "全部",
    "未读",
    "群聊",
  ]);
  await a.getByTitle("快捷搜索", { exact: true }).click();
  await command.fill("小桃");
  await command.press("Enter");
  await command.waitFor({ state: "hidden" });
  await a.locator("footer input").fill("明天下午有空吗？");
  await a.getByTitle("发送", { exact: true }).click();
  await b.locator(".stream .bubble:not(.preview)").first().waitFor();
  await b.locator("footer input").fill("好呀，三点在美术馆门口见 👋");
  await b.getByTitle("发送", { exact: true }).click();
  await a.locator(".bubble:not(.mine):not(.preview)").first().hover();
  await a
    .locator(".bubble:not(.mine) .quick")
    .getByTitle("引用回复")
    .first()
    .click();
  await a.locator("footer .strip").waitFor();
  await a.locator("footer .strip button").click();
  await a.getByTitle("好友资料").click();
  await a.locator(".drawer .home").waitFor();
  await a.screenshot({ animations: "disabled", path: "dist/drawer.png" });
  await a.keyboard.press("Escape");
  await a.keyboard.press("Control+Shift+f");
  await a.locator(".filters input").first().waitFor();
  await a.keyboard.press("Escape");
  const content = (await import("node:fs")).readFileSync(
    "public/icon.png",
    "base64",
  );
  for (const event of ["drop", "paste"]) {
    await a.evaluate(
      ({ event, content }) => {
        const dt = new DataTransfer();
        dt.items.add(
          new File(
            [Uint8Array.from(atob(content), (c) => c.charCodeAt(0))],
            "screen.png",
            { type: "image/png" },
          ),
        );
        document.querySelector("footer input").dispatchEvent(
          event === "drop"
            ? new DragEvent(event, {
                bubbles: true,
                cancelable: true,
                dataTransfer: dt,
              })
            : new ClipboardEvent(event, {
                bubbles: true,
                cancelable: true,
                clipboardData: dt,
              }),
        );
      },
      { event, content },
    );
    await a.locator(".drops img").waitFor();
    await a.getByText("发送附件", { exact: true }).last().click();
    await b
      .locator(".attachment img")
      .nth(event === "drop" ? 0 : 1)
      .waitFor();
  }
  await a.locator(".bubble.mine").first().hover();
  await a.screenshot({ animations: "disabled", path: "dist/quick.png" });
  const manifest = await a.evaluate(
    async () =>
      await (
        await fetch(document.querySelector("link[rel=manifest]").href)
      ).json(),
  );
  assert.equal(manifest.display, "standalone");
  for (const icon of manifest.icons)
    assert.equal(
      await a.evaluate(async (src) => {
        const im = new Image();
        im.src = src;
        await im.decode();
        return im.naturalWidth;
      }, icon.src),
      parseInt(icon.sizes),
    );
  await a.setViewportSize({ width: 390, height: 844 });
  await a.getByTitle("好友资料").click();
  await a.locator(".drawer").waitFor();
  await a.keyboard.press("Escape");
  assert(await a.locator("footer input").isVisible());
  await a.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await a.context().setOffline(true);
  await a.reload({ waitUntil: "domcontentloaded" });
  await a.locator(".scopes button").last().click();
  assert.equal(await a.locator("aside .thread").count(), 0);
  await a.locator(".scopes button").first().click();
  await a.locator(".command-key").click();
  await command.fill("小桃");
  await command.press("Enter");
  const cached = a
    .locator(".bubble.mine")
    .filter({ hasText: "明天下午有空吗？" });
  await cached.waitFor();
  await cached.getByLabel("消息操作").click();
  const menu = a.locator(".message-menu");
  await menu.waitFor();
  const box = await menu.boundingBox();
  assert(
    box.x >= 0 &&
      box.y >= 0 &&
      box.x + box.width <= 390 &&
      box.y + box.height <= 844,
  );
  await a.keyboard.press("Escape");
  await a.context().setOffline(false);
  console.log(
    "Desktop, mobile, offline commands, cached chat and menu bounds OK",
  );
} finally {
  await browser.close();
}
