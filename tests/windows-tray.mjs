import { EventEmitter } from "node:events";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let window, tray;
const app = Object.assign(new EventEmitter(), {
  requestSingleInstanceLock: () => true,
  whenReady: () => Promise.resolve(),
  quit() {
    app.emit("before-quit");
    window.emit("close", {
      preventDefault() {
        assert.fail("blocked quit");
      },
    });
    app.emit("will-quit");
  },
});
class BrowserWindow extends EventEmitter {
  constructor() {
    super();
    window = this;
    this.webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler() {},
      session: { setPermissionRequestHandler() {} },
    });
  }
  loadURL() {}
  show() {
    this.visible = true;
  }
  hide() {
    this.visible = false;
  }
  focus() {}
  isDestroyed() {
    return false;
  }
  isMinimized() {
    return false;
  }
}
class Tray extends EventEmitter {
  constructor() {
    super();
    tray = this;
  }
  setToolTip(label) {
    this.tip = label;
  }
  setContextMenu(menu) {
    this.menu = menu;
  }
  destroy() {
    this.closed = true;
  }
  isDestroyed() {
    return !!this.closed;
  }
}
const electron = {
  app,
  BrowserWindow,
  Tray,
  nativeImage: {
    createFromPath: () => ({
      resize() {
        return this;
      },
      isEmpty: () => false,
    }),
  },
  Menu: { setApplicationMenu() {}, buildFromTemplate: (items) => items },
};
runInNewContext(readFileSync("windows/main.cjs", "utf8"), {
  process: { execPath: "windows/PicoChat.exe" },
  __dirname: "windows",
  URL,
  require: (id) => (id === "electron" ? electron : require(id)),
});
await new Promise((resolve) => setImmediate(resolve));
for (const reopen of [
  () => tray.emit("click"),
  () => app.emit("second-instance"),
]) {
  let prevented = false;
  window.emit("close", {
    preventDefault() {
      prevented = true;
    },
  });
  assert.ok(prevented && !window.visible);
  reopen();
  assert.ok(window.visible);
}
window.webContents.emit("page-title-updated", null, "(12) PicoChat");
assert.match(tray.tip, /12 条未读/);
tray.menu.at(-1).click();
assert.ok(tray.closed);
console.log("Tray lifecycle OK");
