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
  const menu = async (tool) => {
    await a.getByLabel("更多功能").click();
    await a.locator(".modal").getByText(tool, { exact: true }).click();
  };
  await menu("位置");
  await a.locator(".geo-map.picker").click({ position: { x: 150, y: 135 } });
  await a.locator(".place-form .primary").click();
  await b.locator(".bare .place .geo-map").waitFor();
  await a.context().grantPermissions(["geolocation"]);
  await a.context().setGeolocation({ latitude: 31.2322, longitude: 121.4721 });
  await a.route("**/api/weather", (route) => {
    const { lat, lon } = route.request().postDataJSON();
    if (lat !== 31.23 || lon !== 121.47) throw Error("Unexpected coordinates");
    return route.fulfill({
      json: { value: "晴 · 21°C · 湿度 50% · 风速 10 km/h" },
    });
  });
  await menu("天气");
  await a.getByText("当前位置", { exact: true }).click();
  await a.locator(".place-form .sky").waitFor();
  await a.locator(".place-form .primary").click();
  await b.locator(".bare .degree", { hasText: "21°C" }).waitFor();
  await menu("剧透");
  await a.locator("footer input").fill("谜底");
  await a.getByTitle("发送", { exact: true }).click();
  await b.getByText("点击查看剧透").waitFor();
  if ((await b.locator("body").innerText()).includes("谜底"))
    throw Error("spoiler leaked");
  await b.getByText("点击查看剧透").click();
  await b.getByText("谜底").waitFor();
  await a.locator(".bubble.mine").last().click({ delay: 600 });
  await a.getByText("编辑", { exact: true }).click();
  await a.locator(".modal textarea").fill("新答案");
  await a.locator(".modal .primary").click();
  await b.getByText("已编辑").waitFor();
  await b.getByText("点击查看剧透").click();
  await b.getByText("新答案").waitFor();
  await a.getByTitle("会话设置").click();
  await a.locator(".wall-editor input").setInputFiles("public/icon.png");
  await a.getByText("邀请好友同步").click();
  await a.keyboard.press("Escape");
  const invitation = b.locator(".wall-invite");
  await invitation.locator("img").waitFor();
  if (await b.locator(".stream[data-wall]").count())
    throw Error("Unaccepted wallpaper");
  await invitation.getByText("接受").click();
  await b.locator(".stream[data-wall]").waitFor();
  await invitation.waitFor({ state: "hidden" });
  const post = a.locator(".message-row .bubble").last();
  const chip = (page, icon) =>
    page.locator(".reactions button").filter({ hasText: icon }).last();
  for (const icon of ["🥺", "❤️"]) {
    await post.getByLabel("消息操作").click();
    await a
      .locator(".message-menu .reaction")
      .filter({ hasText: icon })
      .click();
    await chip(b, icon).waitFor();
  }
  await chip(b, "🥺").click();
  await chip(a, "🥺").locator("small").filter({ hasText: "2" }).waitFor();
  await chip(a, "🥺").click();
  await chip(b, "🥺").locator("small").waitFor({ state: "hidden" });
  await chip(a, "❤️").waitFor();
  await menu("共享待办");
  await a.locator(".creative textarea").fill("买花\n吃饭");
  await a.locator(".creative .primary").click();
  await b.locator(".mini input").first().click();
  await a.waitForFunction(() => document.querySelector(".mini input")?.checked);
  await menu("语音");
  await a.getByText("开始录音").click();
  await a.getByText(/停止 ·/).waitFor();
  await a.waitForTimeout(1000);
  await a.getByText(/停止 ·/).click();
  await a.getByText("发送语音").click();
  await b.getByText("播放语音").click();
  await b.waitForFunction(
    () => document.querySelector(".mini audio")?.duration > 0,
  );
  await menu("一起听");
  const audio = Buffer.alloc(44 + 16000 * 2 * 10);
  audio.write("RIFF");
  audio.write("WAVEfmt ", 8);
  audio.write("data", 36);
  for (const [i, n] of [
    [4, audio.length - 8],
    [16, 16],
    [24, 16000],
    [28, 32000],
    [40, audio.length - 44],
  ])
    audio.writeUInt32LE(n, i);
  for (const [i, n] of [
    [20, 1],
    [22, 1],
    [32, 2],
    [34, 16],
  ])
    audio.writeUInt16LE(n, i);
  await a
    .locator(".creative input")
    .setInputFiles({ name: "music.wav", mimeType: "audio/wav", buffer: audio });
  for (const p of [a, b]) {
    await p.getByText("加入一起听").click();
    await p.waitForFunction(
      () => document.querySelector(".mini audio:not([controls])")?.duration > 0,
    );
  }
  await a.getByLabel("播放或暂停").click();
  await b.waitForFunction(
    () =>
      document.querySelector(".mini audio:not([controls])")?.paused === false,
  );
  await b.getByLabel("播放或暂停").click();
  await a.waitForFunction(
    () =>
      document.querySelector(".mini audio:not([controls])")?.paused === true,
  );
  await a.getByTitle("个人设置").click();
  await a.getByText(/主页 · 好友码/).click();
  const qr = await a.locator(".home img[alt=好友码]").getAttribute("src");
  await b.getByTitle("添加好友").click();
  await b.locator(".modal input[type=file]").setInputFiles({
    name: "qr.png",
    mimeType: "image/png",
    buffer: Buffer.from(qr.split(",")[1], "base64"),
  });
  await b.getByText("互动统计", { exact: true }).waitFor();
  await b
    .getByText(/1 语音/)
    .first()
    .waitFor();
  console.log("Social Web OK");
} finally {
  await browser.close();
}
