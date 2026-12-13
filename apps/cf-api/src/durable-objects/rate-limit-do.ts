import { DurableObject } from "cloudflare:workers";
import { BUCKETS, take, type Bucket, type Verdict } from "./sliding-window";

export class RateLimitDO extends DurableObject {
  hit(bucket: Bucket): Verdict {
    const { hits, ...verdict } = take(this.ctx.storage.kv.get<number[]>("hits") ?? [], BUCKETS[bucket], Date.now());
    this.ctx.storage.kv.put("hits", hits);
    return verdict;
  }
}
