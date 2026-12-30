import { metrics } from "./metrics.mjs";
import { changed, history } from "./social.mjs";
import { linksFor, preview } from "./preview.mjs";
import { features } from "./features.mjs";
import express from "express";
import { rateLimit } from "express-rate-limit";
import { MongoClient } from "mongodb";
import { WebSocketServer } from "ws";
import {
  randomBytes,
  createHash,
  createHmac,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
} from "@aws-sdk/client-s3";
const { SECRET, ADMIN_CODE, MONGO, ENDPOINT } = process.env;
if (!SECRET || !ADMIN_CODE) throw Error("Missing configuration");
const Bucket = "picochat",
  store = new S3Client({
    region: "us-east-1",
    endpoint: ENDPOINT,
    forcePathStyle: true,
    credentials: { accessKeyId: "picochat", secretAccessKey: SECRET },
  });
const db = (await new MongoClient(MONGO).connect()).db("picochat");
const [users, rooms, messages, sessions, requests] = [
  "users",
  "rooms",
  "messages",
  "sessions",
  "requests",
].map((n) => db.collection(n));
for (const field of ["name", "email"])
  await users.createIndex({ [field]: 1 }, { unique: true });
const governance = db.collection("governance");
await users.createIndex(
  { siteOwner: 1 },
  {
    unique: true,
    partialFilterExpression: { siteOwner: true },
  },
);
// Upgrade installations that had a single administrator. Never guess between several.
if (!(await users.findOne({ siteOwner: true }))) {
  const admins = await users.find({ admin: true }).limit(2).toArray();
  if (admins.length === 1 && !admins[0].banned)
    await users.updateOne(
      { _id: admins[0]._id },
      { $set: { siteOwner: true } },
    );
}
const policy = async () => (await governance.findOne({ _id: "site" })) || {};
const bootstrap = async () =>
  !(await users.findOne({ admin: true }, { projection: { _id: 1 } }));
await sessions.createIndex({ expires: 1 }, { expireAfterSeconds: 0 });
await rooms.createIndex({ members: 1 });
await messages.createIndex({ room: 1, time: 1 });
const app = express(),
  id = () => randomBytes(24).toString("hex"),
  digest = (t) => createHash("sha256").update(t).digest("hex");
const check = (ok, msg = "没有操作权限", status = 403) => {
  if (!ok) throw Object.assign(Error(msg), { status });
};
function str(v, max = 40, min = 1) {
  check(
    typeof v === "string" && v.trim().length >= min && v.length <= max,
    "请检查输入长度（最多 " + max + " 个字符）",
    400,
  );
  return v.trim();
}
function nick(v) {
  check(
    /^[\p{Script=Han}A-Za-z0-9]+$/u.test(str(v, 24)),
    "昵称只支持中文、字母和数字",
    400,
  );
  return v.trim();
}
const hash = (p, s) => promisify(scrypt)(p, s, 64);
const sockets = new Set();
function push(data, ids, skip) {
  const payload = JSON.stringify(data);
  for (const s of sockets)
    if (s.readyState === 1 && s.uid !== skip && ids.includes(s.uid))
      s.send(payload);
}
const refresh = (ids) => push({ type: "refresh" }, ids);
async function presence(uid) {
  const list = await rooms.find({ members: uid }).toArray();
  refresh(list.flatMap((r) => r.members));
}
const badgeNames = new Map([
  ["picodev", "PicoDev"],
  ["tester", "Tester"],
  ["bot", "Bot"],
]);
function checkedBadges(list) {
  check(
    Array.isArray(list) &&
      list.length <= badgeNames.size &&
      list.every((id) => badgeNames.has(id)) &&
      new Set(list).size === list.length,
    "徽章无效",
    400,
  );
  return list;
}
// Legacy profiles have just one public label. Explicit empty arrays override it.
function owned(u) {
  return (
    u.ownedBadges?.filter((id) => badgeNames.has(id)) ??
    [...badgeNames.keys()].filter(
      (id) =>
        badgeNames.get(id) === u.badge ||
        (["tester", "bot"].includes(id) && id === u.badge),
    )
  );
}
function wearing(u) {
  const inventory = owned(u);
  return (u.wornBadges ?? inventory).filter((id) => inventory.includes(id));
}
function profile(u) {
  const { _id: uid, name, nick, avatar, bio } = u;
  const wornBadges = wearing(u);
  return {
    uid,
    name,
    nick,
    avatar,
    badge: badgeNames.get(wornBadges[0]) ?? "",
    wornBadges,
    bio,
    mood: !u.banned && u.moodUntil > Date.now() ? u.mood : undefined,
    moodUntil: !u.banned && u.moodUntil > Date.now() ? u.moodUntil : undefined,
    status:
      !u.banned && !u.invisible && [...sockets].some((s) => s.uid === uid)
        ? "在线"
        : "离线",
  };
}
async function auth(token) {
  const session = await sessions.findOne({
    _id: digest(token),
    expires: { $gt: new Date() },
  });
  const user =
    session &&
    (await users.findOne({ _id: session.uid, banned: { $ne: true } }));
  check(user, "登录已过期或账号已停用", 401);
  if (!session.seen || Date.now() - session.seen > 3600000)
    await sessions.updateOne(
      { _id: session._id },
      {
        $set: {
          seen: Date.now(),
          expires: new Date(Date.now() + 30 * 86400000),
        },
      },
    );
  return user;
}
if (process.env.TRUST_PROXY === "1") app.set("trust proxy", 1);
app.use((req, res, next) => {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https://tile.openstreetmap.org; media-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'",
    "Cache-Control": "no-store",
  });
  next();
});
app.use(express.static("public"));
app.get("/status", (req, res) =>
  res.sendFile("status.html", { root: "public" }),
);
let snapshot,
  expires = 0;
async function probe(check) {
  const start = performance.now();
  try {
    await check();
    return { ok: true, ms: Math.round(performance.now() - start) };
  } catch {
    return { ok: false };
  }
}
async function checkServices() {
  const [database, storage] = await Promise.all([
    probe(() => db.command({ ping: 1 }, { timeoutMS: 3000 })),
    probe(() =>
      store.send(new HeadBucketCommand({ Bucket }), {
        abortSignal: AbortSignal.timeout(3000),
      }),
    ),
  ]);
  return {
    ok: database.ok && storage.ok,
    checkedAt: Date.now(),
    database,
    storage,
  };
}
app.get("/api/status", async (req, res) => {
  if (Date.now() >= expires) {
    expires = Date.now() + 10000;
    snapshot = checkServices();
  }
  const result = await snapshot;
  res.status(result.ok ? 200 : 503).json({ ...result, server: metrics() });
});
app.get("/health", async (req, res) => {
  await db.command({ ping: 1 });
  await store.send(new HeadBucketCommand({ Bucket }));
  res.send("ok");
});
app.get("/avatar/:key", async (req, res) => {
  const Key = str(req.params.key, 60);
  check(/^[a-f0-9]{48}$/.test(Key));
  const data = await store.send(new GetObjectCommand({ Bucket, Key }));
  res
    .type(data.ContentType)
    .set("Cache-Control", "public,max-age=86400,immutable");
  data.Body.pipe(res);
});
app.use(
  "/api/upload",
  rateLimit({ windowMs: 60000, limit: 30, message: { error: "上传过于频繁" } }),
);
app.use(
  "/api/password",
  rateLimit({ windowMs: 60000, limit: 8, message: { error: "请稍后再试" } }),
);
app.use("/api", express.json({ limit: "12mb" }));
app.get("/api/registration", async (req, res) => {
  res
    .set("Cache-Control", "no-store")
    .json({
      testing: !!(await policy()).testing,
      bootstrap: await bootstrap(),
    });
});
app.post(
  ["/api/register", "/api/login"],
  rateLimit({ windowMs: 60000, limit: 40, message: { error: "请稍后再试" } }),
  async (req, res) => {
    let b = req.body,
      name = str(b.name, 24).toLowerCase(),
      p = b.password;
    check(
      /^[a-z0-9]+$/.test(name) &&
        typeof p === "string" &&
        p.length >= 8 &&
        p.length <= 128,
      "用户名仅限字母数字，密码需 8–128 位",
      400,
    );
    let u;
    if (req.path.endsWith("register")) {
      const email = str(b.email, 160).toLowerCase(),
        salt = id(),
        admin = b.code === ADMIN_CODE;
      check(!b.code || admin, "管理员注册码有误");
      check(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), "邮箱格式有误", 400);
      const seq = await db
        .collection("counter")
        .findOneAndUpdate(
          { _id: "uid" },
          { $inc: { n: 1 } },
          { upsert: true, returnDocument: "after" },
        );
      u = {
        _id: 100000 + seq.n,
        name,
        email,
        nick: nick(b.nick),
        admin,
        salt,
        password: await hash(p, salt),
        ownedBadges: [],
        wornBadges: [],
        bio: "",
        avatar: "",
        notes: {},
        invisible: false,
      };
      await ordered(async () => {
        if (admin) {
          check(await bootstrap(), "管理员请由站长授权");
          u.siteOwner = true;
        } else if ((await policy()).testing) {
          // Keep unapproved identities out of every existing active-user lookup.
          u.reviewAt = Date.now();
          u.banned = true;
        }
        await users.insertOne(u);
      });
      check(!u.reviewAt, "注册申请已提交，审核通过后请登录", 403);
    } else {
      u = await users.findOne({ name });
      const key = await hash(p, u?.salt || id());
      check(
        u && timingSafeEqual(key, u.password.buffer),
        "账号或密码错误，或账号已停用",
      );
      check(!u.reviewAt, "注册申请正在审核中，请稍后登录");
      check(!u.banned, "账号已停用");
    }
    const token = id();
    const current = await users.findOne({
      _id: u._id,
      banned: { $ne: true },
      salt: u.salt,
    });
    check(current, "请重新登录");
    await sessions.insertOne({
      _id: digest(token),
      uid: u._id,
      device: (req.get("User-Agent") || "PicoChat").slice(0, 200),
      seen: Date.now(),
      expires: new Date(Date.now() + 30 * 86400000),
    });
    res.json({ token });
  },
);
const pair = (a, b) => [a, b].sort((x, y) => x - y).join("-");
// Swift and JS encoders can emit keys in different orders.
const sign = (data) =>
  createHmac("sha256", SECRET)
    .update(
      JSON.stringify(data, (_, v) =>
        v && typeof v === "object" && !Array.isArray(v)
          ? Object.fromEntries(
              Object.entries(v).sort(([a], [b]) =>
                a < b ? -1 : a > b ? 1 : 0,
              ),
            )
          : v,
      ),
    )
    .digest("hex");
async function action(op, b, u, token) {
  const uid = u._id,
    t = b.uid,
    rid = b.room;
  const target = async () => {
    check(Number.isSafeInteger(t) && uid !== t);
    const v = await users.findOne({ _id: t });
    check(v && !v.reviewAt, "找不到用户");
    return v;
  };
  const room = async () => {
    check(typeof rid === "string");
    const r = await rooms.findOne({ _id: rid, members: uid });
    check(r, "已不在此会话中");
    return r;
  };
  switch (op) {
    case "mood": {
      const mood = str(b.text, 48, 0).trim();
      check([30, 60, 240, 1440].includes(b.minutes));
      await users.updateOne(
        { _id: uid },
        {
          $set: { mood, moodUntil: mood ? Date.now() + 60000 * b.minutes : 0 },
        },
      );
      await presence(uid);
      refresh([uid]);
      return;
    }
    case "space": {
      const r = await room();
      check(!r.owner && r.members.length === 2);
      const text = str(b.text, 180, 0).trim();
      const key = "memories." + uid;
      await rooms.updateOne(
        { _id: rid },
        text ? { $set: { [key]: text } } : { $unset: { [key]: 1 } },
      );
      refresh(r.members);
      return;
    }
    case "logout":
      await sessions.deleteOne({ _id: digest(token) });
      for (const s of sockets) if (s.token === token) s.close(4001);
      return;
    case "state": {
      const list = await rooms.find({ members: uid }).toArray(),
        pending = await requests.find({ to: uid }).toArray();
      const ids = [
        uid,
        ...list.flatMap((r) => r.members),
        ...pending.map((r) => r.from),
      ];
      const members = await users.find({ _id: { $in: ids } }).toArray();
      const people = members.map(profile);
      const byId = new Map(members.map((x) => [x._id, x]));
      const chats = await Promise.all(
        list.map(async (r) => {
          const summary = await extra.summary(u, r);
          if (!r.owner)
            summary.shared = r.members.every((id) => {
              const p = byId.get(id);
              return (
                p &&
                p.typewriter !== false &&
                p.prefs?.[r._id]?.typing !== false
              );
            });
          return summary;
        }),
      );
      return {
        me: {
          ...profile(u),
          ownedBadges: owned(u),
          email: u.email,
          admin: u.admin,
          invisible: u.invisible,
          notes: u.notes,
          typewriter: u.typewriter,
          stickers: u.stickers || [],
        },
        people,
        requests: pending.map((r) => r.from),
        rooms: chats.sort(
          (a, b) =>
            Number(!!b.pref.pin) - Number(!!a.pref.pin) || b.time - a.time,
        ),
      };
    }
    case "find": {
      let q = str(b.q, 24).toLowerCase();
      const v =
        (await users.findOne({ _id: Number(q), banned: { $ne: true } })) ||
        (await users.findOne({ name: q, banned: { $ne: true } }));
      check(v && v._id !== uid, "未找到其他用户", 404);
      return { ...profile(v), status: "" };
    }
    case "request":
      await target();
      check(!(await rooms.findOne({ _id: pair(uid, t) })), "已经是好友");
      check(!(await requests.findOne({ _id: pair(uid, t) })), "已有待处理申请");
      await requests.insertOne({ _id: pair(uid, t), from: uid, to: t });
      refresh([t]);
      return;
    case "respond": {
      await target();
      const _id = pair(uid, t);
      check(await requests.findOne({ _id, to: uid }));
      if (b.accept === true)
        await rooms.updateOne(
          { _id },
          {
            $setOnInsert: {
              members: [uid, t],
              admins: [],
              muted: [],
              created: Date.now(),
            },
          },
          { upsert: true },
        );
      await requests.deleteOne({ _id });
      refresh([t, uid]);
      return;
    }
    case "wearBadges": {
      const wornBadges = checkedBadges(b.badges);
      const ownedBadges = owned(u);
      check(
        wornBadges.every((id) => ownedBadges.includes(id)),
        "尚未获得该徽章",
      );
      await users.updateOne(
        { _id: uid },
        { $set: { ownedBadges, wornBadges } },
      );
      await presence(uid);
      refresh([uid]);
      return;
    }
    case "profile": {
      const set = {
        nick: nick(b.nick),
        bio: str(b.bio ?? "", 120, 0),
        invisible: b.invisible === true,
      };
      if (b.avatar) {
        const buf = Buffer.from(str(b.avatar, 3000000), "base64");
        const png = buf.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
        check(
          buf.length <= 2097152 &&
            (png || buf.subarray(0, 3).toString("hex") === "ffd8ff"),
          "请使用 2 MB 以内的 PNG 或 JPEG 头像",
        );
        const Key = id();
        await store.send(
          new PutObjectCommand({
            Bucket,
            Key,
            Body: buf,
            ContentType: png ? "image/png" : "image/jpeg",
          }),
        );
        set.avatar = "/avatar/" + Key;
      }
      await users.updateOne({ _id: uid }, { $set: set });
      await presence(uid);
      refresh([uid]);
      return;
    }
    case "group": {
      check(
        Array.isArray(b.members) &&
          b.members.length <= 199 &&
          b.members.every(Number.isSafeInteger),
      );
      const members = [...new Set(b.members)];
      check(
        members.length &&
          (await rooms.countDocuments({
            _id: { $in: members.map((x) => pair(uid, x)) },
          })) === members.length,
        "只能邀请好友",
      );
      members.unshift(uid);
      const _id = id();
      await rooms.insertOne({
        _id,
        title: str(b.title),
        owner: uid,
        members,
        admins: [],
        muted: [],
        created: Date.now(),
      });
      refresh(members);
      return { room: _id };
    }
    case "manage": {
      const r = await extra.fresh(await room()),
        owner = r.owner === uid,
        admin = r.admins.includes(uid);
      let changes;
      if (!r.owner) {
        const x = r.members.find((x) => x !== uid);
        if (b.cmd === "note") {
          await users.updateOne(
            { _id: uid },
            { $set: { ["notes." + x]: str(b.note, 32, 0) } },
          );
          refresh([uid]);
          return;
        }
        check(b.cmd === "delete");
      } else if (b.cmd === "delete") check(owner);
      else if (b.cmd === "leave") {
        check(!owner, "群主请先解散群聊");
        changes = { $pull: { members: uid, admins: uid, muted: uid } };
      } else if (b.cmd === "invite") {
        const ids = b.members ?? [t];
        check(
          (owner || admin) &&
            Array.isArray(ids) &&
            ids.length > 0 &&
            ids.length + r.members.length <= 200 &&
            ids.every((x) => Number.isSafeInteger(x) && !r.members.includes(x)),
          "请检查群权限和人数",
        );
        check(
          (await rooms.countDocuments({
            _id: { $in: ids.map((x) => pair(uid, x)) },
          })) === ids.length,
          "只能邀请未入群的好友",
        );
        check(
          (await users.countDocuments({
            _id: { $in: ids },
            banned: { $ne: true },
          })) === ids.length,
          "成员不可用",
        );
        changes = {
          $addToSet: { members: { $each: ids } },
          $pull: { waiting: { $in: ids } },
        };
        r.members.push(...ids);
      } else {
        check(
          t !== uid &&
            r.members.includes(t) &&
            t !== r.owner &&
            (owner || (admin && !r.admins.includes(t))),
        );
        if (b.cmd === "admin") {
          check(owner);
          changes = {
            [r.admins.includes(t) ? "$pull" : "$addToSet"]: { admins: t },
            ...(!r.admins.includes(t) ? { $pull: { muted: t } } : {}),
          };
        } else if (b.cmd === "mute")
          changes = {
            [r.muted.includes(t) ? "$pull" : "$addToSet"]: { muted: t },
          };
        else {
          check(b.cmd === "kick");
          changes = { $pull: { members: t, muted: t, admins: t } };
        }
      }
      if (changes && r.owner) {
        const log = extra.audit(uid, b.cmd, t);
        if (b.cmd === "invite" && b.members)
          log.$each = b.members.map(
            (id) => extra.audit(uid, b.cmd, id).$each[0],
          );
        changes.$push = { log };
        if (["mute", "kick", "leave", "admin"].includes(b.cmd)) {
          const member = b.cmd === "leave" ? uid : t;
          changes.$unset = { ["until." + member]: 1 };
          if (["kick", "leave"].includes(b.cmd)) {
            changes.$unset["aliases." + member] = 1;
            changes.$unset["wallpapers." + member] = 1;
          }
        }
      }
      if (changes) await rooms.updateOne({ _id: rid }, changes);
      else {
        await rooms.deleteOne({ _id: rid });
        changed(rid);
      }
      refresh(r.members.concat(Number.isSafeInteger(t) ? [t] : []));
      return;
    }
    case "history": {
      await room();
      return history(messages, rid, uid, b, extra.redact);
    }
    case "export": {
      const ids = (await rooms.find({ members: uid }).toArray()).map(
        (r) => r._id,
      );
      const rows = await messages
        .find(
          { room: { $in: ids }, hidden: { $ne: uid }, burn: { $ne: true } },
          { projection: { hidden: 0 } },
        )
        .toArray();
      const data = { uid, rows: rows.map(({ stars, ...m }) => m) };
      return { data, signature: sign(data) };
    }
    case "clear":
      await room();
      changed(rid);
      await messages.updateMany({ room: rid }, { $addToSet: { hidden: uid } });
      refresh([uid]);
      return;
    case "import": {
      check(
        b.data?.uid === uid && b.signature === sign(b.data),
        "备份不属于当前账号或签名无效",
      );
      const ids = (await rooms.find({ members: uid }).toArray()).map(
        (r) => r._id,
      );
      let count = 0;
      for (const m of b.data.rows)
        if (ids.includes(m.room)) {
          changed(m.room);
          const result = await messages.updateOne(
            { _id: m._id },
            { $setOnInsert: m, $pull: { hidden: uid } },
            { upsert: true },
          );
          count += result.modifiedCount + result.upsertedCount;
        }
      refresh([uid]);
      return { count };
    }
    case "admin": {
      check(u.admin);
      const owner = !!u.siteOwner;
      if (b.cmd) {
        const cmd = b.cmd;
        const log = { actor: uid, cmd, time: Date.now() };
        const changes = {};
        if (cmd === "testing") {
          check(owner && typeof b.enabled === "boolean");
          changes.testing = log.enabled = b.enabled;
        } else {
          check(Number.isSafeInteger(t));
          const v = await users.findOne({ _id: t });
          check(v, "用户不存在");
          log.target = t;
          if (cmd === "approve" || cmd === "reject") {
            check(v.reviewAt && !v.admin, "申请已处理");
            const pending = { _id: t, reviewAt: v.reviewAt };
            if (cmd === "reject") await users.deleteOne(pending);
            else
              await users.updateOne(pending, {
                $unset: { reviewAt: 1, banned: 1 },
              });
          } else {
            check(!v.reviewAt);
            if (cmd === "promote" || cmd === "demote") {
              check(owner && uid !== t && !v.siteOwner && !v.banned);
              await users.updateOne(
                { _id: t },
                { $set: { admin: cmd === "promote" } },
              );
            } else if (cmd === "ban") {
              check(!v.admin && !v.siteOwner);
              log.enabled = !v.banned;
              await users.updateOne(
                { _id: t },
                { $set: { banned: !v.banned } },
              );
              if (!v.banned) {
                await sessions.deleteMany({ uid: t });
                for (const s of sockets) if (s.uid === t) s.close(4001);
              }
            } else {
              check(
                cmd === "badges" && (owner || !v.admin),
                "无权修改该用户的徽章",
              );
              const ownedBadges = checkedBadges(b.badges);
              const wornBadges = wearing(v).filter((id) =>
                ownedBadges.includes(id),
              );
              await users.updateOne(
                { _id: t },
                { $set: { ownedBadges, wornBadges } },
              );
            }
            await presence(t);
            refresh([t]);
          }
        }
        await governance.updateOne(
          { _id: "site" },
          {
            ...(cmd === "testing" ? { $set: changes } : {}),
            $push: { events: { $each: [log], $slice: -200 } },
          },
          { upsert: true },
        );
      }
      const config = await policy();
      const accounts = await users.find().toArray();
      return {
        owner,
        testing: !!config.testing,
        events: (config.events || []).reverse(),
        pending: accounts
          .filter((v) => v.reviewAt)
          .map((v) => ({
            uid: v._id,
            nick: v.nick,
            name: v.name,
            time: v.reviewAt,
          })),
        people: accounts
          .filter((v) => !v.reviewAt)
          .map((v) => ({
            ...profile(v),
            ownedBadges: owned(v),
            admin: v.admin,
            siteOwner: !!v.siteOwner,
            banned: !!v.banned,
          })),
        groups: await rooms.countDocuments({ owner: { $exists: true } }),
        messages: await messages.countDocuments(),
      };
    }
    default:
      return extra.execute(op, b, u, token, room);
  }
}
// Serialize authorization and mutations on the single app instance.
let queue = Promise.resolve();
function ordered(fn) {
  const job = queue.then(fn);
  queue = job.catch(() => {});
  return job;
}
const extra = await features({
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
  verify: async (u, p) =>
    timingSafeEqual(await hash(p, u.salt), u.password.buffer),
});
const weatherCache = new Map();
app.post(
  "/api/weather",
  rateLimit({
    windowMs: 60000,
    limit: 60,
    message: { error: "稍后再查询天气" },
  }),
  async (req, res) => {
    await auth(req.get("Authorization")?.replace(/^Bearer /, "") || "");
    const { lat, lon } = req.body;
    check(
      Number.isFinite(lat) &&
        Number.isFinite(lon) &&
        Math.abs(lat) <= 90 &&
        Math.abs(lon) <= 180,
      "坐标无效",
      400,
    );
    const query = new URLSearchParams({
      latitude: lat.toFixed(2),
      longitude: lon.toFixed(2),
      current:
        "temperature_2m,weather_code,relative_humidity_2m,wind_speed_10m",
    }).toString();
    const cached = weatherCache.get(query);
    if (cached?.expires > Date.now()) return res.json(cached.card);
    try {
      const result = await fetch(
        "https://api.open-meteo.com/v1/forecast?" + query,
        { signal: AbortSignal.timeout(8000), redirect: "error" },
      );
      const {
        temperature_2m: t,
        weather_code: c,
        relative_humidity_2m: h,
        wind_speed_10m: w,
      } = (await result.json()).current;
      if (!result.ok || ![t, c, h, w].every(Number.isFinite)) throw Error();
      const label =
        c === 0
          ? "☀️ 晴"
          : c === 1
            ? "🌤️ 大部晴朗"
            : c === 2
              ? "⛅ 多云"
              : c === 3
                ? "☁️ 阴"
                : c <= 48
                  ? "🌫️ 雾"
                  : c >= 95
                    ? "⛈️ 雷暴"
                    : (c >= 71 && c <= 77) || c === 85 || c === 86
                      ? "🌨️ 雪"
                      : c < 60
                        ? "🌦️ 毛毛雨"
                        : "🌧️ 雨";
      const card = {
        value: label + " · " + t + "°C · 湿度 " + h + "% · 风速 " + w + " km/h",
      };
      if (weatherCache.size >= 512)
        weatherCache.delete(weatherCache.keys().next().value);
      weatherCache.set(query, { expires: Date.now() + 600000, card });
      res.json(card);
    } catch {
      check(false, "暂时无法获取天气，请重试", 503);
    }
  },
);
// Keep external I/O outside the ordered chat queue. Only resolve links from visible messages.
app.post(
  "/api/preview",
  rateLimit({
    windowMs: 60000,
    limit: 100,
    message: { error: "预览请求过多" },
  }),
  async (req, res) => {
    const token = req.get("Authorization")?.replace(/^Bearer /, "") || "";
    const { _id: uid } = await auth(token);
    const room = str(req.body?.room, 60),
      mid = str(req.body?.mid, 60),
      index = req.body?.index ?? 0;
    check(Number.isInteger(index) && index >= 0 && index < 3);
    check(
      await rooms.findOne(
        { _id: room, members: uid },
        { projection: { _id: 1 } },
      ),
    );
    const m = await messages.findOne({
      _id: mid,
      room,
      hidden: { $ne: uid },
      burn: { $ne: true },
      recalled: { $ne: true },
    });
    const link = m && linksFor(m)[index];
    check(link, "链接不可用", 404);
    res.json(await preview(link.url));
  },
);
// Keep at most two full audio/file buffers in progress on small servers.
const downloads = [Promise.resolve(), Promise.resolve()];
let slot = 0;
function download(job, res) {
  const i = slot++ % downloads.length;
  const done = downloads[i].then(async () => {
    if (!res.destroyed) res.json(await job());
  });
  downloads[i] = done.catch(() => {});
  return done;
}
app.post("/api/:op", async (req, res) => {
  const token = req.get("Authorization")?.replace(/^Bearer /, "") || "";
  const result = await ordered(async () =>
    action(req.params.op, req.body, await auth(token), token),
  );
  // Authorization runs in order. Object storage reads can finish independently.
  if (typeof result === "function") return download(result, res);
  res.json(result ?? { ok: true });
});
app.use((e, req, res, next) => {
  if (!e.status && e.code !== 11000) console.error(e.message);
  res.status(e.code === 11000 ? 409 : e.status || 500).json({
    error:
      e.code === 11000
        ? "用户名或邮箱已注册"
        : e.status === 413
          ? "文件太大"
          : e.status
            ? e.message
            : "服务暂时不可用",
  });
});
const wss = new WebSocketServer({
  server: app.listen(8787, "0.0.0.0"),
  path: "/live",
  maxPayload: 24000,
});
wss.on("connection", (s) => {
  s.alive = true;
  const deadline = setTimeout(() => {
    if (!s.uid) s.terminate();
  }, 10000);
  s.once("close", () => clearTimeout(deadline));
  s.on("pong", () => (s.alive = true));
  s.on("error", () => s.terminate());
  let pending = 0;
  s.on("message", (raw) => {
    if (++pending > 100) return s.terminate();
    ordered(async () => {
      if (s.readyState !== 1) return;
      const b = JSON.parse(raw);
      if (!s.uid) {
        if (typeof b.token !== "string") return s.close(4001);
        const u = await auth(b.token);
        if (s.readyState !== 1) return;
        s.uid = u._id;
        s.token = b.token;
        sockets.add(s);
        await presence(s.uid);
        refresh([s.uid]);
        return;
      }
      if (
        typeof b.room !== "string" ||
        typeof b.text !== "string" ||
        b.text.length > 4000
      )
        return;
      const r = await rooms.findOne({ _id: b.room, members: s.uid });
      if (
        !r ||
        !extra.canSpeak(await extra.fresh(r), s.uid) ||
        (b.text && !(await extra.typingAllowed(r)))
      )
        return;
      if (b.touch) {
        if (
          !r.owner &&
          Number.isFinite(b.touch.x) &&
          Number.isFinite(b.touch.y) &&
          [b.touch.x, b.touch.y].every((n) => n >= 0 && n <= 1)
        )
          push(
            {
              type: "touch",
              room: r._id,
              uid: s.uid,
              touch:
                b.touch.active === true ? { x: b.touch.x, y: b.touch.y } : null,
            },
            r.members,
            s.uid,
          );
        return;
      }
      push(
        {
          type: "typing",
          cursor:
            !r.owner && Number.isInteger(b.cursor)
              ? Math.max(0, Math.min(b.text.length, b.cursor))
              : undefined,
          selectionEnd:
            !r.owner && Number.isInteger(b.end) && b.text
              ? Math.min(b.text.length, Math.max(0, b.end))
              : undefined,
          activity:
            !r.owner &&
            ["voice", "photo", "emoji", "upload", "file", "edit"].includes(
              b.activity,
            )
              ? b.activity
              : undefined,
          room: r._id,
          uid: s.uid,
          text: r.owner ? (b.text ? "…" : "") : b.text,
        },
        r.members,
        s.uid,
      );
    })
      .catch(() => s.close(4001))
      .finally(() => pending--);
  });
  s.on("close", () => {
    sockets.delete(s);
    if (s.uid) presence(s.uid).catch(console.error);
  });
});
setInterval(async () => {
  for (const s of wss.clients) {
    if (!s.alive) {
      s.terminate();
      continue;
    }
    s.alive = false;
    s.ping();
    if (!s.uid) continue;
    try {
      await auth(s.token);
    } catch {
      s.close(4001);
    }
  }
}, 30000);
