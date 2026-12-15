import { DurableObject } from "cloudflare:workers";
import { BUCKETS, take, type Bucket, type Verdict } from "./sliding-window";
import { countVisitor, type VisitorAnswer, type VisitorState } from "./visitor-window";

export class RateLimitDO extends DurableObject {
  async hit(bucket: Bucket): Promise<Verdict> {
    const { kv } = this.ctx.storage;
    const now = Date.now();
    const { hits, ...verdict } = take(kv.get<number[]>("hits") ?? [], BUCKETS[bucket], now);
    if (verdict.allowed) {
      const emptyAt = now + BUCKETS[bucket].periodMs;
      kv.put("hits", hits);
      kv.put("emptyAt", emptyAt);
      await this.ctx.storage.setAlarm(emptyAt);
    }
    return verdict;
  }

  countVisitor(client: string): VisitorAnswer {
    const { kv } = this.ctx.storage;
    const { state, ...answer } = countVisitor(kv.get<VisitorState>("visitors"), client, Date.now());
    if (answer.verdict !== "day") kv.put("visitors", state);
    return answer;
  }

  async alarm(): Promise<void> {
    const emptyAt = this.ctx.storage.kv.get<number>("emptyAt") ?? 0;
    if (Date.now() < emptyAt) await this.ctx.storage.setAlarm(emptyAt);
    else await this.ctx.storage.deleteAll();
  }
}
