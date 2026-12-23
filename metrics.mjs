import os from "node:os";
import { readFile, statfs } from "node:fs/promises";

// Read the Linux host view available to this container, without privileged mounts.
function cpuCounters() {
  const cores = os.cpus();
  let total = 0,
    idle = 0;
  for (const { times } of cores) {
    total += times.user + times.nice + times.sys + times.idle + times.irq;
    idle += times.idle;
  }
  return { cores: cores.length, total, idle };
}
function capacity(total, available) {
  if (!(total > 0) || !Number.isFinite(available)) return null;
  const used = Math.max(0, total - available);
  return { used, total, percent: Math.round((used * 1000) / total) / 10 };
}
async function memory() {
  const text = await readFile("/proc/meminfo", "utf8");
  const value = (name) =>
    Number(text.match(new RegExp("^" + name + ":\\s+(\\d+)", "m"))?.[1]) * 1024;
  return capacity(value("MemTotal"), value("MemAvailable"));
}
async function filesystem() {
  const { blocks, bsize, bfree } = await statfs(process.cwd());
  return capacity(blocks * bsize, bfree * bsize);
}
let previous = cpuCounters(),
  latest = null;
const samples = [];
async function sample() {
  const now = cpuCounters();
  const elapsed = now.total - previous.total;
  const cpu =
    elapsed > 0 && now.cores === previous.cores
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(1000 * (1 - (now.idle - previous.idle) / elapsed)) / 10,
          ),
        )
      : null;
  previous = now;
  const [ram, disk] = await Promise.all([
    memory().catch(() => null),
    filesystem().catch(() => null),
  ]);
  const at = Date.now();
  latest = {
    at,
    cpu,
    cores: now.cores,
    platform: os.platform(),
    arch: os.arch(),
    load: os.loadavg().map((v) => Number(v.toFixed(2))),
    memory: ram,
    disk,
    uptime: Math.floor(os.uptime()),
    appUptime: Math.floor(process.uptime()),
    rss: process.memoryUsage.rss(),
  };
  samples.push({ at, cpu, memory: ram?.percent ?? null });
  while (samples.length > 121 || samples[0]?.at < at - 600000) samples.shift();
}
async function collect() {
  try {
    await sample();
  } catch {
    latest = null;
  }
  setTimeout(collect, 10000).unref();
}
setTimeout(collect, 1000).unref();
export function metrics() {
  return latest && { ...latest, samples };
}
