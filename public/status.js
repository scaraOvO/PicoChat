const button = document.querySelector("button");
function show(id, ok, ms) {
  const row = document.getElementById(id);
  row.querySelector("span").textContent = ok ? Math.round(ms) + " ms" : "";
  const label = row.querySelector("b");
  label.className = ok ? "ok" : "bad";
  label.textContent = ok ? "正常" : ok === undefined ? "未知" : "异常";
}
async function api() {
  const start = performance.now();
  try {
    const res = await fetch("/api/status", {
      signal: AbortSignal.timeout(7000),
    });
    const data = await res.json();
    if (!data.database || !data.storage) throw new Error();
    show("api", true, performance.now() - start);
    for (const key of ["database", "storage"])
      show(key, data[key].ok, data[key].ms);
    return data.ok;
  } catch {
    show("api", false);
    show("database");
    show("storage");
    return false;
  }
}
async function live() {
  const start = performance.now();
  const ok = await new Promise((resolve) => {
    const socket = new WebSocket(
      (location.protocol === "https:" ? "wss://" : "ws://") +
        location.host +
        "/live",
    );
    const timer = setTimeout(() => finish(false), 7000);
    function finish(result) {
      clearTimeout(timer);
      resolve(result);
      socket.close();
    }
    socket.onopen = () => finish(true);
    socket.onerror = () => finish(false);
  }).catch(() => false);
  show("live", ok, performance.now() - start);
  return ok;
}
async function refresh() {
  if (button.disabled) return;
  button.disabled = true;
  button.textContent = "检查中…";
  const ok = (await Promise.all([api(), live()])).every(Boolean);
  const title = document.querySelector("h1");
  title.className = ok ? "ok" : "bad";
  title.textContent = ok ? "所有服务运行正常" : "部分服务无法连接";
  document.querySelector("time").textContent =
    "检查于 " + new Date().toLocaleTimeString();
  button.disabled = false;
  button.textContent = "刷新";
}
button.onclick = refresh;
refresh();
setInterval(() => {
  if (!document.hidden) refresh();
}, 30000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
});
