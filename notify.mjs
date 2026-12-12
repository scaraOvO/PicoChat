import { connect } from "node:http2";
import { sign } from "node:crypto";
import { readFileSync } from "node:fs";
const {
  APNS_KEY_ID: kid,
  APNS_TEAM_ID: iss,
  APNS_TOPIC: topic,
  APNS_PRODUCTION,
} = process.env;
const key =
  kid &&
  iss &&
  topic &&
  readFileSync(process.env.APNS_KEY_PATH || "/run/secrets/apns.p8");
const encode = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
let jwt,
  issued = 0;
function bearer() {
  const iat = Math.floor(Date.now() / 1000);
  if (!jwt || iat - issued > 3000) {
    const data = encode({ alg: "ES256", kid }) + "." + encode({ iss, iat });
    jwt =
      data +
      "." +
      sign("sha256", Buffer.from(data), {
        key,
        dsaEncoding: "ieee-p1363",
      }).toString("base64url");
    issued = iat;
  }
  return "bearer " + jwt;
}
export const ready = !!key;
export async function notify(sessions, ids, m) {
  if (!ready || !ids.length) return;
  const devices = await sessions
    .find({
      uid: { $in: ids },
      apns: { $exists: true },
      expires: { $gt: new Date() },
    })
    .toArray();
  if (!devices.length) return;
  const authorization = bearer();
  const client = connect(
    APNS_PRODUCTION === "1"
      ? "https://api.push.apple.com"
      : "https://api.sandbox.push.apple.com",
  );
  client.on("error", (e) => console.error("APNs", e.code));
  client.setTimeout(15000, () => client.destroy());
  for (const d of devices) {
    const req = client.request({
      ":method": "POST",
      ":path": "/3/device/" + d.apns,
      authorization,
      "apns-topic": topic,
      "apns-push-type": "alert",
      "apns-expiration": "0",
    });
    req.on("error", (e) => console.error("APNs stream", e.code));
    req.on("response", (headers) => {
      if (headers[":status"] === 410)
        sessions
          .updateOne({ _id: d._id, apns: d.apns }, { $unset: { apns: 1 } })
          .catch(console.error);
      else if (headers[":status"] !== 200)
        console.error("APNs status", headers[":status"]);
    });
    req.resume();
    req.end(
      JSON.stringify({
        aps: {
          alert: { title: "PicoChat", body: "你有一条新消息" },
          sound: "default",
          "thread-id": m.room,
        },
        room: m.room,
      }),
    );
  }
  client.close();
}
