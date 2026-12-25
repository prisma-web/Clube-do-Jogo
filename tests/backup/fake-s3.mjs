import { createServer } from "node:http";

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" };
const escapeXml = (text) => text.replace(/[&<>"']/g, (char) => ENTITIES[char]);

export async function startFakeS3(bucket) {
  const objects = new Map();
  const requests = [];
  const fake = { refuse: null };
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://fake");
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    requests.push({ method: request.method, path: url.pathname, query: url.search, headers: request.headers });
    if (!request.headers.authorization?.startsWith("AWS4-HMAC-SHA256 ")) {
      response.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      return;
    }
    const prefix = `/${bucket}`;
    if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) {
      response.writeHead(404).end("<Error><Code>NoSuchBucket</Code></Error>");
      return;
    }
    const key = decodeURIComponent(url.pathname.slice(prefix.length + 1));
    if (!key && request.method === "GET" && url.searchParams.get("list-type") === "2") {
      const wanted = url.searchParams.get("prefix") || "";
      const keys = [...objects.keys()].filter((name) => name.startsWith(wanted)).sort();
      const start = Number(url.searchParams.get("continuation-token") || 0);
      const page = keys.slice(start, start + 2);
      const next = start + 2 < keys.length ? String(start + 2) : null;
      response.writeHead(200, { "content-type": "application/xml" }).end(
        `<?xml version="1.0"?><ListBucketResult><IsTruncated>${next ? "true" : "false"}</IsTruncated>${next ? `<NextContinuationToken>${next}</NextContinuationToken>` : ""}${page
          .map((name) => `<Contents><Key>${escapeXml(name)}</Key><Size>${objects.get(name).body.length}</Size></Contents>`)
          .join("")}</ListBucketResult>`,
      );
      return;
    }
    if (request.method === "PUT" && fake.refuse?.test(key)) {
      response.writeHead(403).end("<Error><Code>AccessDenied</Code></Error>");
      return;
    }
    if (request.method === "PUT") {
      objects.set(key, { body: Buffer.concat(chunks), headers: request.headers });
      response.writeHead(200).end();
      return;
    }
    const stored = objects.get(key);
    if (request.method === "DELETE") {
      objects.delete(key);
      response.writeHead(204).end();
      return;
    }
    if (!stored) {
      response.writeHead(404).end(request.method === "HEAD" ? undefined : "<Error><Code>NoSuchKey</Code></Error>");
      return;
    }
    response.writeHead(200, { "content-length": stored.body.length, "content-type": stored.headers["content-type"] || "application/octet-stream" });
    response.end(request.method === "HEAD" ? undefined : stored.body);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const endpoint = `http://127.0.0.1:${server.address().port}`;
  return Object.assign(fake, {
    endpoint,
    objects,
    requests,
    config: { endpoint, region: "auto", accessKeyId: "fake-key", secretAccessKey: "fake-secret-value", bucket },
    close: () => new Promise((resolve) => server.close(resolve)),
  });
}
