import { cloudflareBackend } from "@clube-do-jogo/domain/auth";

export const cfBackend = cloudflareBackend(process.env.NEXT_PUBLIC_CF_API_URL, process.env.NEXT_PUBLIC_NEON_DATA_API_URL);
