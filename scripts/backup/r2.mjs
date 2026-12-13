import { createReadStream, createWriteStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { AwsClient } from "aws4fetch";

const XML_ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'" };
const unescapeXml = (text) => text.replace(/&(?:amp|lt|gt|quot|apos);/g, (entity) => XML_ENTITIES[entity]);

async function fileSha256(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

export function createBackupStore(config, { fetch: fetcher = fetch, timeoutMs = 15 * 60_000 } = {}) {
  const aws = new AwsClient({ accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey, service: "s3", region: config.region, retries: 2 });
  const bucketUrl = `${config.endpoint}/${encodeURIComponent(config.bucket)}`;
  const objectUrl = (key) => {
    if (!/^[a-z0-9][a-z0-9_.-]*(?:\/[a-z0-9][a-z0-9_.-]*)*$/i.test(key) || key.split("/").includes("..")) throw new Error("Chave inválida");
    return `${bucketUrl}/${key.split("/").map(encodeURIComponent).join("/")}`;
  };
  async function send(url, init) {
    const signed = await aws.sign(url, init);
    return fetcher(signed, { signal: AbortSignal.timeout(timeoutMs) });
  }
  async function fail(response, action) {
    const text = await response.text().catch(() => "");
    const code = /<Code>([^<]{1,64})<\/Code>/.exec(text)?.[1];
    return new Error(`${action}: HTTP ${response.status}${code ? ` ${code}` : ""}`);
  }
  return {
    async putFile(key, path, contentType = "application/octet-stream") {
      const { size } = await stat(path);
      const response = await send(objectUrl(key), {
        method: "PUT",
        headers: { "content-type": contentType, "content-length": String(size), "x-amz-content-sha256": await fileSha256(path), "cache-control": "private, no-store" },
        body: Readable.toWeb(createReadStream(path)),
        duplex: "half",
      });
      if (!response.ok) throw await fail(response, "PUT");
      await response.body?.cancel();
      return size;
    },
    async getFile(key, path) {
      const response = await send(objectUrl(key), { method: "GET" });
      if (!response.ok || !response.body) throw await fail(response, "GET");
      await pipeline(Readable.fromWeb(response.body), createWriteStream(path, { mode: 0o600 }));
    },
    async list(prefix) {
      const objects = [];
      let token;
      do {
        const url = new URL(bucketUrl);
        url.searchParams.set("list-type", "2");
        url.searchParams.set("prefix", prefix);
        if (token) url.searchParams.set("continuation-token", token);
        const response = await send(url.href, { method: "GET" });
        if (!response.ok) throw await fail(response, "LIST");
        const xml = await response.text();
        for (const [, body] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const key = /<Key>([\s\S]*?)<\/Key>/.exec(body)?.[1];
          if (!key) continue;
          objects.push({ key: unescapeXml(key), size: Number(/<Size>(\d+)<\/Size>/.exec(body)?.[1] || 0) });
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? unescapeXml(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] || "") : undefined;
      } while (token);
      return objects;
    },
    async delete(key) {
      const response = await send(objectUrl(key), { method: "DELETE" });
      if (!response.ok && response.status !== 404) throw await fail(response, "DELETE");
      await response.body?.cancel();
    },
  };
}
