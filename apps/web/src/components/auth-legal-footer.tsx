import Link from "@/components/app-link";
import { SUPPORT_PATH, supportLabels } from "@clube-do-jogo/domain";

export function LegalFooter() {
  return (
    <>
      <Link prefetch={false} scroll={false} className="hit inline-flex min-h-8 items-center px-4 text-footnote font-medium text-accent-text" href={SUPPORT_PATH}>
        {supportLabels.signInHelp}
      </Link>
      <p className="text-footnote text-label-3">
        Ao continuar você aceita os{" "}
        <Link prefetch={false} scroll={false} className="text-label-2 underline underline-offset-2" href="/legal/termos">
          Termos
        </Link>{" "}
        e a{" "}
        <Link prefetch={false} scroll={false} className="text-label-2 underline underline-offset-2" href="/legal/privacidade">
          Privacidade
        </Link>
        .
      </p>
    </>
  );
}
