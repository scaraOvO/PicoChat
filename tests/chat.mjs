import { chromium } from "playwright-core";
const browser = await chromium.launch({ channel: "chrome" });
const name = "p" + Date.now();
async function open(n) {
  const p = await browser.newPage();
  p.setDefaultTimeout(5000);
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
  await b.getByTitle("创建群聊").click();
  await b.locator("[name=title]").fill("测试");
  await b.locator("[name=friend]").check();
  await b.locator(".modal .primary").click();
  await a.locator("aside .row").filter({ hasText: "测试" }).click();
  await b.locator(".chat header").filter({ hasText: "测试" }).waitFor();
  await a.locator("footer input").fill("私密文本");
  await b.locator(".typing .avatar").waitFor();
  if (await b.getByText("私密文本").count()) throw Error("group leak");
  console.log("Browser chat OK");
} finally {
  await browser.close();
}
