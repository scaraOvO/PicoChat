import { chromium } from "playwright-core";
import { readFileSync } from "node:fs";
const browser = await chromium.launch({ channel: "chrome" });
const code = readFileSync(".env", "utf8").match(/ADMIN_CODE=(.+)/)[1];
const name = "bd" + Date.now();
async function open(n) {
  const page = await browser.newPage({
    viewport: { width: 1050, height: 810 },
  });
  page.setDefaultTimeout(8000);
  page.on("pageerror", console.error);
  await page.goto("http://127.0.0.1:18787/");
  await page.getByText("注册").click();
  for (const [k, v] of Object.entries({
    name: name + n,
    nick: n ? "小派" : "管理",
    password: "TestPico1234",
    email: name + n + "@example.org",
  }))
    await page.locator("[name=" + k + "]").fill(v);
  if (!n) {
    await page.locator("details summary").click();
    await page.locator("[name=code]").fill(code);
  }
  await page.locator("form .primary").click();
  await page.getByTitle("添加好友").waitFor();
  return page;
}
try {
  const admin = await open(0),
    user = await open(1);
  await admin.getByTitle("管理后台").click();
  const row = admin.locator(".modal .line").filter({ hasText: name + "1" });
  await row.getByRole("button", { name: "徽章" }).click();
  for (const title of ["PicoDev", "tester"])
    await admin
      .locator(".badge-options")
      .getByText(title, { exact: true })
      .click();
  await admin
    .locator(".badge-picker")
    .screenshot({ path: "dist/badge-picker.png" });
  await admin.getByText("保存授权").click();
  await admin.locator(".badge-picker").waitFor({ state: "hidden" });
  await user.getByTitle("个人设置").click();
  for (const title of ["PicoDev", "tester"])
    await user
      .locator(".badge-options")
      .getByText(title, { exact: true })
      .click();
  await user.getByText("保存佩戴").click();
  await user.locator('.pref-identity img[alt="PicoDev"]').waitFor();
  await user.locator('.pref-identity img[alt="tester"]').waitFor();
  await user
    .locator(".pref-identity")
    .screenshot({ path: "dist/badge-profile.png" });
  await user.getByText("全部摘下").click();
  await user.getByText("保存佩戴").click();
  await user.locator(".pref-identity .insignia").waitFor({ state: "hidden" });
  console.log("Web administration and badge wearing OK");
} finally {
  await browser.close();
}
