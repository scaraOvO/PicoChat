import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const revision =
  [
    process.env.PICO_COMMIT,
    readFileSync("web/revision.txt", "utf8").trim(),
    spawnSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).stdout?.trim(),
  ]
    .find((x) => /^[0-9a-f]{7,40}$/.test(x))
    ?.slice(0, 8) ?? "local";
const version = JSON.parse(
  readFileSync("package.json", "utf8"),
).version.replace(/[.]0$/, "");
await build({
  entryPoints: ["web/main.jsx"],
  bundle: true,
  minify: true,
  loader: { ".png": "dataurl", ".svg": "dataurl" },
  outfile: "public/app.js",
  define: {
    __PICO_VERSION__: JSON.stringify(version),
    __PICO_COMMIT__: JSON.stringify(revision),
  },
});
