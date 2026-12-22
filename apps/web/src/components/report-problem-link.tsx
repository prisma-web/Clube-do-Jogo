"use client";

import { problemReportMailto, supportLabels } from "@clube-do-jogo/domain";
import { buttonClass } from "./ui/button";

function browserDiagnostics() {
  return {
    version: `Site ${process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA?.slice(0, 8) || "local"}`,
    system: navigator.userAgent,
    device: null,
    theme: document.documentElement.dataset.theme ?? "",
    language: navigator.language,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    openedAt: new Date().toISOString(),
  };
}

export function ReportProblemLink() {
  return (
    <a
      href={problemReportMailto()}
      onClick={(event) => {
        event.currentTarget.href = problemReportMailto(browserDiagnostics());
      }}
      className={buttonClass({ block: true, className: "mt-4" })}
    >
      {supportLabels.report}
    </a>
  );
}
