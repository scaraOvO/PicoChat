const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
async function start() {
  const config = path.join(path.dirname(process.execPath), "server.txt");
  try {
    const url = new URL(
      fs.existsSync(config)
        ? fs.readFileSync(config, "utf8").trim()
        : "http://localhost:8787",
    );
    if (
      url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname)
      )
    )
      throw Error("请使用 HTTPS");
    url.searchParams.set("windows", "1");
    Menu.setApplicationMenu(null);
    const win = new BrowserWindow({
      width: 1190,
      height: 815,
      minWidth: 760,
      minHeight: 550,
      title: "PicoChat",
      backgroundMaterial: "mica",
      titleBarStyle: "hidden",
      titleBarOverlay: { color: "#f3f6fb", symbolColor: "#18344c", height: 38 },
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    win.webContents.setWindowOpenHandler(({ url: target }) => {
      try {
        const link = new URL(target);
        if (
          ["http:", "https:"].includes(link.protocol) &&
          !link.username &&
          !link.password
        )
          shell.openExternal(link.href).catch(() => {});
      } catch {}
      return { action: "deny" };
    });
    win.webContents.on("will-navigate", (ev, to) => {
      if (new URL(to).origin !== url.origin) ev.preventDefault();
    });
    win.webContents.session.setPermissionRequestHandler((wc, p, cb) =>
      cb(p === "notifications" && new URL(wc.getURL()).origin === url.origin),
    );
    await win.loadURL(url.href);
  } catch (e) {
    dialog.showErrorBox(
      "PicoChat",
      "请检查网络和程序旁的 server.txt\n" + e.message,
    );
    app.quit();
  }
}
app.whenReady().then(start);
app.on("window-all-closed", () => app.quit());
