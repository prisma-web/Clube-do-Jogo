import type { Env } from "../env";
import type { Fetcher } from "../push/message";

export type PostgrestMethod = "GET" | "POST" | "PATCH" | "DELETE";

export type PostgrestResult = { ok: boolean; status: number; body: unknown };

export type PostgrestRow = Record<string, unknown>;

const SAFE_PATH = /^(rpc\/)?[a-z_][a-z0-9_]*$/;
const MAX_RESPONSE_BYTES = 512 * 1024;

export class Postgrest {
  private constructor(
    private readonly fetcher: Fetcher,
    private readonly baseUrl: string,
    private readonly token: string,
    private readonly apikey: string | undefined,
  ) {}

  static for(fetcher: Fetcher, env: Env, token: string): Postgrest | null {
    if (!env.POSTGREST_URL) return null;
    return new Postgrest(fetcher, env.POSTGREST_URL.replace(/\/+$/, ""), token, env.POSTGREST_APIKEY);
  }

  async call(method: PostgrestMethod, path: string, options: { query?: URLSearchParams; body?: unknown } = {}): Promise<PostgrestResult> {
    if (!SAFE_PATH.test(path)) throw new Error(`unsafe PostgREST path ${path}`);
    const headers: Record<string, string> = { authorization: `Bearer ${this.token}`, accept: "application/json" };
    if (this.apikey) headers.apikey = this.apikey;
    if (options.body !== undefined) headers["content-type"] = "application/json";
    if (method !== "GET") headers.prefer = "return=representation";
    const query = options.query?.toString();
    const response = await this.fetcher(`${this.baseUrl}/${path}${query ? `?${query}` : ""}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    const text = await response.text();
    if (text.length > MAX_RESPONSE_BYTES) return { ok: false, status: 502, body: { error: "upstream_too_large" } };
    let body: unknown = null;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        return { ok: false, status: 502, body: { error: "upstream_invalid" } };
      }
    }
    return { ok: response.ok, status: response.status, body };
  }

  rpc(name: string, args: Record<string, unknown>): Promise<PostgrestResult> {
    return this.call("POST", `rpc/${name}`, { body: args });
  }

  async rows(table: string, filters: Record<string, string>, extra: Record<string, string> = {}): Promise<PostgrestRow[]> {
    const query = new URLSearchParams({ select: "*", ...extra });
    for (const [column, value] of Object.entries(filters)) query.append(column, value);
    const result = await this.call("GET", table, { query });
    return result.ok ? rowsOf(result.body) : [];
  }
}

export function rowsOf(body: unknown): PostgrestRow[] {
  const list = Array.isArray(body) ? body : body && typeof body === "object" ? [body] : [];
  return list.filter((row): row is PostgrestRow => Boolean(row) && typeof row === "object" && !Array.isArray(row));
}

export function eq(value: string | number): string {
  return `eq.${value}`;
}
