import type { SessionUser } from "./auth/store";
import type { RateLimitDO } from "./durable-objects/rate-limit-do";
import type { ClubDO } from "./realtime/club-do";
import type { GotyDO } from "./realtime/goty-do";
import type { UserDO } from "./realtime/user-do";

export interface Env {
  OPS_DB: D1Database;
  READ_LIMITER: RateLimit;
  ANON_LIMITER: RateLimit;
  RATE_LIMIT_DO: DurableObjectNamespace<RateLimitDO>;
  USER_DO?: DurableObjectNamespace<UserDO>;
  CLUB_DO?: DurableObjectNamespace<ClubDO>;
  GOTY_DO?: DurableObjectNamespace<GotyDO>;
  JWT_ISSUER: string;
  JWT_AUDIENCE: string;
  WEB_ORIGIN: string;
  MOBILE_SCHEMES: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  JWT_SIGNING_KEY: string;
  JWT_PREVIOUS_PUBLIC_KEY?: string;
  JWT_WEB_SERVICE_PUBLIC_KEY?: string;
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  VAPID_SUBJECT?: string;
  EXPO_PROJECT_ID?: string;
  EXPO_ACCESS_TOKEN?: string;
  PUSH_ENQUEUE_SECRET?: string;
  PUSH_WORKER_SECRET?: string;
  VISITOR_LIMIT_SECRET?: string;
  TRENDING_CRON_URL?: string;
  TRENDING_CRON_SECRET?: string;
  REALTIME_TICKET_SECRET?: string;
  REALTIME_BROADCAST_SECRET?: string;
  POSTGREST_URL?: string;
  POSTGREST_APIKEY?: string;
  CATALOG_ORIGIN?: string;
}

export type AppEnv = { Bindings: Env; Variables: { user: SessionUser } };
