import { setClockOffset } from "./clock";
import worker, { ClubDO, GotyDO, RateLimitDO, UserDO } from "../src/index";
import type { Env } from "../src/env";

export { ClubDO, GotyDO, RateLimitDO, UserDO };

const clocked = {
  scheduled: worker.scheduled,
  fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (url.pathname !== "/__clock") return worker.fetch(request, env, ctx);
    setClockOffset(Number(url.searchParams.get("offset")));
    return new Response(null, { status: 204 });
  },
};

export default clocked;
