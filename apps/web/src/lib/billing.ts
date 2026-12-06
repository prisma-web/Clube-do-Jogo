import { createHmac, timingSafeEqual } from "node:crypto";
export function verifyStripeSignature(
  body: string,
  header: string,
  secret: string,
  now = Date.now(),
) {
  const parts = header.split(",").map((p) => p.split("="));
  const timestamp = parts.find((p) => p[0] === "t")?.[1];
  if (
    !timestamp ||
    !/^\d+$/.test(timestamp) ||
    Math.abs(now / 1000 - Number(timestamp)) > 300
  )
    return false;
  const digest = createHmac("sha256", secret)
    .update(`${timestamp}.${body}`)
    .digest();
  return parts
    .filter((p) => p[0] === "v1")
    .some(([, hex]) => {
      if (!/^[a-f0-9]{64}$/i.test(hex || "")) return false;
      const signature = Buffer.from(hex, "hex");
      return (
        signature.length === digest.length && timingSafeEqual(signature, digest)
      );
    });
}
