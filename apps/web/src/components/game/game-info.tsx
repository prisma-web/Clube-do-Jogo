"use client";

import { CheckCircle2 } from "lucide-react";
import type { CatalogCredit, GamePlatformChip } from "@clube-do-jogo/domain";
import { cn } from "@/lib/utils";

export function Fact({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={cn("min-w-0", wide && "col-span-2")}>
      <dt className="text-footnote text-label-2">{label}</dt>
      <dd className="mt-0.5 text-body text-label [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function PlatformChips({ platforms }: { platforms: readonly GamePlatformChip[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5 pt-0.5">
      {platforms.map((platform) => (
        <li
          key={platform.label}
          className={cn(
            "inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-subhead",
            platform.owned ? "tone-positive tone-soft tone-text font-medium" : "bg-fill-3 text-label",
          )}
        >
          {platform.owned && <CheckCircle2 aria-hidden className="-ml-0.5 size-3.5 shrink-0" />}
          {platform.label}
          {platform.owned && <span className="sr-only"> (você tem)</span>}
        </li>
      ))}
    </ul>
  );
}

export function CreditLinks({ credits, className }: { credits: readonly CatalogCredit[]; className?: string }) {
  return (
    <p className={cn("flex flex-wrap gap-x-4 gap-y-1 text-footnote text-label-3", className)}>
      {credits.map((credit) => (
        <span key={credit.field}>
          {credit.field}:{" "}
          <a href={credit.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">
            {credit.label}
          </a>
          {credit.license && (
            <>
              {" "}
              · colaboradores da Wikipédia,{" "}
              <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noreferrer" className="underline underline-offset-2">
                {credit.license}
              </a>
            </>
          )}
        </span>
      ))}
    </p>
  );
}
