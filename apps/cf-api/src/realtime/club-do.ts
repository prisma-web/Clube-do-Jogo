import { RealtimeHubDO } from "./hub-do";

export class ClubDO extends RealtimeHubDO {
  protected readonly scope = "club" as const;
}
