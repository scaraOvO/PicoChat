import React from "react";
import { Command } from "cmdk";
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
} from "@floating-ui/dom";
import {
  Search,
  Settings,
  Users,
  UserPlus,
  Keyboard,
  MessageCircle,
  CornerDownLeft,
  X,
} from "lucide-react";

export function positionMenu(menu, point) {
  const origin = {
    getBoundingClientRect: () => new DOMRect(point.x, point.y, 0, 0),
  };
  let alive = true;
  menu.style.visibility = "hidden";
  const update = async () => {
    const { x, y } = await computePosition(origin, menu, {
      strategy: "fixed",
      placement: "bottom-start",
      middleware: [
        offset(6),
        flip({ padding: 8 }),
        shift({ padding: 8, crossAxis: true }),
      ],
    });
    if (!alive) return;
    Object.assign(menu.style, {
      left: x + "px",
      top: y + "px",
      visibility: "visible",
    });
  };
  const stop = autoUpdate(origin, menu, update);
  update().then(() => {
    if (alive) menu.querySelector("button")?.focus({ preventScroll: true });
  });
  return () => {
    alive = false;
    stop();
  };
}
export function Commands({ rooms, title, peer, open, jump, add }) {
  const actions = [
    ["添加好友", UserPlus, add],
    ["创建群聊", Users, () => open("创建群聊")],
    ["个人设置", Settings, () => open("个人设置"), ["主题", "外观", "通知"]],
    ["键盘快捷键", Keyboard, () => open("键盘快捷键")],
  ];
  return (
    <Command.Dialog
      open
      label="快捷搜索"
      onOpenChange={(v) => {
        if (!v) open("");
      }}
      loop
      overlayClassName="cmd-shade"
      contentClassName="cmd-panel"
    >
      <div className="cmd-line">
        <Search size={20} />
        <Command.Input autoFocus placeholder="搜索会话与操作" />
        <button aria-label="关闭搜索" onClick={() => open("")}>
          <X />
        </button>
      </div>
      <Command.List>
        <Command.Empty>没有匹配结果</Command.Empty>
        <Command.Group heading="会话">
          {rooms
            .filter((r) => !r.pref?.hidden)
            .map((r) => {
              const u = !r.title && peer(r);
              const Icon = r.title ? Users : MessageCircle;
              return (
                <Command.Item
                  key={r.room}
                  value={r.room}
                  keywords={[
                    title(r),
                    ...(u ? [u.name, String(u.uid), u.nick] : []),
                  ].filter(Boolean)}
                  onSelect={() => jump(r.room)}
                >
                  <Icon />
                  <span>{title(r)}</span>
                  {u?.name && <small>@{u.name}</small>}
                  <CornerDownLeft />
                </Command.Item>
              );
            })}
        </Command.Group>
        <Command.Group heading="快捷操作">
          {actions.map(([name, Icon, run, keywords]) => (
            <Command.Item
              key={name}
              value={name}
              keywords={keywords}
              onSelect={run}
            >
              <Icon />
              <span>{name}</span>
              <CornerDownLeft />
            </Command.Item>
          ))}
        </Command.Group>
      </Command.List>
    </Command.Dialog>
  );
}
