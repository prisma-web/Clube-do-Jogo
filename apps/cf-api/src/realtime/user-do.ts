import { RealtimeHubDO } from "./hub-do";

export class UserDO extends RealtimeHubDO {
  protected readonly scope = "user" as const;
}
