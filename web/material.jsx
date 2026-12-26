import React, { useState } from "react";
import { Check, Users, MessageCirclePlus, ScanSearch } from "lucide-react";
const colors = [
  ["青屿", "#007266", "#64DBCA"],
  ["鸢尾", "#6543B4", "#CFB9FF"],
  ["深海", "#205BB1", "#A6C8FF"],
  ["蔷薇", "#A23160", "#FFB0CC"],
  ["琥珀", "#8D5100", "#FFBA70"],
  ["岩灰", "#455568", "#BDCCDF"],
];
function apply() {
  const el = document.documentElement;
  const [, light, dark] =
    colors.find(([name]) => name === localStorage["pico.palette"]) || colors[0];
  el.style.setProperty("--tone-day", light);
  el.style.setProperty("--tone-night", dark);
  el.dataset.dense = localStorage["pico.dense"] === "1" ? "true" : "false";
}
if (!new URLSearchParams(location.search).has("windows")) {
  apply();
  window.addEventListener("storage", apply);
}
export function Palette() {
  const [active, set] = useState(localStorage["pico.palette"] || colors[0][0]);
  const [dense, compact] = useState(localStorage["pico.dense"] === "1");
  return (
    <div className="tone-editor">
      <div className="tone-list" role="group" aria-label="主题色">
        {colors.map(([name, day, night]) => (
          <button
            type="button"
            key={name}
            aria-pressed={name === active}
            onClick={() => {
              localStorage["pico.palette"] = name;
              apply();
              set(name);
            }}
          >
            <span style={{ "--swatch": day, "--night": night }}>
              {name === active && <Check size={18} />}
            </span>
            {name}
          </button>
        ))}
      </div>
      <label>
        紧凑排列
        <input
          type="checkbox"
          checked={dense}
          onChange={(e) => {
            localStorage["pico.dense"] = e.target.checked ? "1" : "0";
            apply();
            compact(e.target.checked);
          }}
        />
      </label>
    </div>
  );
}
export function Welcome({ start, group }) {
  return (
    <div className="welcome">
      <svg viewBox="0 0 300 200" aria-hidden="true">
        <path
          fill="var(--pale)"
          d="M35 102Q25 67 64 49T123 23Q159 4 185 24T244 53Q280 65 264 112T230 161Q206 190 161 176T94 175Q47 183 35 102"
        />
        <ellipse
          cx="150"
          cy="103"
          rx="133"
          ry="47"
          transform="rotate(-19 150 103)"
          fill="none"
          stroke="currentColor"
          strokeOpacity=".35"
          strokeDasharray="4 5"
        />
        <g transform="rotate(9 190 110)">
          <path
            fill="var(--light)"
            stroke="currentColor"
            strokeWidth="3"
            d="M166 73h42a34 34 0 0 1 34 34v48l-22-10h-54a36 36 0 0 1 0-72Z"
          />
          <path
            stroke="currentColor"
            strokeWidth="7"
            strokeLinecap="round"
            fill="none"
            d="m182 110 10 10 20-23"
          />
        </g>
        <g transform="rotate(-8 113 95)">
          <path
            fill="currentColor"
            d="M59 84a42 42 0 0 1 42-42h30a42 42 0 0 1 0 84H82l-23 14Z"
          />
          {[0, 1, 2].map((i) => (
            <circle
              key={i}
              className="orbit-dot"
              cx={93 + i * 22}
              cy="85"
              r="6"
              fill="var(--on)"
              style={{ animationDelay: i * 0.15 + "s" }}
            />
          ))}
        </g>
        <path
          fill="currentColor"
          d="m221 15 5 13 13 5-13 5-5 13-5-13-13-5 13-5zm-174 102 3 8 8 3-8 3-3 8-3-8-8-3 8-3Z"
        />
      </svg>
      <h2>从一条消息开始</h2>
      <div>
        <button onClick={start}>
          <MessageCirclePlus />
          发起聊天
        </button>
        <button onClick={group}>
          <Users />
          建群
        </button>
      </div>
    </div>
  );
}
export function Scopes({ scope, setScope }) {
  return (
    <div className="scopes" role="group" aria-label="会话筛选">
      {["全部", "未读", "群聊", "置顶"].map((name, i) => (
        <button
          key={name}
          aria-pressed={scope === i}
          onClick={() => setScope(i)}
        >
          {name}
        </button>
      ))}
    </div>
  );
}
export function EmptyList({ reset }) {
  return (
    <div className="no-threads">
      <ScanSearch />
      没有匹配的会话<button onClick={reset}>清除筛选</button>
    </div>
  );
}
