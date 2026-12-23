const byId = (id) => document.getElementById(id);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
function size(bytes) {
  if (!Number.isFinite(bytes)) return "—";
  return bytes >= 1073741824
    ? (bytes / 1073741824).toFixed(2) + " GiB"
    : Math.round(bytes / 1048576) + " MiB";
}
function duration(seconds) {
  const days = Math.floor(seconds / 86400),
    hours = Math.floor(seconds / 3600) % 24;
  return (
    (days ? days + " 天 " : "") +
    (hours ? hours + " 小时 " : "") +
    (Math.floor(seconds / 60) % 60) +
    " 分钟"
  );
}
function draw(id, samples, now) {
  const chart = byId(id).querySelector("svg"),
    line = chart.querySelector("path"),
    dot = chart.querySelector("circle");
  let path = "",
    previous = 0;
  for (const sample of samples) {
    if (!Number.isFinite(sample[id])) continue;
    const x = 295 - ((now - sample.at) * 290) / 600000,
      y = 61 - sample[id] * 0.56;
    path += (sample.at - previous > 16000 ? "M" : "L") + x + " " + y;
    dot.setAttribute("cx", x);
    dot.setAttribute("cy", y);
    previous = sample.at;
  }
  dot.style.visibility = path ? "visible" : "hidden";
  if (path && !reduced.matches && !line.getAttribute("d")) {
    line.setAttribute("pathLength", "1");
    line.animate(
      [
        { strokeDasharray: "1", strokeDashoffset: 1 },
        { strokeDasharray: "1", strokeDashoffset: 0 },
      ],
      { duration: 750, easing: "ease-out" },
    );
  }
  line.setAttribute("d", path);
}
function render(server) {
  const fresh = server && server.at !== Number(byId("sample").dataset.at);
  byId("sample").textContent = server
    ? "采样于 " + new Date(server.at).toLocaleTimeString()
    : "暂无资源数据";
  byId("sample").dataset.at = server?.at ?? "";
  for (const id of ["cpu", "memory", "disk"]) {
    const card = byId(id),
      info = server?.[id],
      percent = id === "cpu" ? info : info?.percent;
    const value = card.querySelector("strong");
    const next = Number.isFinite(percent) ? percent.toFixed(1) + "%" : "—";
    if (fresh && value.textContent !== next && !reduced.matches)
      value.animate(
        [
          { opacity: 0.4, transform: "translateY(3px)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 360 },
      );
    value.textContent = next;
    card.querySelector("small").textContent =
      id === "cpu"
        ? server
          ? server.cores + " 个逻辑核心"
          : ""
        : info
          ? size(info.used) + " / " + size(info.total)
          : "";
    if (id === "disk") {
      card.querySelector(".meter div").style.width = (percent ?? 0) + "%";
      byId("free").textContent = info
        ? "剩余 " + size(info.total - info.used)
        : "";
    } else draw(id, server?.samples ?? [], server?.at);
  }
  for (const [index, id] of ["l1", "l5", "l15"].entries())
    byId(id).textContent = server?.load[index].toFixed(2) ?? "—";
  byId("system").textContent = server
    ? (server.platform === "linux" ? "Linux" : server.platform) +
      " · " +
      server.arch
    : "—";
  for (const id of ["appUptime", "uptime"])
    byId(id).textContent = server ? duration(server[id]) : "—";
  byId("rss").textContent = size(server?.rss);
}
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
    render(data.server);
    return data.ok;
  } catch {
    render(null);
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
  button.setAttribute("aria-busy", "true");
  const ok = (await Promise.all([api(), live()])).every(Boolean);
  const title = document.querySelector("h1");
  title.className = ok ? "ok" : "bad";
  title.textContent = ok ? "所有服务运行正常" : "部分服务无法连接";
  document.querySelector("time").textContent =
    "检查于 " + new Date().toLocaleTimeString();
  button.disabled = false;
  button.removeAttribute("aria-busy");
}
button.onclick = refresh;
refresh();
setInterval(() => {
  if (!document.hidden) refresh();
}, 10000);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refresh();
});
