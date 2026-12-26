import React, { useState } from "react";
import { Check, Award } from "lucide-react";
import picodev from "../Assets.xcassets/Badges/badge-picodev.imageset/picodev.svg";
import owner from "../Assets.xcassets/Badges/badge-owner.imageset/owner.svg";
import tester from "../Assets.xcassets/Badges/badge-tester.imageset/tester.svg";
import bot from "../Assets.xcassets/Badges/badge-bot.imageset/bot.svg";
import "./badges.css";
const catalog = {
  picodev: ["PicoDev", picodev],
  owner: ["站长", owner],
  tester: ["tester", tester],
  bot: ["bot", bot],
};
const known = (id) => Object.hasOwn(catalog, id);
export function Badges({ person }) {
  const worn =
    person.wornBadges ??
    Object.keys(catalog).filter((id) => catalog[id][0] === person.badge);
  if (!worn.length) return null;
  return (
    <span className="insignia">
      {worn.filter(known).map((id) => (
        <img
          key={id}
          src={catalog[id][1]}
          alt={catalog[id][0]}
          title={catalog[id][0]}
        />
      ))}
    </span>
  );
}
export function BadgePicker({ person, admin = false, save, close }) {
  const choices = admin
    ? Object.keys(catalog)
    : (person.ownedBadges || []).filter(known);
  const [selected, select] = useState(
    admin ? person.ownedBadges || [] : person.wornBadges || [],
  );
  const [busy, set] = useState(false);
  return (
    <section className="badge-picker">
      <strong>
        <Award size={18} />
        {admin ? "设置拥有的徽章" : "我的徽章"}
      </strong>
      {choices.length ? (
        <>
          <div className="badge-options">
            {choices.map((id) => {
              const [name, src] = catalog[id],
                on = selected.includes(id);
              return (
                <button
                  type="button"
                  key={id}
                  aria-pressed={on}
                  disabled={busy}
                  onClick={() =>
                    select(
                      on ? selected.filter((x) => x !== id) : [...selected, id],
                    )
                  }
                >
                  <img src={src} alt="" />
                  {name}
                  {on && <Check />}
                </button>
              );
            })}
          </div>
          <div className="badge-buttons">
            {admin ? (
              <button type="button" onClick={close}>
                取消
              </button>
            ) : (
              <button type="button" disabled={busy} onClick={() => select([])}>
                全部摘下
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                set(true);
                try {
                  await save(selected);
                } finally {
                  set(false);
                }
              }}
            >
              {admin ? "保存授权" : "保存佩戴"}
            </button>
          </div>
        </>
      ) : (
        <small>暂未获得徽章</small>
      )}
    </section>
  );
}
