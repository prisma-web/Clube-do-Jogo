import Link from "next/link";
import { BRAND_BUTTONS, BRAND_SHAPE_SMALL } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

export function BrandPad() {
  return (
    <span className="lp-pad" aria-hidden>
      <svg viewBox="-140 -140 280 280" width="28" height="28">
        {BRAND_BUTTONS.map((button) => (
          <circle
            key={button.color}
            cx={button.x * BRAND_SHAPE_SMALL.offset}
            cy={button.y * BRAND_SHAPE_SMALL.offset}
            r={BRAND_SHAPE_SMALL.radius}
            fill={button.color}
          />
        ))}
      </svg>
    </span>
  );
}

export function LandingCta({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={cn("lp-cta", className)}>
      <span className="lp-ring" aria-hidden />
      <span className="lp-ring lp-ring-echo" aria-hidden />
      <BrandPad />
      {children}
    </Link>
  );
}
