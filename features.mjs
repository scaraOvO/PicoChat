import { changed, stream, createCard, updateCard } from "./social.mjs";
import { linksFor } from "./preview.mjs";
import { notify, ready } from "./notify.mjs";
import { PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import QRCode from "qrcode";
export async function features({
  db,
  users,
  sessions,
  rooms,
  messages,
  check,
  str,
  refresh,
  push,
  ordered,
  store,
  Bucket,
  id,
  hash,
  digest,
  sockets,
  verify,
}) {
  const assets = db.collection("assets"),
    jobs = db.collection("scheduled");
  await jobs.createIndex({ due: 1 });
  await rooms.createIndex({ invite: 1 }, { sparse: true, unique: true });
  const day = 86400000,
    clock = () => Date.now();
  const pref = (u, rid) => u.prefs?.[rid] || {};
  const manager = (r, uid) => r.owner === uid || r.admins.includes(uid);
  const canSpeak = (r, uid) =>
    !r.muted.includes(uid) && (!r.silent || manager(r, uid));
  const audit = (uid, cmd, target) => ({
    $each: [{ uid, cmd, target, time: clock() }],
    $slice: -300,
  });
  async function fresh(r) {
    const expired = r.muted.filter(
      (x) => r.until?.[x] && r.until[x] <= clock(),
    );
    if (expired.length) {
      r.muted = r.muted.filter((x) => !expired.includes(x));
      await rooms.updateOne({ _id: r._id }, { $set: { muted: r.muted } });
      refresh(r.members);
    }
    return r;
  }
  const visible = (uid, rid) => ({ room: rid, hidden: { $ne: uid } });
  async function summary(u, r) {
    await fresh(r);
    const uid = u._id,
      rid = r._id,
      p = pref(u, rid),
      filter = visible(uid, rid);
    const [last, unread, days] = await Promise.all([
      messages.find(filter).sort({ time: -1 }).limit(1).next(),
      messages.countDocuments({
        ...filter,
        time: { $gt: r.read?.[uid] || 0 },
        from: { $ne: uid },
        recalled: { $ne: true },
      }),
      r.owner
        ? []
        : (stream(rid).days ??
          messages
            .aggregate([
              {
                $match: {
                  room: rid,
                  time: { $gte: r.created },
                  recalled: { $ne: true },
                },
              },
              {
                $group: {
                  _id: {
                    $floor: { $divide: [{ $add: ["$time", 28800000] }, day] },
                  },
                },
              },
            ])
            .toArray()
            .then((rows) => ({
              length: rows.length,
              latest: rows.reduce((max, row) => Math.max(max, row._id), -1),
            }))),
    ]);
    if (!r.owner) stream(rid).days = days;
    const { log, invite, waiting, wallpapers, wallOffer, ...safe } = r;
    const link = last && linksFor(last)[0];
    return {
      ...safe,
      room: rid,
      lastId: last?._id,
      pref: p,
      wallpaper: wallpapers?.[uid],
      wallOffer: r.owner ? undefined : wallOffer,
      unread,
      days: days.length,
      waiting: manager(r, uid) ? waiting || [] : [],
      lastFrom: last?.from,
      last: last?.burn
        ? "[阅后即焚]"
        : last?.text?.startsWith("📎 ") && last.file?.mime.startsWith("image/")
          ? last.file.sticker
            ? "[表情]"
            : "[图片]"
          : last?.text?.startsWith("📎 ") &&
              last.file?.mime.startsWith("video/")
            ? "[视频]"
            : link?.only
              ? "[链接] " + link.host
              : last?.text || "",
      time: last?.time || r.created,
    };
  }
  function redact(m, uid) {
    const { hidden, stars, opened, ...rest } = m;
    if (m.burn)
      return {
        _id: m._id,
        from: m.from,
        room: m.room,
        time: m.time,
        text:
          opened?.includes(uid) || !m.audience?.includes(uid)
            ? "已焚毁"
            : "阅后即焚",
        burn: true,
        consumed: !!opened?.includes(uid) || !m.audience?.includes(uid),
      };
    const links = linksFor(m);
    return {
      ...rest,
      star: !!stars?.includes(uid),
      ...(links.length ? { links } : {}),
    };
  }
  async function typingAllowed(r) {
    if (r.owner) return true;
    const people = await users
      .find(
        { _id: { $in: r.members } },
        { projection: { typewriter: 1, prefs: 1 } },
      )
      .toArray();
    return people.every(
      (x) => x.typewriter !== false && pref(x, r._id).typing !== false,
    );
  }
  async function deliver(r, msg) {
    const uid = msg.from;
    check(r.members.includes(uid) && canSpeak(r, uid), "已禁言或不在群中");
    if (msg.reply)
      check(
        await messages.findOne({
          _id: msg.reply,
          room: r._id,
          recalled: { $ne: true },
          burn: { $ne: true },
        }),
        "引用消息已失效",
      );
    if (msg.mentions?.includes(0))
      check(manager(r, uid), "不再具备全员提醒权限");
    if (msg.burn) msg.audience = r.members.filter((x) => x !== uid);
    const last = await messages.findOne(
      { room: r._id },
      { sort: { time: -1 }, projection: { time: 1 } },
    );
    msg.time = Math.max(clock(), (last?.time || 0) + 1);
    await messages.insertOne(msg);
    changed(r._id, msg._id);
    const cache = stream(r._id);
    if (cache.days) {
      const today = Math.floor((msg.time + 28800000) / day);
      if (today !== cache.days.latest) {
        cache.days.length++;
        cache.days.latest = today;
      }
    }
    const others = await users
      .find(
        { _id: { $in: r.members, $ne: uid }, banned: { $ne: true } },
        { projection: { _id: 1, ["prefs." + r._id]: 1 } },
      )
      .toArray();
    const ids = others
      .filter((x) => !pref(x, r._id).quiet && !pref(x, r._id).hidden)
      .map((x) => x._id);
    push(
      {
        type: "message",
        room: r._id,
        uid,
        text: msg.burn ? "[阅后即焚]" : msg.text.slice(0, 90),
        pat: msg.pat,
      },
      ids,
    );
    notify(sessions, ids, msg).catch((e) => console.error("push", e.message));
    push(
      { type: "typing", room: r._id, uid, text: "", committed: msg._id },
      r.members,
      uid,
    );
    refresh(r.members);
    return { mid: msg._id };
  }
  let ticking = false;
  setInterval(async () => {
    if (ticking) return;
    ticking = true;
    try {
      const due = await jobs
        .find({ due: { $lte: clock() } })
        .limit(30)
        .toArray();
      for (const job of due)
        await ordered(async () => {
          if (!(await jobs.findOne({ _id: job._id }))) return;
          const r = await rooms.findOne({
            _id: job.msg.room,
            created: job.created,
          });
          try {
            check(
              r &&
                (await users.findOne({
                  _id: job.msg.from,
                  banned: { $ne: true },
                })),
            );
            await deliver(await fresh(r), job.msg);
          } catch (e) {
            if (!e.status && e.code !== 11000) throw e;
            if (e.status) {
              await jobs.updateOne(
                { _id: job._id },
                { $unset: { due: 1 }, $set: { failed: true } },
              );
              refresh([job.msg.from]);
              return;
            }
          }
          await jobs.deleteOne({ _id: job._id });
          refresh([job.msg.from]);
        });
      for (const r of await rooms
        .find({ muted: { $ne: [] }, until: { $exists: true } })
        .project({ _id: 1 })
        .toArray())
        await ordered(async () => {
          const current = await rooms.findOne({ _id: r._id });
          if (current) await fresh(current);
        });
    } catch (e) {
      console.error("schedule", e.message);
    } finally {
      ticking = false;
    }
  }, 1500).unref();
  async function execute(op, b, u, token, room) {
    const uid = u._id,
      rid = b.room,
      t = b.uid,
      cmd = b.cmd;
    const session = digest(token);
    const updateUser = async (fields) => {
      await users.updateOne({ _id: uid }, { $set: fields });
      refresh([uid]);
    };
    const invalidate = async (filter) => {
      await sessions.deleteMany(filter);
      for (const s of sockets)
        if (
          s.uid === uid &&
          digest(s.token) !== session &&
          !(await sessions.findOne({ _id: digest(s.token) }))
        )
          s.close(4001);
    };
    switch (op) {
      case "friendQR": {
        const base = str(b.base, 256);
        check(/^https?:\/\/[a-zA-Z0-9.\-:\[\]]+$/.test(base));
        const url = base + "/?friend=" + uid;
        return {
          url,
          qr: await QRCode.toDataURL(url, {
            width: 512,
            margin: 4,
            errorCorrectionLevel: "H",
            color: { dark: "#084C48", light: "#ffffff" },
          }),
        };
      }
      case "devices":
        return {
          devices: (
            await sessions.find({ uid, expires: { $gt: new Date() } }).toArray()
          ).map((x) => ({
            id: digest(x._id),
            name: x.device || "PicoChat",
            time: x.seen || +x.expires - 30 * day,
            current: x._id === session,
          })),
        };
      case "revoke": {
        const device = (await sessions.find({ uid }).toArray()).find(
          (x) => digest(x._id) === b.device,
        );
        check(device && device._id !== session);
        await invalidate({ _id: device._id });
        return;
      }
      case "password": {
        check(
          typeof b.old === "string" &&
            b.old.length <= 128 &&
            (await verify(u, b.old)),
          "当前密码错误",
        );
        check(
          typeof b.password === "string" &&
            b.password.length >= 8 &&
            b.password.length <= 128,
          "密码需 8–128 位",
        );
        const salt = id();
        await updateUser({ salt, password: await hash(b.password, salt) });
        await invalidate({ uid, _id: { $ne: session } });
        return;
      }
      case "apns": {
        check(
          typeof b.device === "string" && /^[a-f0-9]{32,256}$/.test(b.device),
        );
        await sessions.updateMany({ apns: b.device }, { $unset: { apns: 1 } });
        await sessions.updateOne(
          { _id: session },
          { $set: { apns: b.device } },
        );
        return { ready };
      }
      case "typewriter": {
        check(typeof b.enabled === "boolean");
        await updateUser({ typewriter: b.enabled });
        if (!b.enabled)
          for (const r of await rooms
            .find({ members: uid, owner: { $exists: false } })
            .toArray())
            for (const x of r.members)
              push(
                { type: "typing", uid: x, room: r._id, text: "" },
                r.members,
              );
        return;
      }
      case "join": {
        const r = await rooms.findOne({ invite: str(b.code, 64) });
        check(
          r && !r.members.includes(uid) && r.members.length < 200,
          "邀请失效、群已满或已加入",
        );
        check((r.waiting || []).length < 300);
        await rooms.updateOne({ _id: r._id }, { $addToSet: { waiting: uid } });
        refresh(r.members);
        return;
      }
      case "upload": {
        const buf = Buffer.from(str(b.data, 11200000), "base64");
        check(buf.length && buf.length <= 8 * 1024 * 1024, "文件上限为 8 MiB");
        const key = id(),
          name = str(b.name, 160).replace(/[\/\\\x00-\x1f]/g, "_");
        let mime = "application/octet-stream";
        if (buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a")
          mime = "image/png";
        else if (buf.subarray(0, 3).toString("hex") === "ffd8ff")
          mime = "image/jpeg";
        else if (buf.subarray(0, 3).toString() === "GIF") mime = "image/gif";
        else if (
          buf.subarray(0, 4).toString() === "RIFF" &&
          buf.subarray(8, 12).toString() === "WEBP"
        )
          mime = "image/webp";
        else if (buf.subarray(4, 8).toString() === "ftyp") {
          const kind = buf.subarray(8, 12).toString();
          mime = /^(heic|heix|mif1|hevc|hevx)$/.test(kind)
            ? "image/heic"
            : kind === "avif"
              ? "image/avif"
              : kind === "qt  "
                ? "video/quicktime"
                : "video/mp4";
        } else if (buf.subarray(0, 4).toString("hex") === "1a45dfa3")
          mime = "video/webm";
        if (
          buf.toString("ascii", 0, 4) === "RIFF" &&
          buf.toString("ascii", 8, 12) === "WAVE"
        )
          mime = "audio/wav";
        else if (
          buf.toString("ascii", 0, 3) === "ID3" ||
          (buf[0] === 255 && (buf[1] & 224) === 224)
        )
          mime = "audio/mpeg";
        else if (mime === "video/mp4" && /\.m4a$/i.test(name))
          mime = "audio/mp4";
        check(![".", ".."].includes(name));
        const file = {
          key,
          name,
          mime,
          size: buf.length,
          ...(b.sticker ? { sticker: true } : {}),
        };
        const used = await assets
          .aggregate([
            { $match: { uid } },
            { $group: { _id: null, size: { $sum: "$file.size" } } },
          ])
          .next();
        check(
          (used?.size || 0) + buf.length <= 536870912,
          "账号上传空间已达 512 MiB",
        );
        if (b.sticker)
          check(
            mime.startsWith("image/") && buf.length <= 2097152,
            "表情需为 2 MiB 内图片",
          );
        await store.send(
          new PutObjectCommand({
            Bucket,
            Key: "files/" + key,
            Body: buf,
            ContentType: mime,
          }),
        );
        await assets.insertOne({ _id: key, uid, file });
        if (b.sticker) {
          await users.updateOne(
            { _id: uid },
            { $push: { stickers: { $each: [file], $slice: -60 } } },
          );
          refresh([uid]);
        }
        return file;
      }
      case "scheduled":
        return {
          jobs: await jobs.find({ "msg.from": uid }).sort({ due: 1 }).toArray(),
        };
      case "cancel":
        await jobs.deleteOne({ _id: str(b.id, 60), "msg.from": uid });
        refresh([uid]);
        return;
      case "favorites": {
        const ids = (await rooms.find({ members: uid }).toArray()).map(
          (r) => r._id,
        );
        return {
          rows: (
            await messages
              .find({
                room: { $in: ids },
                stars: uid,
                hidden: { $ne: uid },
                burn: { $ne: true },
              })
              .sort({ time: -1 })
              .toArray()
          ).map((m) => redact(m, uid)),
        };
      }
      case "download": {
        const key = str(b.key, 60),
          asset = await assets.findOne({ _id: key });
        check(asset);
        if (asset.uid !== uid) {
          const chat = await room();
          check(
            chat.wallpapers?.[uid] === key ||
              (!chat.owner && chat.wallOffer?.key === key) ||
              (await messages.findOne({
                room: rid,
                "file.key": key,
                hidden: { $ne: uid },
                recalled: { $ne: true },
              })),
          );
        }
        return async () => {
          const obj = await store.send(
            new GetObjectCommand({ Bucket, Key: "files/" + key }),
          );
          return {
            ...asset.file,
            data: Buffer.from(await obj.Body.transformToByteArray()).toString(
              "base64",
            ),
          };
        };
      }
    }
    const r = await fresh(await room()),
      boss = manager(r, uid);
    const save = async (update) => {
      await rooms.updateOne({ _id: rid }, update);
      refresh(r.members.concat(Number.isSafeInteger(t) ? [t] : []));
    };
    const get = async (mid) => {
      const m = await messages.findOne({
        _id: str(mid, 60),
        ...visible(uid, rid),
        recalled: { $ne: true },
      });
      check(m, "消息不存在或已撤回");
      return m;
    };
    switch (op) {
      case "groupFiles": {
        check(!!r.owner);
        const filter = {
          ...visible(uid, rid),
          "file.key": { $exists: true },
          "file.sticker": { $ne: true },
          box: { $exists: false },
          burn: { $ne: true },
          recalled: { $ne: true },
        };
        if (b.before != null) {
          check(Number.isSafeInteger(b.before));
          filter.$or = [
            { time: { $lt: b.before } },
            { time: b.before, _id: { $lt: str(b.beforeId, 100) } },
          ];
        }
        const rows = await messages
          .find(filter, { projection: { file: 1, time: 1, from: 1 } })
          .sort({ time: -1, _id: -1 })
          .limit(41)
          .toArray();
        return { rows: rows.slice(0, 40), more: rows.length > 40 };
      }
      case "album": {
        check(!r.owner);
        const rows = await messages
          .find(
            {
              ...visible(uid, rid),
              "file.mime": /^image\//,
              box: { $exists: false },
              recalled: { $ne: true },
              time: {
                $lt: Number.isSafeInteger(b.before)
                  ? b.before
                  : Number.MAX_SAFE_INTEGER,
                $gte: r.created,
              },
            },
            { projection: { file: 1, time: 1 } },
          )
          .sort({ time: -1 })
          .limit(30)
          .toArray();
        return { rows };
      }
      case "stats": {
        const counts = await messages
          .aggregate([
            {
              $match: {
                ...visible(uid, rid),
                recalled: { $ne: true },
                time: { $gte: r.created },
              },
            },
            {
              $group: {
                _id: "$from",
                count: { $sum: 1 },
                voice: {
                  $sum: { $cond: [{ $eq: ["$widget.kind", "voice"] }, 1, 0] },
                },
                reactions: {
                  $sum: {
                    $add: [
                      {
                        $size: {
                          $objectToArray: { $ifNull: ["$reactions", {}] },
                        },
                      },
                      {
                        $reduce: {
                          input: {
                            $objectToArray: {
                              $ifNull: ["$extraReactions", {}],
                            },
                          },
                          initialValue: 0,
                          in: { $add: ["$$value", { $size: "$$this.v" }] },
                        },
                      },
                    ],
                  },
                },
              },
            },
          ])
          .toArray();
        const dates = await messages
          .aggregate([
            {
              $match: {
                ...visible(uid, rid),
                time: { $gte: r.created },
                recalled: { $ne: true },
              },
            },
            {
              $group: {
                _id: {
                  $floor: { $divide: [{ $add: ["$time", 28800000] }, day] },
                },
                authors: { $addToSet: "$from" },
              },
            },
            { $match: { "authors.1": { $exists: true } } },
            { $sort: { _id: -1 } },
          ])
          .toArray();
        let streak = 0,
          today = Math.floor((clock() + 28800000) / day);
        if (dates[0]?._id === today - 1) today--;
        for (const d of dates) {
          if (d._id !== today - streak) break;
          streak++;
        }
        return { counts, streak };
      }
      case "widget": {
        check(canSpeak(r, uid), "你已被禁言");
        const m = await get(b.mid),
          widget = updateCard(m.widget, b, uid, check);
        await messages.updateOne({ _id: m._id }, { $set: { widget } });
        changed(rid, m._id);
        push(
          { type: "widget", room: rid, mid: m._id, widget },
          r.members.filter((x) => !m.hidden?.includes(x)),
        );
        return { widget };
      }
      case "wallpaper": {
        const field = "wallpapers." + uid;
        const offer = r.wallOffer;
        if (cmd === "set") {
          const key = str(b.key, 60);
          const asset = await assets.findOne({ _id: key, uid });
          check(
            asset && ["image/jpeg", "image/png"].includes(asset.file.mime),
            "请选择 PNG 或 JPEG 图片",
          );
          await save({
            $set: { [field]: key },
            ...(offer?.from === uid ? { $unset: { wallOffer: 1 } } : {}),
          });
        } else {
          check(!r.owner && r.members.length === 2, "只能与好友共享背景");
          if (cmd === "offer") {
            const key = r.wallpapers?.[uid];
            check(key && key === b.key && !offer, "请刷新后重试");
            await save({ $set: { wallOffer: { id: id(), key, from: uid } } });
          } else {
            check(offer && offer.id === b.offer, "邀请已失效");
            if (cmd === "cancel") check(offer.from === uid);
            else
              check(offer.from !== uid && ["accept", "decline"].includes(cmd));
            await save({
              $unset: { wallOffer: 1 },
              ...(cmd === "accept" ? { $set: { [field]: offer.key } } : {}),
            });
          }
        }
        return;
      }
      case "pref": {
        const fields = {};
        for (const key of [
          "pin",
          "hidden",
          "quiet",
          "typing",
          "category",
          "background",
        ]) {
          const v = b[key];
          if (v === undefined) continue;
          if (key === "category") str(v, 24, 0);
          else if (key === "background")
            check(typeof v === "string" && /^(#[0-9a-f]{6}|)$/i.test(v));
          else check(typeof v === "boolean");
          fields["prefs." + rid + "." + key] = v;
        }
        if (b.background !== undefined)
          await save({
            $unset: {
              ["wallpapers." + uid]: 1,
              ...(r.wallOffer?.from === uid ? { wallOffer: 1 } : {}),
            },
          });
        await updateUser(fields);
        if (b.typing === false)
          for (const x of r.members)
            push({ type: "typing", uid: x, room: rid, text: "" }, r.members);
        return;
      }
      case "ack": {
        const m = await messages.findOne({ _id: str(b.mid, 60), room: rid });
        check(m);
        const max = { ["delivered." + uid]: m.time };
        if (b.read === true) max["read." + uid] = m.time;
        if (
          (r.delivered?.[uid] || 0) < m.time ||
          (b.read === true && (r.read?.[uid] || 0) < m.time)
        )
          await save({ $max: max });
        return;
      }
      case "send": {
        check(canSpeak(r, uid), "你已被禁言");
        // Stable primary key for retries, scoped to the sender and conversation.
        const mid = b.clientId
          ? digest(JSON.stringify([uid, rid, str(b.clientId, 80)])).slice(0, 48)
          : id();
        if (b.clientId) {
          if (await messages.findOne({ _id: mid }, { projection: { _id: 1 } }))
            return { mid };
          if (await jobs.findOne({ _id: mid }, { projection: { _id: 1 } }))
            return { scheduled: true };
        }
        const msg = {
          _id: mid,
          room: rid,
          from: uid,
          text: str(b.text ?? "", 4000, 0),
        };
        if (b.file) {
          const asset = await assets.findOne({ _id: str(b.file, 60), uid });
          check(asset);
          msg.file = asset.file;
          if (!msg.text) msg.text = "📎 " + asset.file.name;
        }
        if (b.box !== undefined) {
          check(
            !b.forward &&
              !b.burn &&
              !b.options &&
              !b.widget &&
              !b.spoiler &&
              !b.pat &&
              !b.text &&
              !b.due,
          );
          msg.box = str(b.box, 24000);
          check(/^[A-Za-z0-9+/]+=*$/.test(msg.box));
          msg.text = "🔒 密聊";
        }
        if (b.forward) {
          check(
            typeof b.source === "string" &&
              (await rooms.findOne({ _id: b.source, members: uid })),
          );
          const original = await messages.findOne({
            _id: str(b.forward, 60),
            ...visible(uid, b.source),
            burn: { $ne: true },
            recalled: { $ne: true },
          });
          check(original && !original.box);
          msg.text = original.text;
          if (original.spoiler) msg.spoiler = original.spoiler;
          if (original.widget) {
            msg.widget = original.widget;
            if (msg.widget.kind === "music")
              Object.assign(msg.widget, { playing: false, position: 0 });
          }
          if (original.file) msg.file = original.file;
        }
        if (b.reply) {
          const q = await get(b.reply);
          check(!q.burn);
          msg.reply = q._id;
        }
        if (b.pat) {
          check(r.members.includes(b.pat));
          msg.pat = b.pat;
          msg.text =
            u.nick + " 拍了拍 " + (await users.findOne({ _id: b.pat })).nick;
        }
        if (b.options) {
          check(
            r.owner &&
              Array.isArray(b.options) &&
              b.options.length >= 2 &&
              b.options.length <= 10,
          );
          msg.options = b.options.map((x) => str(x, 80));
          msg.votes = {};
        }
        if (b.burn) {
          check(!msg.file && !msg.options && !msg.pat, "阅后即焚仅支持文字");
          msg.burn = true;
          msg.opened = [uid];
        }
        if (b.widget) {
          check(!b.burn && !b.forward && !b.options && !b.pat);
          await createCard(msg, b.widget, { rooms, users, str, check });
        }
        check(msg.text, "消息不能为空");
        if (b.spoiler) {
          check(
            !msg.file &&
              !msg.burn &&
              !msg.options &&
              !msg.widget &&
              !msg.pat &&
              !b.forward,
            "剧透仅支持文字",
          );
          msg.spoiler = msg.text;
          msg.text = "[剧透]";
        }
        if (b.mentions) {
          check(
            r.owner &&
              Array.isArray(b.mentions) &&
              b.mentions.length <= 200 &&
              b.mentions.every(
                (x) => r.members.includes(x) || (x === 0 && boss),
              ),
            "仅群主和管理员可提醒所有人",
          );
          msg.mentions = b.mentions;
        }
        if (b.due) {
          check(
            Number.isSafeInteger(b.due) &&
              b.due > clock() &&
              b.due < clock() + 366 * day,
            "请选择未来一年内的时间",
          );
          await jobs.insertOne({
            _id: msg._id,
            created: r.created,
            due: b.due,
            msg,
          });
          refresh([uid]);
          return { scheduled: true };
        }
        return deliver(r, msg);
      }
      case "batch": {
        check(
          ["star", "delete"].includes(cmd) &&
            Array.isArray(b.ids) &&
            b.ids.length > 0 &&
            b.ids.length <= 50 &&
            b.ids.every((x) => typeof x === "string"),
        );
        const filter = {
          ...visible(uid, rid),
          _id: { $in: b.ids },
          recalled: { $ne: true },
          burn: { $ne: true },
          box: null,
        };
        check(
          (await messages.countDocuments(filter)) === b.ids.length,
          "部分消息已不可用",
        );
        await messages.updateMany(filter, {
          $addToSet: { [cmd === "star" ? "stars" : "hidden"]: uid },
        });
        changed(rid);
        refresh([uid]);
        return;
      }
      case "message": {
        const m = await get(b.mid),
          filter = { _id: m._id };
        changed(rid, m._id, cmd === "recall");
        if (cmd === "edit") {
          check(
            m.from === uid &&
              canSpeak(r, uid) &&
              !m.burn &&
              !m.pat &&
              !m.options &&
              !m.widget &&
              !m.box &&
              !m.file,
            "无法编辑该消息",
          );
          check((b.edited ?? 0) === (m.edited ?? 0), "消息已变更，请重新编辑");
          await messages.updateOne(filter, {
            $set: {
              [m.spoiler ? "spoiler" : "text"]: str(b.text, 4000),
              edited: Math.max(clock(), (m.edited || 0) + 1),
            },
          });
          refresh(r.members);
          return;
        }
        if (cmd === "open") {
          check(
            m.burn &&
              m.audience?.includes(uid) &&
              m.text &&
              !m.opened.includes(uid),
            "消息已焚毁",
          );
          const opened = [...m.opened, uid];
          await messages.updateOne(filter, {
            $set: {
              opened,
              ...(m.audience.every(
                (x) => opened.includes(x) || !r.members.includes(x),
              )
                ? { text: "" }
                : {}),
            },
          });
          refresh([uid]);
          return { text: m.text };
        }
        let changes;
        if (cmd === "delete") changes = { $addToSet: { hidden: uid } };
        else if (cmd === "recall") {
          check(m.from === uid || boss);
          await messages.replaceOne(filter, {
            _id: m._id,
            room: rid,
            from: m.from,
            time: m.time,
            text: "消息已撤回",
            recalled: true,
            recalledBy: uid,
            hidden: m.hidden || [],
          });
          refresh(r.members);
          return;
        } else {
          check(!m.burn);
          if (cmd === "star")
            changes = {
              [m.stars?.includes(uid) ? "$pull" : "$addToSet"]: { stars: uid },
            };
          else if (cmd === "react") {
            const emoji = str(b.emoji, 18);
            // Keep one string per user for clients predating multiple reactions.
            const mine = new Set(
              [m.reactions?.[uid], ...(m.extraReactions?.[uid] || [])].filter(
                Boolean,
              ),
            );
            if (!mine.delete(emoji)) {
              check(mine.size < 12, "每条消息最多回应 12 种表情");
              mine.add(emoji);
            }
            const [first, ...rest] = mine;
            changes = {};
            for (const [key, value] of [
              ["reactions", first],
              ["extraReactions", rest.length ? rest : null],
            ]) {
              const op = value ? "$set" : "$unset";
              (changes[op] ??= {})[key + "." + uid] = value || 1;
            }
          } else if (cmd === "vote") {
            check(
              canSpeak(r, uid) &&
                m.options &&
                Number.isInteger(b.index) &&
                m.options[b.index],
            );
            changes = { $set: { ["votes." + uid]: b.index } };
          } else if (cmd === "pin") {
            check(boss && r.owner);
            changes = { $set: { pinned: !m.pinned } };
            await rooms.updateOne(
              { _id: rid },
              { $push: { log: audit(uid, "pin") } },
            );
          } else check(false);
        }
        await messages.updateOne(filter, changes);
        refresh(["star", "delete"].includes(cmd) ? [uid] : r.members);
        return;
      }
      case "groupInfo": {
        check(r.owner);
        return {
          log: boss ? r.log || [] : [],
          applicants: boss
            ? (
                await users.find({ _id: { $in: r.waiting || [] } }).toArray()
              ).map((x) => ({ uid: x._id, nick: x.nick, name: x.name }))
            : [],
        };
      }
      case "inviteLink": {
        check(r.owner && boss);
        const code = b.rotate || !r.invite ? id() : r.invite;
        if (code !== r.invite)
          await save({
            $set: { invite: code },
            $push: { log: audit(uid, "inviteLink") },
          });
        const link = str(b.base, 256);
        check(/^https?:\/\/[a-zA-Z0-9.\-:\[\]]+$/.test(link));
        const url = link + "/?join=" + code;
        return { url, qr: await QRCode.toDataURL(url, { width: 300 }) };
      }
      case "groupEdit": {
        check(r.owner);
        const update = { $push: { log: audit(uid, cmd, t) } };
        check(
          [
            "alias",
            "profile",
            "silent",
            "transfer",
            "approve",
            "reject",
            "timed",
          ].includes(cmd),
        );
        if (cmd === "alias")
          update.$set = { ["aliases." + uid]: str(b.alias, 24, 0) };
        else {
          check(boss);
          if (cmd === "profile") {
            update.$set = {
              title: str(b.title),
              announcement: str(b.announcement || "", 800, 0),
              intro: str(b.intro || "", 300, 0),
            };
            if (b.avatar) {
              const asset = await assets.findOne({
                _id: str(b.avatar, 60),
                uid,
              });
              check(
                asset &&
                  asset.file.mime.startsWith("image/") &&
                  asset.file.size <= 2097152,
              );
              const obj = await store.send(
                new GetObjectCommand({ Bucket, Key: "files/" + asset._id }),
              );
              const key = id();
              await store.send(
                new PutObjectCommand({
                  Bucket,
                  Key: key,
                  Body: await obj.Body.transformToByteArray(),
                  ContentType: asset.file.mime,
                }),
              );
              update.$set.avatar = "/avatar/" + key;
            }
          } else if (cmd === "silent") {
            update.$set = { silent: !r.silent };
          } else if (cmd === "transfer") {
            check(r.owner === uid && r.members.includes(t) && t !== uid);
            update.$set = { owner: t };
            update.$pull = { admins: t, muted: t };
          } else if (cmd === "timed") {
            check(
              r.members.includes(t) &&
                t !== uid &&
                t !== r.owner &&
                (uid === r.owner || !r.admins.includes(t)) &&
                Number.isInteger(b.minutes) &&
                b.minutes > 0 &&
                b.minutes <= 43200,
            );
            update.$addToSet = { muted: t };
            update.$set = { ["until." + t]: clock() + b.minutes * 60000 };
          } else {
            check(r.waiting?.includes(t));
            update.$pull = { waiting: t };
            if (cmd === "approve") {
              check(r.members.length < 200);
              update.$addToSet = { members: t };
            }
          }
        }
        await save(update);
        return;
      }
      default:
        check(false, "无效操作", 404);
    }
  }
  return { execute, summary, redact, typingAllowed, canSpeak, fresh, audit };
}
