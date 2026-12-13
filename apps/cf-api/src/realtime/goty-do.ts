import { RealtimeHubDO } from "./hub-do";

export class GotyDO extends RealtimeHubDO {
  protected readonly scope = "goty" as const;
}
