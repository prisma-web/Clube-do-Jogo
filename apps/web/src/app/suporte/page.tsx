import type { Metadata } from "next";
import { ACCOUNT_DELETION_ANCHOR, accountLabels, deletionRequestMailto, SUPPORT_EMAIL, SUPPORT_SECTIONS, supportLabels } from "@clube-do-jogo/domain";
import { ReportProblemLink } from "@/components/report-problem-link";
import { ButtonLink } from "@/components/ui/button";
import { BackLink } from "@/components/ui/page";
import { cn } from "@/lib/utils";

export const metadata: Metadata = {
  title: accountLabels.support,
  description: supportLabels.intro,
};

export default function Support() {
  return (
    <main className="mx-auto min-h-svh max-w-2xl px-5 pb-16 pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
      <nav aria-label="Clube do Jogo" className="flex h-14 items-center justify-between gap-3">
        <BackLink fallbackHref="/" />
      </nav>
      <h1 className="font-display mt-6 text-large-title text-label">{accountLabels.support}</h1>
      <p className="mt-2 text-body text-label-2">{supportLabels.intro}</p>
      <div className="card mt-6 p-4">
        <p className="text-footnote font-medium text-label-2">{supportLabels.email}</p>
        <p className="mt-0.5 select-all break-words text-title3 text-label">{SUPPORT_EMAIL}</p>
        <p className="mt-2 text-subhead text-label-2">{supportLabels.codeWarning}</p>
        <ReportProblemLink />
        <p className="mt-2 text-footnote text-label-2">{supportLabels.reportHint}</p>
      </div>
      {SUPPORT_SECTIONS.map(({ id, title, blocks }) => (
        <section className="mt-10 scroll-mt-6" key={id} id={id}>
          <h2 className="text-title3 text-label">{title}</h2>
          {blocks.map((block, index) => (
            <div className={cn("text-body leading-relaxed text-label-2", block.title ? "mt-5" : "mt-3")} key={index}>
              {block.title && <h3 className="mb-1 text-headline text-label">{block.title}</h3>}
              {block.text && <p>{block.text}</p>}
              {block.steps && (
                <ol className="list-decimal space-y-1.5 pl-6">
                  {block.steps.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              )}
            </div>
          ))}
          {id === ACCOUNT_DELETION_ANCHOR && (
            <ButtonLink href={deletionRequestMailto()} variant="gray" className="mt-4">
              {supportLabels.requestDeletion}
            </ButtonLink>
          )}
        </section>
      ))}
    </main>
  );
}
