"use client";

import { useEffect, useRef, useState } from "react";
import { Copy, PenLine } from "lucide-react";
import { copyText } from "@/lib/copy-text";

const COPIED_MS = 2600;

export function InviteMessage({ initial }: { initial: string }) {
  const [message, setMessage] = useState(initial);
  const [copied, setCopied] = useState<boolean | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    const done = await copyText(message);
    setCopied(done);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(null), COPIED_MS);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="lp-wa lp-card">
        <div className="lp-wa-head">
          <span aria-hidden className="grid size-[34px] shrink-0 place-items-center rounded-full bg-(--lp-amber) font-extrabold text-(--lp-ink)">
            G
          </span>
          <span>
            <strong>Galera do colégio</strong>
            <br />
            <span className="text-[13px] text-[#8696a0]">Prévia: assim chega no grupo</span>
          </span>
        </div>
        <div className="lp-wa-body">
          <div className="lp-wa-mine">
            <p>{message || " "}</p>
          </div>
          <div className="lp-wa-theirs">
            <span className="text-[13px] font-bold text-(--lp-teal)">Caio</span>
            <br />
            pode ser, já sei o que vou sugerir
          </div>
        </div>
      </div>
      <div className="lp-editor">
        <label htmlFor="lp-convite" className="flex items-center gap-2 text-base font-extrabold">
          <PenLine aria-hidden className="size-[18px]" />
          Escreva do seu jeito
        </label>
        <textarea id="lp-convite" rows={3} value={message} onChange={(event) => {
          setMessage(event.target.value);
          setCopied(null);
        }} />
        <div className="lp-editor-foot">
          <span className="text-sm text-[#4a4458]" role="status">
            {copied === true
              ? "Agora é só colar no grupo."
              : copied === false
                ? "Não deu para copiar. Selecione o texto e copie."
                : "A prévia acima muda enquanto você escreve."}
          </span>
          <button type="button" className="lp-press lp-copy" data-copied={copied === true} onClick={() => void copy()}>
            <Copy aria-hidden className="size-4" />
            {copied ? "Copiado!" : "Copiar"}
          </button>
        </div>
      </div>
    </div>
  );
}
