import { Gamepad2, Joystick, Monitor, RadioTower } from "lucide-react";
import type { UserPlatform } from "@/lib/types";

function platformFamily(platform: UserPlatform) {
  const value = `${platform.name} ${platform.abbreviation || ""}`.toLocaleLowerCase("pt-BR");
  if (/playstation|\bps[1-5]\b/.test(value)) return "playstation";
  if (/xbox/.test(value)) return "xbox";
  if (/nintendo|switch|wii|game boy|gamecube|3ds/.test(value)) return "nintendo";
  if (/pc|windows|linux|mac/.test(value)) return "pc";
  return "other";
}

/** Um console do perfil: ícone neutro, nome e sigla (sem cores de marca: o tema manda). */
export function PlatformCard({ platform }: { platform: UserPlatform }) {
  const family = platformFamily(platform);
  const FallbackIcon =
    family === "pc" ? Monitor : family === "nintendo" ? Joystick : family === "other" ? RadioTower : Gamepad2;
  return (
    <li className="card flex min-w-0 items-center gap-3 p-3">
      <span className="grid size-11 shrink-0 place-items-center rounded-full bg-fill-3 text-label-2">
        <FallbackIcon aria-hidden className="size-5" />
      </span>
      <span className="min-w-0">
        <strong className="block truncate text-subhead font-semibold text-label">{platform.name}</strong>
        {platform.abbreviation && <span className="block text-footnote text-label-2">{platform.abbreviation}</span>}
      </span>
    </li>
  );
}
