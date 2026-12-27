import { Badges } from "./badges.jsx";
import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Bell,
  Camera,
  Check,
  ChevronRight,
  Clock3,
  EyeOff,
  KeyRound,
  Keyboard,
  LockKeyhole,
  MonitorSmartphone,
  QrCode,
  Star,
  ArrowUpRight,
} from "lucide-react";
import { Appearance } from "./desktop.jsx";
import "./preferences.css";
import { Palette } from "./material.jsx";

function Portrait({ me, avatar, toast }) {
  const input = useRef(null);
  const [url, setUrl] = useState("");
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  return (
    <>
      <button
        type="button"
        title="更换头像"
        className="portrait"
        onClick={() => input.current.click()}
      >
        {url ? <img src={url} alt="新头像预览" /> : avatar(me)}
        <span className="camera">
          <Camera size={15} />
        </span>
      </button>
      <input
        ref={input}
        hidden
        type="file"
        name="avatar"
        accept="image/jpeg,image/png"
        onChange={(e) => {
          const f = e.target.files[0];
          if (
            f &&
            (f.size > 2097152 || !["image/jpeg", "image/png"].includes(f.type))
          ) {
            e.target.value = "";
            setUrl("");
            toast("请使用 2 MB 以内的 PNG 或 JPEG 头像");
          } else setUrl(f ? URL.createObjectURL(f) : "");
        }}
      />
    </>
  );
}
function Row({ icon: Icon, children, href, ...props }) {
  const Element = href ? "a" : "button";
  return (
    <Element
      {...props}
      {...(href ? { href, target: "_blank", rel: "noreferrer" } : {})}
    >
      <Icon />
      {children}
      {href ? <ArrowUpRight /> : <ChevronRight />}
    </Element>
  );
}
export function Preferences({
  me,
  avatar,
  visit,
  toast,
  open,
  more,
  onSave,
  badgeEditor,
  moodEditor,
  typewriter,
  notify,
  hidden,
  toggleHidden,
  archive,
  logout,
}) {
  return (
    <div className="pref-columns">
      <div className="pref-account">
        <form onSubmit={onSave}>
          <div className="pref-identity">
            <Portrait me={me} avatar={avatar} toast={toast} />
            <div>
              <b>
                {me.nick}
                <Badges person={me} />
              </b>
              <small>
                @{me.name} · {me.uid}
              </small>
              <small title={me.email}>{me.email}</small>
            </div>
          </div>
          <button
            className="pref-code"
            type="button"
            onClick={() => visit(me.uid)}
          >
            <QrCode />
            主页 · 好友码
            <ChevronRight />
          </button>
          <label>
            昵称
            <input name="nick" required defaultValue={me.nick} />
          </label>
          <label>
            签名
            <input
              name="bio"
              maxLength={120}
              placeholder="写点什么…"
              defaultValue={me.bio}
            />
          </label>
          <label className="pref-toggle">
            <EyeOff />
            隐身
            <input
              type="checkbox"
              name="invisible"
              defaultChecked={me.invisible}
            />
          </label>
          <button className="primary" aria-label="保存资料">
            <Check />
            保存资料
          </button>
        </form>
        {moodEditor}
        {badgeEditor}
        <h3>聊天记录</h3>
        {archive}
      </div>
      <div className="pref-options">
        <h3>外观与操作</h3>
        <Appearance open={open} />
        <Palette />
        <h3>聊天与通知</h3>
        <div className="pref-group">
          <label className="pref-toggle">
            <Keyboard />
            打字机{typewriter}
          </label>
          <Row icon={Bell} onClick={notify}>
            通知
          </Row>
          <Row icon={EyeOff} onClick={toggleHidden}>
            {hidden ? "恢复列表" : "显示隐藏会话"}
          </Row>
          <Row icon={Star} onClick={() => more("favorites", "收藏")}>
            收藏
          </Row>
          <Row icon={Clock3} onClick={() => more("scheduled", "待发送")}>
            待发送
          </Row>
        </div>
        <h3>账号与安全</h3>
        <div className="pref-group">
          <Row icon={LockKeyhole} onClick={() => open("应用锁")}>
            应用锁
          </Row>
          <Row
            icon={MonitorSmartphone}
            onClick={() => more("devices", "登录设备")}
          >
            登录设备
          </Row>
          <Row icon={KeyRound} onClick={() => open("修改密码")}>
            修改密码
          </Row>
        </div>
      </div>
      <small className="pref-build">
        PicoChat v{__PICO_VERSION__} · Git {__PICO_COMMIT__}
      </small>
      <div className="pref-bottom">
        <Row icon={Activity} href="/status">
          服务状态
        </Row>
        {logout}
      </div>
    </div>
  );
}
