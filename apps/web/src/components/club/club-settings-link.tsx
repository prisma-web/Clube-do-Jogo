import { Settings2, type LucideIcon } from "lucide-react";
import Link from "@/components/app-link";

export function ClubSettingsLink({ slug, icon: Icon = Settings2 }: { slug: string; icon?: LucideIcon }) {
  return (
    <Link
      href={`/c/${slug}/configuracoes`}
      aria-label="Ajustes do clube"
      title="Ajustes do clube"
      className="grid size-11 shrink-0 place-items-center rounded-button text-label-2 transition-colors hover:bg-fill-4 hover:text-label"
    >
      <Icon aria-hidden className="size-5" />
    </Link>
  );
}
