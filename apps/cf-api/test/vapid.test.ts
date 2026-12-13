import assert from "node:assert/strict";
import { createECDH, randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { decodeProtectedHeader, importJWK, jwtVerify } from "jose";
import { encryptAes128gcm, MAX_PLAINTEXT_BYTES, vapidAuthorization } from "../src/push/vapid-webcrypto";
import { vapidKeys } from "../src/push/web-push";
import { decryptWithNode, receiver } from "./web-push-receiver";

const rfc8291 = {
  plaintext: "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24",
  asPrivate: "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw",
  asPublic: "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8",
  uaPrivate: "q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94",
  uaPublic: "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4",
  authSecret: "BTBZMqHH6r4Tts7J_aSIgg",
  salt: "DGv6ra1nlYgDCS1FRnbzlw",
  body:
    "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
};

const bytes = (value: string) => new Uint8Array(Buffer.from(value, "base64url"));

async function rfcSenderKeys(): Promise<CryptoKeyPair> {
  const point = bytes(rfc8291.asPublic);
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: Buffer.from(point.slice(1, 33)).toString("base64url"),
    y: Buffer.from(point.slice(33)).toString("base64url"),
  };
  const algorithm = { name: "ECDH", namedCurve: "P-256" };
  return {
    privateKey: await crypto.subtle.importKey("jwk", { ...jwk, d: rfc8291.asPrivate }, algorithm, false, ["deriveBits"]),
    publicKey: await crypto.subtle.importKey("raw", point, algorithm, true, []),
  };
}

describe("RFC 8291 aes128gcm", () => {
  it("reproduces the RFC 8291 section 5 message byte for byte", async () => {
    const body = await encryptAes128gcm(
      bytes(rfc8291.plaintext),
      { p256dh: rfc8291.uaPublic, auth: rfc8291.authSecret },
      { salt: bytes(rfc8291.salt), senderKeys: await rfcSenderKeys() },
    );
    assert.equal(Buffer.from(body).toString("base64url"), rfc8291.body);
  });

  it("decrypts the RFC 8291 message with an independent node:crypto receiver", () => {
    const plaintext = decryptWithNode(
      bytes(rfc8291.body),
      { privateKey: Buffer.from(rfc8291.uaPrivate, "base64url"), publicKey: Buffer.from(rfc8291.uaPublic, "base64url") },
      Buffer.from(rfc8291.authSecret, "base64url"),
    );
    assert.equal(plaintext.toString("base64url"), rfc8291.plaintext);
  });

  it("round-trips a UTF-8 JSON payload through a fresh subscription with a random salt and sender key", async () => {
    const target = receiver();
    const message = JSON.stringify({ title: "Reunião amanhã · Clube", body: "Às 20h 🎮", url: "/c/clube/reunioes", tag: "meeting:1" });
    const first = await encryptAes128gcm(new TextEncoder().encode(message), target.subscription);
    const second = await encryptAes128gcm(new TextEncoder().encode(message), target.subscription);
    assert.notDeepEqual(first.subarray(0, 16), second.subarray(0, 16));
    assert.notDeepEqual(first.subarray(21, 86), second.subarray(21, 86));
    for (const body of [first, second]) assert.equal(decryptWithNode(body, target.keys, target.auth).toString("utf8"), message);
  });

  it("fails authentication when one ciphertext byte or the auth secret changes", async () => {
    const target = receiver();
    const body = await encryptAes128gcm(new TextEncoder().encode("{}"), target.subscription);
    const tampered = Uint8Array.from(body);
    tampered[90] ^= 1;
    assert.throws(() => decryptWithNode(tampered, target.keys, target.auth), /authenticate/);
    assert.throws(() => decryptWithNode(body, target.keys, randomBytes(16)), /authenticate/);
  });

  it("refuses malformed subscription keys and payloads that do not fit one record", async () => {
    const target = receiver();
    const plaintext = new Uint8Array(1);
    await assert.rejects(encryptAes128gcm(plaintext, { ...target.subscription, p256dh: target.subscription.p256dh.slice(4) }), /p256dh/);
    await assert.rejects(encryptAes128gcm(plaintext, { ...target.subscription, auth: "AAAA" }), /auth/);
    await assert.rejects(encryptAes128gcm(new Uint8Array(MAX_PLAINTEXT_BYTES + 1), target.subscription), /record/);
    assert.equal((await encryptAes128gcm(new Uint8Array(MAX_PLAINTEXT_BYTES), target.subscription)).length, 4096);
  });
});

describe("VAPID", () => {
  it("signs an ES256 JWT for the endpoint origin that verifies against the VAPID public key", async () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const keys = {
      publicKey: ecdh.getPublicKey().toString("base64url"),
      privateKey: ecdh.getPrivateKey().toString("base64url"),
      subject: "mailto:push@clubedojogo.test",
    };
    const now = Date.parse("2026-12-13T12:00:00Z");
    const header = await vapidAuthorization("https://fcm.googleapis.com/fcm/send/abc:def", keys, now);
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(header);
    assert.ok(match);
    const [, token, k] = match;
    assert.equal(k, keys.publicKey);
    assert.deepEqual(decodeProtectedHeader(token), { typ: "JWT", alg: "ES256" });
    const point = ecdh.getPublicKey();
    const publicKey = await importJWK(
      { kty: "EC", crv: "P-256", x: point.subarray(1, 33).toString("base64url"), y: point.subarray(33).toString("base64url") },
      "ES256",
    );
    const { payload } = await jwtVerify(token, publicKey, { audience: "https://fcm.googleapis.com", currentDate: new Date(now) });
    assert.equal(payload.sub, keys.subject);
    assert.equal(payload.exp, now / 1000 + 12 * 60 * 60);

    const stranger = createECDH("prime256v1");
    stranger.generateKeys();
    const strangerPoint = stranger.getPublicKey();
    const strangerKey = await importJWK(
      { kty: "EC", crv: "P-256", x: strangerPoint.subarray(1, 33).toString("base64url"), y: strangerPoint.subarray(33).toString("base64url") },
      "ES256",
    );
    await assert.rejects(jwtVerify(token, strangerKey, { currentDate: new Date(now) }), /signature/);
  });

  it("refuses a subject that is not a mailto: address or an https: URL", async () => {
    const ecdh = createECDH("prime256v1");
    ecdh.generateKeys();
    const env = { VAPID_PUBLIC_KEY: ecdh.getPublicKey().toString("base64url"), VAPID_PRIVATE_KEY: ecdh.getPrivateKey().toString("base64url") };
    const keys = { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    for (const subject of ["push@clubedojogo.test", "mailto:", "mailto:no-at-sign", "http://clubedojogo.test", "https://", "javascript:alert(1)"]) {
      await assert.rejects(vapidAuthorization(endpoint, { ...keys, subject }, 0), /VAPID_SUBJECT/, subject);
      assert.equal(vapidKeys({ ...env, VAPID_SUBJECT: subject }), null, subject);
    }
    for (const subject of ["mailto:push@clubedojogo.test", "https://clubedojogo.test/contato"]) {
      assert.match(await vapidAuthorization(endpoint, { ...keys, subject }, 0), /^vapid t=/);
      assert.deepEqual(vapidKeys({ ...env, VAPID_SUBJECT: subject }), { ...keys, subject });
    }
  });
});
