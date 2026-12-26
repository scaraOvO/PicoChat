import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome" });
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
  await a.getByTitle("个人设置").click();
  await a.locator("input[name=avatar]").setInputFiles("public/icon.png");
  await a.getByLabel("保存资料").click();
  await a.locator("nav .avatar img").waitFor();
  await a.getByTitle("添加好友").click();
  await a.locator("[name=q]").fill(name + "1");
  await a.locator("[aria-label=搜索]").click();
  await a.getByTitle("申请添加").click();
  await b.getByText(/好友申请/).click();
  await b.getByTitle("同意").click();
  await a.locator("aside .row").click();
  await b.locator("aside .row").click();
  await a.locator("footer input").fill("今天好");
  await b.locator(".preview").filter({ hasText: "今天好" }).waitFor();
  await a.locator("footer input").fill("今天");
  await b.locator(".preview").filter({ hasText: "今天 ▏" }).waitFor();
  await a.getByTitle("发送").click();
  await b
    .locator(".bubble:not(.preview)")
    .filter({ hasText: "今天" })
    .waitFor();
  for (const page of [a, b]) {
    const face = page.locator(".stream .sender-photo img").first();
    await face.waitFor();
    await page.waitForFunction(
      (el) => el.naturalWidth > 0,
      await face.elementHandle(),
    );
    const bubble = page.locator(".stream .bubble").first();
    await bubble.scrollIntoViewIfNeeded();
    const box = await bubble.boundingBox();
    const x = Math.floor(box.x + 12),
      y = Math.floor(box.y + 12);
    await page.mouse.click(x, y, { button: "right" });
    const menu = page.locator(".message-menu");
    await menu.getByText("引用").waitFor();
    const bounds = await menu.boundingBox();
    const { width, height } = page.viewportSize();
    if (
      bounds.x < 0 ||
      bounds.y < 0 ||
      bounds.x + bounds.width > width ||
      bounds.y + bounds.height > height ||
      Math.min(Math.abs(bounds.x - x), Math.abs(bounds.x + bounds.width - x)) >
        9
    )
      throw Error("Menu placement " + JSON.stringify({ x, y, bounds }));
    await page.keyboard.press("Escape");
    await menu.waitFor({ state: "hidden" });
    await bubble.getByLabel("消息操作").click();
    await menu.waitFor();
    await page.mouse.click(1, 1);
    await menu.waitFor({ state: "hidden" });
  }
  await a.locator("footer input").fill("开始");
  await b.locator(".preview").waitFor();
  await a.getByTitle("长按开启本次隐私输入").click({ delay: 580 });
  await a.locator("footer input").fill("隐藏草稿");
  await b.locator(".preview").waitFor({ state: "hidden" });
  await a.getByTitle("发送", { exact: true }).click();
  await b.locator(".bubble").filter({ hasText: "隐藏草稿" }).waitFor();
  await a
    .locator("footer input")
    .evaluate((el) =>
      el.dispatchEvent(new ClipboardEvent("paste", { bubbles: true })),
    );
  await a.locator("footer input").fill("粘贴草稿");
  await a.waitForTimeout(350);
  if (await b.locator(".preview").count()) throw Error("Pasted draft leak");
  await a.getByTitle("发送", { exact: true }).click();
  await b.locator(".bubble").filter({ hasText: "粘贴草稿" }).waitFor();
  await a.locator(".bubble.mine").last().filter({ hasText: "已读" }).waitFor();
  await b
    .locator(".bubble")
    .last()
    .dblclick({ position: { x: 12, y: 15 } });
  await a.locator(".bubble + .reactions").filter({ hasText: "👍" }).waitFor();
  await a.getByLabel("更多功能").click();
  await a
    .locator(".modal input[type=file]")
    .first()
    .setInputFiles("public/icon.png");
  await a.locator(".modal").waitFor({ state: "hidden" });
  await a.getByTitle("发送", { exact: true }).click();
  await b.locator(".attachment img").waitFor();
  await a.getByLabel("更多功能").click();
  if(await a.locator(".modal").getByText(/阅后即焚|密聊|实时共写|碰一碰|添加表情/).count())throw Error("Paused tools");
  await a.keyboard.press("Escape");
  await a.getByTitle("长按开启本次隐私输入").click();
  await a.getByTitle("关闭本次隐私输入").click();
  await a.getByPlaceholder("输入消息").fill("正常草稿");
  await b.locator(".preview").filter({hasText:"正常草稿"}).waitFor();
  await a.locator("footer input").fill("");
  const height=await a.locator(".stream").evaluate(el=>el.clientHeight);
  await a.getByLabel("表情",{exact:true}).click();
  await a.getByText("❤️",{exact:true}).click();
  if(await a.locator("footer form input").inputValue()!=="❤️"||height!==await a.locator(".stream").evaluate(el=>el.clientHeight))throw Error("Picker layout");
  await a.locator(".add-sticker input").setInputFiles("public/icon.png");
  await a.locator(".sticker-grid button").first().click();
  await b.locator(".decal img").first().waitFor();
  await a.locator("footer form input").fill("");
  await a.locator(".bubble.mine").last().getByLabel("消息操作").click();
  await a.getByText("撤回",{exact:true}).click();
  await a.locator(".pat-notice").filter({hasText:"我 撤回了一条消息"}).waitFor();
  await a.getByTitle("会话设置").click();
  await a.locator(".wall-editor input").setInputFiles("public/icon.png");
  await a.getByText("邀请好友同步").click();
  await a.keyboard.press("Escape");
  await a.locator(".stream[data-wall]").waitFor();
  // Simulate a long history without creating many test messages.
  const gap = await b.addStyleTag({
    content:
      ".stream::before{content:'';display:block;height:1600px;flex-shrink:0}",
  });
  await b.locator(".stream").evaluate((el) => (el.scrollTop = 90));
  await b.locator(".jump").waitFor();
  await a.locator("footer input").fill("阅读位置");
  await b.locator("footer .preview").filter({ hasText: "阅读位置" }).waitFor();
  await a.getByTitle("发送", { exact: true }).click();
  await b.locator(".stream .bubble").filter({ hasText: "阅读位置" }).waitFor();
  await b.waitForTimeout(250);
  if (
    await b.locator(".stream").evaluate((el) => Math.abs(el.scrollTop - 90) > 5)
  )
    throw Error("Lost reading position");
  await b.locator(".jump").click();
  await b.locator(".jump").waitFor({ state: "hidden" });
  await gap.evaluate((el) => el.remove());
  await b.getByTitle("创建群聊").click();
  await b.locator("[name=title]").fill("测试");
  await b.locator("[name=friend]").check();
  await b.locator(".modal .primary").click();
  await a.locator("aside .row").filter({ hasText: "测试" }).click();
  await b.locator(".chat header").filter({ hasText: "测试" }).waitFor();
  await a.locator("footer input").fill("群头像测试");
  await a.getByTitle("发送", { exact: true }).click();
  await b.locator(".stream .sender-photo img").waitFor();
  await b.locator(".sender-photo").first().click();
  await b.locator(".home .avatar img").waitFor();
  await b.keyboard.press("Escape");
  await a.locator("footer input").fill("私密文本");
  await b.locator(".typing .avatar").waitFor();
  if (await b.getByText("私密文本").count()) throw Error("group leak");
  await a.locator("footer input").fill("");
  for (const page of [a, b]) {
    const pane = await page.locator(".chat").elementHandle();
    const friend = page === a ? "小桃" : "小贺";
    for (const who of [friend, "测试", friend, "测试"]) {
      await page
        .locator("aside .thread b")
        .filter({ hasText: who })
        .first()
        .click();
      const stable = await pane.evaluate(
        async (el, expected) => {
          for (let i = 0; i < 8; i++) {
            await new Promise(requestAnimationFrame);
            if (
              !el.isConnected ||
              getComputedStyle(el).transform !== "none" ||
              !el.querySelector(".stream").textContent.includes(expected) ||
              el.querySelector(".bubble")?.getAnimations().length
            )
              return false;
          }
          return true;
        },
        who === "测试" ? "群头像测试" : "阅读位置",
      );
      if (!stable)
        throw Error("Conversation shifted or flashed during switch " + who);
    }
  }
  let pats = 0,
    lookups = 0;
  a.on("request", (req) => {
    if (req.url().endsWith("/api/send") && req.postDataJSON().pat) pats++;
    if (req.url().endsWith("/api/find")) lookups++;
  });
  async function checkAvatar(face) {
    const before = pats;
    await face.click();
    await a.locator(".home h2").filter({ hasText: "小桃" }).waitFor();
    await a.keyboard.press("Escape");
    await a.locator(".home").waitFor({ state: "hidden" });
    if (pats !== before) throw Error("Single click sent pat");
    const priorLookups = lookups;
    const notices = b
      .locator(".stream .pat-notice")
      .filter({ hasText: "小贺 拍了拍 小桃" });
    const count = await notices.count();
    await face.dblclick();
    await notices.nth(count).waitFor();
    await a.waitForTimeout(700);
    if (
      pats !== before + 1 ||
      lookups !== priorLookups ||
      (await a.locator(".home").count())
    )
      throw Error("Double click should only pat once");
  }
  for (const group of [true, false]) {
    if (!group) {
      await a
        .locator("aside .thread b")
        .filter({ hasText: "小桃" })
        .first()
        .click();
      await b
        .locator("aside .thread b")
        .filter({ hasText: "小贺" })
        .first()
        .click();
    }
    await b.locator("footer input").fill("头像操作测试");
    await b.getByTitle("发送", { exact: true }).click();
    const row = a.locator(".message-row").filter({ hasText: "头像操作测试" });
    await row.waitFor();
    if (group) {
      await row.locator("strong").click();
      if (pats) throw Error("Nickname click sent pat");
    }
    await checkAvatar(row.locator(".sender-photo"));
    if (!group) await checkAvatar(a.locator(".chat header .avatar").first());
  }
  console.log("Browser chat OK");
} finally {
  await browser.close();
}
