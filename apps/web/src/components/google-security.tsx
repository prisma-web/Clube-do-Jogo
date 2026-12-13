"use client";
import { useState } from "react";
import { GOOGLE_SIGN_IN, SECURITY_MESSAGES } from "@clube-do-jogo/domain";
import { AccountDataControls } from "@/components/account-data-controls";
import { Confirm } from "@/components/ui/confirm";
import { Notice } from "@/components/ui/form";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import type { WebCfPorts } from "@/lib/cf-ports";

export function GoogleSecurity({ cf }: { cf: WebCfPorts }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [endingSessions, setEndingSessions] = useState(false);
  async function endOthers() {
    setBusy(true);
    try {
      await cf.auth.signOut("others");
      setMessage(SECURITY_MESSAGES.sessionsEnded);
    } catch {
      setMessage(SECURITY_MESSAGES.sessionsFailed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Page width="sm">
      <PageHeader back="/conta" backLabel="Ajustes" title="Conta e segurança" />
      <Notice tone="info">{GOOGLE_SIGN_IN.managed}</Notice>
      <div role="status" aria-live="polite" className={message ? undefined : "hidden"}>
        {message && <Notice tone="info">{message}</Notice>}
      </div>
      <ListSection title="Sessões da conta" footer={SECURITY_MESSAGES.endSessionsMessage}>
        <ListRow
          title={<span className="tone-negative tone-text">Encerrar outras sessões</span>}
          onClick={busy ? undefined : () => setEndingSessions(true)}
        />
      </ListSection>
      <AccountDataControls />
      <Confirm
        open={endingSessions}
        onOpenChange={setEndingSessions}
        title={SECURITY_MESSAGES.endSessionsTitle}
        message={SECURITY_MESSAGES.endSessionsMessage}
        confirmLabel="Encerrar"
        destructive
        onConfirm={endOthers}
      />
    </Page>
  );
}
