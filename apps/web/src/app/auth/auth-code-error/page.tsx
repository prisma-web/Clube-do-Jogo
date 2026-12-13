"use client";
import { useSyncExternalStore } from "react";
import { authLinkProblem } from "@clube-do-jogo/domain";
import Link from "@/components/app-link";
import { cfBackend } from "@/lib/cf-backend";

const noopSubscribe = () => () => {};
const readLocation = () => window.location.search + window.location.hash;
const readServerLocation = () => "";

function describe(raw: string) {
  const params = new URLSearchParams(raw.replace(/^\?/, "").replace("#", "&"));
  return authLinkProblem({
    reason: params.get("reason") || params.get("error_code") || params.get("error"),
    type: params.get("type"),
    google: Boolean(cfBackend),
  });
}

export default function AuthError() {
  const location = useSyncExternalStore(
    noopSubscribe,
    readLocation,
    readServerLocation,
  );
  const problem = describe(location);
  return (
    <main className="mx-auto max-w-lg p-8">
      <h1 className="text-2xl font-bold">{problem.title}</h1>
      <p className="my-4">{problem.detail}</p>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {problem.actions.map((action) => (
          <Link key={action.href} href={action.href} className="text-accent-text">
            {action.label}
          </Link>
        ))}
      </div>
    </main>
  );
}
