const {
  app,
  BrowserWindow,
  Menu,
  dialog,
  shell,
  Tray,
  nativeImage,
} = require("electron");
const fs = require("node:fs"),
  path = require("node:path");
let tray,
  quitting = false;
function attachTray(win, icon, url) {
  const restore = () => {
    if (win.isDestroyed()) return;
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  };
  app.on("second-instance", restore);
  tray = new Tray(icon.resize({ width: 32, height: 32 }));
  tray.setToolTip("PicoChat");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "打开 PicoChat", click: restore },
      {
        label: "服务状态",
        click: () =>
          shell.openExternal(new URL("/status", url).href).catch(() => {}),
      },
      { type: "separator" },
      { label: "退出", click: () => app.quit() },
    ]),
  );
  tray.on("click", restore);
  win.on("close", (event) => {
    if (quitting || !tray || tray.isDestroyed()) return;
    event.preventDefault();
    win.hide();
  });
  win.webContents.on("page-title-updated", (_, title) => {
    const unread = title.match(/^\((\d+)\) PicoChat$/);
    tray?.setToolTip(
      unread ? "PicoChat · " + unread[1] + " 条未读" : "PicoChat",
    );
  });
}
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
    const icon = nativeImage.createFromPath(path.join(__dirname, "icon.png"));
    const win = new BrowserWindow({
      icon,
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
    if (!icon.isEmpty()) attachTray(win, icon, url);
    await win.loadURL(url.href);
  } catch (e) {
    dialog.showErrorBox(
      "PicoChat",
      "请检查网络和程序旁的 server.txt\n" + e.message,
    );
    app.quit();
  }
}
if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(start);
app.on("before-quit", () => {
  quitting = true;
});
app.on("will-quit", () => {
  tray?.destroy();
  tray = null;
});
app.on("window-all-closed", () => app.quit());
