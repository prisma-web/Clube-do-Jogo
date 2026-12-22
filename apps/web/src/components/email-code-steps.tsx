"use client";

import type { EmailCodeSignIn } from "@clube-do-jogo/client";
import { EMAIL_CODE_ANCHOR, EMAIL_CODE_SIGN_IN, emailCodeResendLabel, SUPPORT_PATH, supportLabels } from "@clube-do-jogo/domain";
import { AuthFrame } from "./ui/auth-frame";
import { Button, buttonClass } from "./ui/button";
import { Notice } from "./ui/form";
import { TextField } from "./ui/text-field";

export function EmailCodeSteps({ flow }: { flow: EmailCodeSignIn }) {
  const busy = flow.busy !== null;
  const submit = (action: () => Promise<void>) => (event: React.FormEvent) => {
    event.preventDefault();
    void action();
  };
  if (flow.step === "code")
    return (
      <AuthFrame key="code" title={EMAIL_CODE_SIGN_IN.codeTitle} subtitle={flow.codeMessage}>
        <form method="post" noValidate className="space-y-4" onSubmit={submit(flow.verify)}>
          {flow.limitedMessage && <Notice tone="warning">{flow.limitedMessage}</Notice>}
          <TextField
            label={EMAIL_CODE_SIGN_IN.codeLabel}
            className="tabular text-center text-title3 tracking-[0.3em]"
            autoComplete="one-time-code"
            inputMode="numeric"
            autoFocus
            value={flow.code}
            onChange={(event) => flow.setCode(event.target.value)}
          />
          <Button type="submit" block size="lg" loading={flow.busy === "verify"} disabled={busy || !flow.codeReady}>
            {EMAIL_CODE_SIGN_IN.verify}
          </Button>
          {flow.error && <Notice tone="error">{flow.error}</Notice>}
          <div>
            <Button variant="plain" block loading={flow.busy === "send"} disabled={busy || flow.secondsToResend > 0} onClick={() => void flow.send()}>
              {emailCodeResendLabel(flow.secondsToResend)}
            </Button>
            <Button variant="plain" block disabled={busy} onClick={flow.back}>
              {EMAIL_CODE_SIGN_IN.otherEmail}
            </Button>
            <a href={`${SUPPORT_PATH}#${EMAIL_CODE_ANCHOR}`} target="_blank" aria-label={supportLabels.codeMissingNewTab} className={buttonClass({ variant: "plain", block: true })}>
              {supportLabels.codeMissing}
            </a>
          </div>
        </form>
      </AuthFrame>
    );
  return (
    <AuthFrame key="email" title={EMAIL_CODE_SIGN_IN.emailTitle} subtitle={EMAIL_CODE_SIGN_IN.emailSubtitle}>
      <form method="post" noValidate className="space-y-4" onSubmit={submit(flow.send)}>
        <TextField
          label="E-mail"
          hint={EMAIL_CODE_SIGN_IN.emailHint}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          placeholder="voce@exemplo.com"
          autoFocus
          value={flow.email}
          onChange={(event) => flow.setEmail(event.target.value)}
        />
        <Button type="submit" block size="lg" loading={flow.busy === "send"} disabled={busy || !flow.email.trim()}>
          {EMAIL_CODE_SIGN_IN.send}
        </Button>
        {flow.error && <Notice tone="error">{flow.error}</Notice>}
        <Button variant="plain" block disabled={busy} onClick={flow.back}>
          {EMAIL_CODE_SIGN_IN.back}
        </Button>
      </form>
    </AuthFrame>
  );
}
