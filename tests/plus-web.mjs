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
  await p.goto("http://127.0.0.1:18787/");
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
  const field = a.locator("footer form input");
  await field.fill("你好世界");
  await field.evaluate((el) => {
    el.focus();
    el.setSelectionRange(1, 3);
    el.dispatchEvent(new Event("select", { bubbles: true }));
    document.dispatchEvent(new Event("selectionchange"));
  });
  await b.locator(".live-text mark").filter({ hasText: "好世" }).waitFor();
  for (const v of ["你好世界", "第二条你好"]) {
    await field.fill(v);
    await a.getByTitle("发送", { exact: true }).click();
    await b.locator(".bubble").filter({ hasText: v }).waitFor();
  }
  await b.getByTitle("查找记录").click();
  await b.getByPlaceholder("搜索消息").fill("你好");
  await b.getByText("下一条", { exact: true }).click();
  await b.locator(".located mark").waitFor();
  await b.keyboard.press("Escape");
  await b.locator(".bubble").first().getByLabel("消息操作").click();
  await b.getByText("多选", { exact: true }).click();
  await b.locator(".message-row").last().click();
  await b.locator(".bulk").filter({ hasText: "2/50" }).waitFor();
  await b.locator(".bulk").getByText("收藏").click();
  await b.locator(".bulk").waitFor({ state: "hidden" });
  await a.getByTitle("个人设置").click();
  await a.getByPlaceholder("自定义状态").fill("夜跑");
  await a.getByText("设置状态", { exact: true }).click();
  await b.locator(".chat header").getByText(/夜跑/).waitFor();
  await a.keyboard.press("Escape");
  await a.getByTitle("好友资料").click();
  await a.getByPlaceholder("给对方留句话").fill("周末见");
  await a.getByText("保存留言").click();
  await b.getByTitle("好友资料").click();
  await b.getByText(/周末见/).waitFor();
  await a.keyboard.press("Escape");
  await a.getByLabel("更多功能").click();
  await a
    .locator(".modal input[type=file]")
    .first()
    .setInputFiles("public/icon.png");
  await a.locator(".modal").waitFor({ state: "hidden" });
  await a.getByTitle("发送", { exact: true }).click();
  await a.locator(".attachment img").first().click();
  await a.locator(".yarl__slide_current img").waitFor();
  await a.keyboard.press("Escape");
  await a.getByTitle("个人设置").click();
  await a
    .locator(".pref-build")
    .filter({ hasText: /v0\.11 · Git ([a-f0-9]{8}|local)/ })
    .waitFor();
  await a.keyboard.press("Escape");
  await a.evaluate(async () => {
    const api = async (op, data = {}) =>
      fetch("/api/" + op, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + localStorage["pico.token"],
        },
        body: JSON.stringify(data),
      }).then((r) => r.json());
    const { rooms } = await api("state");
    for (const widget of [
      { kind: "todo", items: ["test"] },
      { kind: "timer", title: "test", end: Date.now() + 60000 },
    ])
      await api("send", { room: rooms[0].room, widget });
  });
  for (const page of [a, b]) {
    for (const kind of ["todo", "timer"]) {
      const card = page.locator(".bubble.bare [data-widget=" + kind + "]");
      await card.waitFor();
      await card.evaluate((el) => {
        const css = getComputedStyle(el.closest(".bubble"));
        if (
          css.backgroundColor !== "rgba(0, 0, 0, 0)" ||
          css.boxShadow !== "none" ||
          css.padding !== "0px"
        )
          throw Error("Unexpected widget bubble");
      });
    }
  }
  console.log("Selection, search, batch, mood, space and viewer OK");
} finally {
  await browser.close();
}
