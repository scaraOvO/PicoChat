import React, { useState, useEffect } from "react";
import { RefreshCw, ShieldCheck, FlaskConical } from "lucide-react";
import { BadgePicker } from "./badges.jsx";
import { api } from "./api.js";
import "./governance.css";

const actions = {
  approve: "通过注册",
  reject: "拒绝注册",
  promote: "设为管理员",
  demote: "撤销管理员",
  badges: "修改徽章",
};
function describe({ cmd, enabled }) {
  if (cmd === "testing") return enabled ? "开启测试模式" : "关闭测试模式";
  if (cmd === "ban") return enabled ? "停用" : "解封";
  return actions[cmd];
}
export function Governance({ who, sync, toast }) {
  const [data, set] = useState(),
    [tab, select] = useState(0),
    [q, search] = useState(""),
    [busy, wait] = useState(false),
    [editing, edit] = useState(),
    [error, fail] = useState("");
  async function update(args = {}) {
    wait(true);
    fail("");
    try {
      const result = await api("admin", args);
      set(result);
      edit(null);
      if (args.cmd) {
        toast(describe(args) + "成功");
        await sync();
      }
    } catch (e) {
      fail(e.message);
      if (!args.cmd) set(null);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    update();
  }, []);
  const reload = (
    <button title="刷新" disabled={busy} onClick={() => update()}>
      <RefreshCw size={16} />
    </button>
  );
  if (!data)
    return (
      <p>
        {error || "加载中…"}
        {reload}
      </p>
    );
  const { owner, testing, pending, people, events } = data;
  const names = new Map(people.map((u) => [u.uid, "@" + u.name]));
  function change(cmd, u, enabled) {
    const args = { cmd, uid: u?.uid, enabled };
    const hint =
      cmd === "reject"
        ? "申请将被删除，对方可重新注册。"
        : cmd === "testing"
          ? "仅影响新注册，已有申请仍需审核。"
          : "";
    if (
      confirm("确认" + describe(args) + (u ? " @" + u.name : "") + "？" + hint)
    )
      update(args);
  }
  const rows = (tab === 1 ? pending : people).filter((u) =>
    [u.nick, u.name, "@" + u.name, String(u.uid)].some((x) =>
      x.toLowerCase().includes(q.trim().toLowerCase()),
    ),
  );
  return (
    <section className="govern">
      <div>
        <ShieldCheck size={18} />
        <strong>{owner ? "站长" : "服务器管理员"}</strong>
        {reload}
      </div>
      <small>
        {people.length} 位用户 · {data.groups} 个群聊 · {data.messages} 条消息
      </small>
      <div className="test-mode">
        <FlaskConical size={18} />
        <section>
          <b>测试模式</b>
          <small>{testing ? "新用户需通过审核才能登录" : "开放注册"}</small>
        </section>
        <button
          disabled={!owner || busy}
          role="switch"
          aria-label="测试模式"
          aria-checked={testing}
          onClick={() => change("testing", null, !testing)}
        />
      </div>
      <div className="gov-tabs">
        {["用户", "待审核 " + pending.length, "操作日志"].map((x, i) => (
          <button
            key={i}
            aria-pressed={i === tab}
            onClick={() => {
              select(i);
              search("");
              edit(null);
            }}
          >
            {x}
          </button>
        ))}
      </div>
      {error && <p role="alert">{error}</p>}
      {tab === 2 ? (
        <>
          {!events.length && <p>暂无操作记录</p>}
          {events.map((e, i) => (
            <article key={i}>
              <section>
                {names.get(e.actor) || e.actor} · {describe(e)}{" "}
                {names.get(e.target) || e.target}
                <small>{new Date(e.time).toLocaleString()}</small>
              </section>
            </article>
          ))}
        </>
      ) : (
        <>
          <input
            type="search"
            placeholder="昵称、用户名或 UID"
            value={q}
            onChange={(e) => search(e.target.value)}
          />
          {!rows.length && <p>{q ? "没有匹配结果" : "暂无待审核申请"}</p>}
          {rows.map((u) => (
            <React.Fragment key={u.uid}>
              <article>
                <div>{who(u)}</div>
                <small>
                  {tab === 1
                    ? new Date(u.time).toLocaleString()
                    : u.siteOwner
                      ? "站长"
                      : u.admin
                        ? "管理员"
                        : u.banned
                          ? "已停用"
                          : ""}
                </small>
                <fieldset disabled={busy}>
                  {tab === 1 ? (
                    <>
                      <button onClick={() => change("reject", u)}>拒绝</button>
                      <button onClick={() => change("approve", u)}>通过</button>
                    </>
                  ) : (
                    <>
                      {(owner || !u.admin) && (
                        <button
                          onClick={() => edit(editing === u.uid ? null : u.uid)}
                        >
                          徽章
                        </button>
                      )}
                      {owner && !u.siteOwner && !u.banned && (
                        <button
                          onClick={() =>
                            change(u.admin ? "demote" : "promote", u)
                          }
                        >
                          {u.admin ? "撤销管理员" : "设为管理员"}
                        </button>
                      )}
                      {!u.admin && (
                        <button onClick={() => change("ban", u, !u.banned)}>
                          {u.banned ? "解封" : "停用"}
                        </button>
                      )}
                    </>
                  )}
                </fieldset>
              </article>
              {editing === u.uid && (
                <BadgePicker
                  person={u}
                  admin
                  close={() => edit(null)}
                  save={(badges) =>
                    update({ cmd: "badges", uid: u.uid, badges })
                  }
                />
              )}
            </React.Fragment>
          ))}
        </>
      )}
    </section>
  );
}
