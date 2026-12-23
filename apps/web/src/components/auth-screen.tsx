"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useEmailCodeSignIn } from "@clube-do-jogo/client";
import { authLinkProblem, cfGoogleStartUrl, EMAIL_CODE_SIGN_IN, GOOGLE_SIGN_IN } from "@clube-do-jogo/domain";
import { keepLoading } from "@/lib/keep-loading";
import { webCf, type WebCfPorts } from "@/lib/cf-ports";
import { loginReturnPath } from "@/lib/redirects";
import { LegalFooter } from "./auth-legal-footer";
import { useAppPick } from "./app-provider";
import { EmailCodeSteps } from "./email-code-steps";
import { useHydrated } from "@/hooks/use-hydrated";
import { AuthFrame, BrandMark } from "./ui/auth-frame";
import { Button } from "./ui/button";
import { Notice } from "./ui/form";

const PasswordAuthScreen = dynamic(keepLoading(() => import("./password-auth-screen").then((module) => module.PasswordAuthScreen)));

export function AuthScreen({ loading = false }: { loading?: boolean }) {
  if (loading) {
    return (
      <main
        role="status"
        aria-label="Abrindo o Clube do Jogo"
        className="grid min-h-svh place-items-center bg-bg"
      >
        <BrandMark className="size-16 animate-pulse" />
      </main>
    );
  }
  const cf = webCf();
  return cf ? <GoogleAuthScreen cf={cf} /> : <PasswordAuthScreen />;
}

const noSubscription = () => () => {};
const readSearch = () => window.location.search;
const readServerSearch = () => "";

function GoogleAuthScreen({ cf }: { cf: WebCfPorts }) {
  const hydrated = useHydrated();
  const search = useSyncExternalStore(noSubscription, readSearch, readServerSearch);
  const [leaving, setLeaving] = useState(false);
  const [unreachable, setUnreachable] = useState(false);
  const emailCode = useEmailCodeSignIn(cf.auth, () => window.location.assign(loginReturnPath(window.location)));
  const { user, isDemo } = useAppPick("user", "isDemo");
  const restored = usePathname() === "/entrar" && Boolean(user) && !isDemo && emailCode.step === "closed" && !leaving;
  useEffect(() => {
    if (restored) window.location.replace(loginReturnPath(window.location));
  }, [restored]);
  const params = new URLSearchParams(search);
  const reason = params.get("error") || params.get("reason");
  const problem = reason ? authLinkProblem({ reason, google: true }) : null;
  const openGoogle = async () => {
    setLeaving(true);
    setUnreachable(false);
    try {
      await cf.auth.finishSignOut();
    } catch {
      setLeaving(false);
      setUnreachable(true);
      return;
    }
    window.location.assign(cfGoogleStartUrl({ apiUrl: cf.backend.apiUrl, platform: "web", next: loginReturnPath(window.location) }));
  };
  if (emailCode.step !== "closed") return <EmailCodeSteps flow={emailCode} />;
  return (
    <AuthFrame title="Clube do Jogo" subtitle={GOOGLE_SIGN_IN.subtitle} footer={<LegalFooter />}>
      {unreachable && (
        <Notice tone="error" className="mb-5">
          {GOOGLE_SIGN_IN.unavailable}
        </Notice>
      )}
      {problem && !unreachable && (
        <Notice tone="error" title={problem.title} className="mb-5">
          {problem.detail}
        </Notice>
      )}
      <Button
        block
        size="lg"
        loading={leaving}
        disabled={!hydrated}
        onClick={() => void openGoogle()}
      >
        {GOOGLE_SIGN_IN.button}
      </Button>
      {emailCode.available && (
        <Button variant="gray" block size="lg" className="mt-3" disabled={!hydrated || leaving} onClick={emailCode.open}>
          {EMAIL_CODE_SIGN_IN.open}
        </Button>
      )}
    </AuthFrame>
  );
}
