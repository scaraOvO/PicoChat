import { api } from "./api.js";
import {
  Download,
  FileText,
  FileImage,
  FileVideo,
  FileAudio,
  FolderOpen,
} from "lucide-react";
import React, { useEffect, useState } from "react";
import {
  Monitor,
  Smartphone,
  Globe,
  LogOut,
  Search,
  Users,
  Camera,
  ChevronDown,
  ShieldCheck,
  Clock3,
  ArrowRightLeft,
  BellOff,
  QrCode,
  History,
  UserRound,
} from "lucide-react";

function deviceInfo(ua) {
  if (/^PicoChat Classic/i.test(ua)) return [Smartphone, "PicoChat Classic"];
  if (/^PicoChat Android/i.test(ua)) return [Smartphone, "PicoChat Android"];
  if (/^PicoChat Desktop/i.test(ua)) return [Monitor, "PicoChat Desktop"];
  if (/CFNetwork/.test(ua)) return [Smartphone, "PicoChat · Apple"];
  const browser = [
    ["Edg/", "Edge"],
    ["Firefox/", "Firefox"],
    ["Chrome/", "Chrome"],
    ["Safari/", "Safari"],
  ].find(([id]) => ua.includes(id));
  const os = [
    "Android",
    "iPhone",
    "iPad",
    "Windows",
    "Macintosh",
    "Linux",
  ].find((id) => ua.includes(id));
  return browser
    ? [
        Globe,
        [browser[1], os === "Macintosh" ? "macOS" : os]
          .filter(Boolean)
          .join(" · "),
      ]
    : [Monitor, ua];
}
export function DeviceList({ devices = [], revoke }) {
  return (
    <div className="device-list">
      {[...devices]
        .sort(
          (a, b) => Number(b.current) - Number(a.current) || b.time - a.time,
        )
        .map((x) => {
          const [Icon, title] = deviceInfo(x.name);
          return (
            <div className="device-entry" key={x.id}>
              <span className="device-icon">
                <Icon size={20} />
              </span>
              <div className="device-copy">
                <details>
                  <summary title={x.name}>
                    {title}
                    <ChevronDown size={14} />
                  </summary>
                  <small>{x.name}</small>
                </details>
                <time>
                  {new Date(x.time).toLocaleString("zh-CN", { hour12: false })}
                </time>
              </div>
              {x.current ? (
                <strong>本机</strong>
              ) : (
                <button onClick={() => revoke(x.id)}>
                  <LogOut />
                  退出
                </button>
              )}
            </div>
          );
        })}
    </div>
  );
}

export function GroupPicker({ friends, name, who, submit, room }) {
  const [q, search] = useState(""),
    [selected, set] = useState([]);
  const eligible = friends.filter((u) => !room?.members.includes(u.uid));
  const filtered = eligible.filter((u) =>
    [name(u), u.nick, u.name, u.uid]
      .join(" ")
      .toLowerCase()
      .includes(q.trim().replace(/^@/, "").toLowerCase()),
  );
  const full = selected.length + (room?.members.length ?? 1) >= 200;
  return (
    <form
      className="group-picker"
      onSubmit={(e) => {
        e.preventDefault();
        if (selected.length)
          submit(selected, e.currentTarget.elements.namedItem("title")?.value);
      }}
    >
      {!room && (
        <input
          aria-label="群聊名称"
          name="title"
          required
          placeholder="群聊名称"
          autoFocus
        />
      )}
      <div className="pick-search">
        <Search size={17} />
        <input
          type="search"
          aria-label="搜索好友"
          placeholder="搜索昵称、用户名或 UID"
          autoFocus={!!room}
          value={q}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
      </div>
      <div className="pick-count">
        <span>选择好友</span>
        <span aria-live="polite">已选 {selected.length} 人</span>
      </div>
      <div className="pick-list">
        {filtered.map((u) => {
          const checked = selected.includes(u.uid);
          return (
            <label key={u.uid} className={checked ? "picked" : ""}>
              {who(u)}
              <input
                type="checkbox"
                name="friend"
                value={u.uid}
                checked={checked}
                disabled={!checked && full}
                onChange={() =>
                  set(
                    checked
                      ? selected.filter((id) => id !== u.uid)
                      : [...selected, u.uid],
                  )
                }
              />
            </label>
          );
        })}
        {!filtered.length && (
          <p>
            {eligible.length
              ? "没有匹配的好友"
              : room
                ? "没有可邀请的好友"
                : "请先添加好友"}
          </p>
        )}
      </div>
      <button className="primary" disabled={!selected.length}>
        {room ? "邀请" : "创建群聊"}
        {selected.length ? " · " + selected.length : ""}
      </button>
    </form>
  );
}

export function GroupProfile({
  r,
  me,
  can,
  owner,
  editGroup,
  form,
  upload,
  tools,
  user,
  avatar,
  label,
  invite,
}) {
  const [preview, set] = useState("");
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const members = r.members.filter(
    (uid) =>
      uid !== me.uid && uid !== r.owner && (owner || !r.admins.includes(uid)),
  );
  return (
    <div className="group-profile">
      <div className="group-hero">
        <span className="group-portrait">
          {r.avatar ? <img src={r.avatar} alt="群头像" /> : <Users />}
        </span>
        <div>
          <strong>{r.title}</strong>
          <small>{r.members.length} 位成员</small>
          {r.intro && <p>{r.intro}</p>}
        </div>
      </div>
      {r.announcement && (
        <div className="group-note">
          <b>群公告</b>
          <p>{r.announcement}</p>
        </div>
      )}
      <form
        className="alias-edit"
        onSubmit={form((d) => editGroup("alias", d))}
      >
        <label>
          <UserRound size={16} />
          我的群昵称
          <input
            name="alias"
            defaultValue={r.aliases?.[me.uid]}
            placeholder={me.nick}
          />
        </label>
        <button>保存</button>
      </form>
      {can && (
        <>
          <details className="profile-editor">
            <summary>
              <Camera />
              编辑群资料
              <ChevronDown />
            </summary>
            <form
              onSubmit={form(async (d) => {
                if (d.photo.size > 2097152) throw Error("群头像不能超过 2 MiB");
                const avatar = d.photo.size ? (await upload(d.photo)).key : "";
                await editGroup("profile", {
                  title: d.title,
                  announcement: d.announcement,
                  intro: d.intro,
                  avatar,
                });
              })}
            >
              <label className="group-upload">
                <span className="group-portrait">
                  {preview || r.avatar ? (
                    <img src={preview || r.avatar} alt="头像预览" />
                  ) : (
                    <Camera />
                  )}
                </span>
                {preview ? "重新选择头像" : "更换群头像"}
                <input
                  name="photo"
                  type="file"
                  accept="image/*"
                  onChange={(e) =>
                    set(
                      e.target.files[0]
                        ? URL.createObjectURL(e.target.files[0])
                        : "",
                    )
                  }
                />
              </label>
              <label>
                群名称
                <input name="title" required defaultValue={r.title} />
              </label>
              <label>
                群介绍
                <input
                  name="intro"
                  defaultValue={r.intro}
                  placeholder="群介绍"
                />
              </label>
              <label>
                群公告
                <textarea
                  name="announcement"
                  defaultValue={r.announcement}
                  placeholder="群公告"
                />
              </label>
              <button className="primary">保存群资料</button>
            </form>
          </details>
          <div className="group-tools">
            <button
              onClick={() => editGroup("silent")}
              aria-pressed={!!r.silent}
            >
              <BellOff />
              {r.silent ? "解除全员禁言" : "全员禁言"}
            </button>
            <button onClick={invite}>
              <QrCode />
              二维码 / 邀请链接
            </button>
          </div>
          {!!tools.applicants?.length && <h3>入群申请</h3>}
          {tools.applicants?.map((x) => (
            <div className="group-person" key={x.uid}>
              {avatar(x)}
              <b>
                {x.nick} @{x.name}
              </b>
              <button onClick={() => editGroup("approve", { uid: x.uid })}>
                同意
              </button>
              <button onClick={() => editGroup("reject", { uid: x.uid })}>
                拒绝
              </button>
            </div>
          ))}
          {!!members.length && (
            <h3>
              <ShieldCheck />
              成员管理
            </h3>
          )}
          {members.map((uid) => (
            <div key={uid} className="group-person">
              {avatar(user(uid))}
              <b title={label(uid)}>{label(uid)}</b>
              <button onClick={() => editGroup("timed", { uid, minutes: 60 })}>
                <Clock3 />
                禁言 1 小时
              </button>
              {owner && (
                <button
                  onClick={() =>
                    confirm("确认转让群主？") && editGroup("transfer", { uid })
                  }
                >
                  <ArrowRightLeft />
                  转让群主
                </button>
              )}
            </div>
          ))}
          <details className="group-log">
            <summary>
              <History />
              操作日志
              <ChevronDown />
            </summary>
            {tools.log?.length ? (
              [...tools.log].reverse().map((x, i) => (
                <p key={i}>
                  {new Date(x.time).toLocaleString()} · {label(x.uid)} · {x.cmd}{" "}
                  {x.target && label(x.target)}
                </p>
              ))
            ) : (
              <small>暂无记录</small>
            )}
          </details>
        </>
      )}
    </div>
  );
}

async function downloadFile(room, file) {
  const { data } = await api("download", { room, key: file.key });
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([bytes], { type: "application/octet-stream" }),
  );
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}

function FileRow({ row: { file, time, from }, room, label, run }) {
  const [busy, setBusy] = useState(false);
  const Icon =
    { image: FileImage, video: FileVideo, audio: FileAudio }[
      file.mime.split("/")[0]
    ] || FileText;
  const size =
    file.size < 1024
      ? file.size + " B"
      : file.size < 1048576
        ? Math.ceil(file.size / 1024) + " KB"
        : (file.size / 1048576).toFixed(1) + " MB";
  return (
    <li>
      <Icon size={20} />
      <div>
        <b title={file.name}>{file.name}</b>
        <small>
          {label(from)} · {size} ·{" "}
          {new Date(time).toLocaleString("zh-CN", {
            dateStyle: "short",
            timeStyle: "short",
          })}
        </small>
      </div>
      <button
        disabled={busy}
        title={"下载 " + file.name}
        onClick={() =>
          run(async () => {
            setBusy(true);
            try {
              await downloadFile(room, file);
            } finally {
              setBusy(false);
            }
          })
        }
      >
        {busy ? "…" : <Download size={18} />}
      </button>
    </li>
  );
}
export function GroupFiles({ room, label, run }) {
  const [rows, setRows] = useState([]),
    [more, setMore] = useState(true),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  async function load() {
    const last = rows.at(-1);
    setLoading(true);
    setError("");
    try {
      const result = await api("groupFiles", {
        room,
        before: last?.time,
        beforeId: last?._id,
      });
      setRows((prev) => prev.concat(result.rows));
      setMore(result.more);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <section className="group-files">
      <ul>
        {rows.map((row) => (
          <FileRow key={row._id} {...{ row, room, label, run }} />
        ))}
      </ul>
      {loading && <p role="status">正在加载…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && more && (
        <button className="link" onClick={load}>
          {error ? "重试" : "加载更多"}
        </button>
      )}
      {!more && !rows.length && (
        <p>
          <FolderOpen />
          暂无群文件
        </p>
      )}
    </section>
  );
}
