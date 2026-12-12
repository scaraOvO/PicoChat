import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({
    viewport: { width: 1300, height: 840 },
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", console.error);
  const site = process.env.SITE || "http://127.0.0.1:18787";
  await page.goto(site);
  await page.waitForTimeout(700);
  await page.screenshot({ path: "/tmp/pico.png" });
  if (!site.includes("18787")) process.exitCode = 0;
  else {
    const name = "web" + Date.now();
    await page.getByText("注册").click();
    for (const [k, v] of Object.entries({
      name,
      nick: "小可",
      email: name + "@example.com",
      password: "abcde12345",
    }))
      await page.locator("[name=" + k + "]").fill(v);
    await page.locator("form .primary").click();
    await page.getByTitle("添加好友").waitFor();
    await page.getByTitle("个人设置").click();
    await page.getByText("退出登录").click();
    await page.getByText("注册").waitFor();
    console.log("UI OK");
  }
} finally {
  await browser.close();
}
