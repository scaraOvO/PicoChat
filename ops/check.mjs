import WebSocket from "ws";
import assert from "node:assert/strict";
import { once } from "node:events";

const base = "https://pico.xym.one";
const signal = AbortSignal.timeout(15000);
const home = await fetch(base, { signal });
assert.equal(home.status, 200);
assert.match(await home.text(), /PicoChat/);
for (const path of [
  "/app.js",
  "/app.css",
  "/icon.png",
  "/status",
  "/status.js",
  "/api/status",
  "/health",
]) {
  const response = await fetch(base + path, { signal });
  assert.equal(response.status, 200);
  if (path === "/health") assert.equal(await response.text(), "ok");
  else if (path === "/api/status")
    assert.equal((await response.json()).ok, true);
  else await response.body.cancel();
}
const api = await fetch(base + "/api/state", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: "{}",
  signal,
});
assert.equal(api.status, 401);
const ws = new WebSocket("wss://pico.xym.one/live", { handshakeTimeout: 8000 });
await once(ws, "open", { signal });
ws.send(JSON.stringify({ token: "" }));
const [code] = await once(ws, "close", { signal });
assert.equal(code, 4001);
console.log("HTTPS, assets, database, storage, API and WSS authentication OK");
