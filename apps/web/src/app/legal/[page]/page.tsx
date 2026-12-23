import Link from "@/components/app-link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { LEGAL_DRAFT_NOTICE, LEGAL_PAGES, legalDocument, otherLegalPages } from "@clube-do-jogo/domain";
import { Notice } from "@/components/ui/form";

export function generateStaticParams() {
  return LEGAL_PAGES.map((page) => ({ page }));
}

export default async function Legal({
  params,
}: {
  params: Promise<{ page: string }>;
}) {
  const { page } = await params;
  const document = legalDocument(page);
  if (!document) notFound();
  return (
    <main className="mx-auto min-h-svh max-w-2xl px-5 pb-16 pt-[max(1rem,env(safe-area-inset-top))] sm:px-8">
      <nav aria-label="Clube do Jogo" className="flex h-14 items-center justify-between gap-3">
        <Link scroll={false} href="/inicio" className="-ml-2 inline-flex min-h-11 items-center gap-0.5 rounded-button pl-1 pr-3 text-body text-accent-text transition-colors hover:bg-fill-4">
          <ChevronLeft aria-hidden className="size-5" strokeWidth={2.4} />
          Clube do Jogo
        </Link>
      </nav>
      <Notice tone="warning" className="mt-2">
        {LEGAL_DRAFT_NOTICE}
      </Notice>
      <h1 className="font-display mt-8 text-large-title text-label">{document.title}</h1>
      {document.sections.map(([title, body]) => (
        <section className="mt-8" key={title}>
          <h2 className="text-title3 text-label">{title}</h2>
          <p className="mt-2 text-body leading-relaxed text-label-2">{body}</p>
        </section>
      ))}
      <footer className="mt-12 flex flex-wrap gap-x-5 pt-4 text-footnote text-label-2 hairline-t">
        {otherLegalPages(page).map((other) => (
          <Link prefetch={false} scroll={false} key={other.page} href={`/legal/${other.page}`} className="inline-flex min-h-11 items-center hover:text-label">
            {other.title}
          </Link>
        ))}
      </footer>
    </main>
  );
}
