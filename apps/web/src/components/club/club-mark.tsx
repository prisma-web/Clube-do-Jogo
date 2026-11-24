import { initials } from "@/lib/utils";

/** Monograma do clube: as iniciais sobre o acento do tema (até haver avatar próprio de clube). */
export function ClubMark({ club, className = "size-9 text-footnote" }: { club: { name: string }; className?: string }) {
  return (
    <span
      aria-hidden
      className={`theme-logo inline-grid shrink-0 place-items-center rounded-[30%] bg-[linear-gradient(135deg,var(--accent),var(--accent-2))] font-bold text-accent-fg ${className}`}
    >
      {initials(club.name)}
    </span>
  );
}
