"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { LogOut, Megaphone, ShieldCheck } from "lucide-react";
import { AccountDataControls } from "@/components/account-data-controls";
import { useApp } from "@/components/app-provider";
import { openCurrentProductUpdate } from "@/components/product-update-dialog";
import { PushNotificationButton } from "@/components/push-notification-button";
import { ThemeSelector } from "@/components/theme-selector";
import { useRatingScale } from "@/hooks/use-rating-scale";
import { releaseBrowserPush } from "@/lib/push-client";
import { createClient } from "@/lib/supabase/client";
import { currentProductUpdate } from "@/lib/product-updates";
import { Notice } from "@/components/ui/form";
import { RowSelect } from "@/components/ui/select";
import { ListRow, ListSection } from "@/components/ui/list";
import { Page, PageHeader } from "@/components/ui/page";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";

const LIBRARY_VISIBILITY = [
  { value: "private", label: "Somente eu" },
  { value: "club_members", label: "Meus clubes" },
];

type Preferences = { use_club_theme: boolean; library_visibility: string; push_enabled: boolean };
const DEFAULT_PREFERENCES: Preferences = {
  use_club_theme: true,
  library_visibility: "private",
  push_enabled: true,
};

const motionEvent = "clube-reduce-motion";
function useReduceMotion() {
  const enabled = useSyncExternalStore(
    (callback) => {
      window.addEventListener(motionEvent, callback);
      return () => window.removeEventListener(motionEvent, callback);
    },
    () => localStorage.getItem("clube-do-jogo:reduce-motion") === "true",
    () => false,
  );
  const set = (value: boolean) => {
    document.documentElement.dataset.reduceMotion = value ? "true" : "false";
    localStorage.setItem("clube-do-jogo:reduce-motion", String(value));
    window.dispatchEvent(new Event(motionEvent));
  };
  return [enabled, set] as const;
}

/** Ajustes da conta: aparência, notificações, preferências, privacidade, dados e sessão. Cada controle salva na hora. */
export default function AccountSettings() {
  const { user, isDemo, signOut } = useApp();
  const toast = useToast();
  // What the server holds. Until it is known the controls stay disabled, so a slow or failed load
  // cannot save the defaults over the member's real choices.
  const [saved, setSaved] = useState<Preferences | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [scale, setScale] = useRatingScale();
  const [reduceMotion, setReduceMotion] = useReduceMotion();

  useEffect(() => {
    if (!user || isDemo) return;
    let alive = true;
    void createClient()
      .from("account_preferences")
      .select("use_club_theme,library_visibility,push_enabled")
      .eq("user_id", user.id)
      .maybeSingle()
      .then(
        ({ data, error }) => {
          if (!alive) return;
          if (error) {
            setLoadFailed(true);
            return;
          }
          setSaved({ ...DEFAULT_PREFERENCES, ...(data || {}) });
          setLoadFailed(false);
        },
        () => {
          if (alive) setLoadFailed(true);
        },
      );
    return () => {
      alive = false;
    };
  }, [user, isDemo, attempt]);

  const preferences = saved || DEFAULT_PREFERENCES;
  const locked = !saved || isDemo;

  /** Salva um campo na hora (só ele, para nunca sobrescrever outra preferência) e desfaz se o servidor recusar. */
  async function update(change: Partial<Preferences>, message?: string) {
    if (!user || !saved) return;
    const previous = saved;
    setSaved({ ...saved, ...change });
    const { error } = await createClient()
      .from("account_preferences")
      .upsert({ user_id: user.id, ...change });
    if (error) {
      setSaved(previous);
      toast.show({ message: "Não foi possível salvar a preferência.", tone: "error" });
      return;
    }
    if ("use_club_theme" in change) window.dispatchEvent(new Event("club-theme-updated"));
    if (message) toast.show({ message });
  }

  return (
    <Page width="sm">
      <PageHeader back="/perfil" backLabel="Perfil" title="Ajustes" />

      {loadFailed && (
        <Notice
          tone="error"
          title="Não foi possível carregar suas preferências"
          action={
            <button
              type="button"
              className="hit shrink-0 text-subhead font-medium text-accent-text"
              onClick={() => {
                setLoadFailed(false);
                setAttempt((value) => value + 1);
              }}
            >
              Tentar de novo
            </button>
          }
        />
      )}

      <section className="min-w-0">
        <h2 className="mb-1.5 px-4 text-footnote font-medium uppercase tracking-wide text-label-2">Tema</h2>
        <div className="card p-3">
          <ThemeSelector />
        </div>
        <ul className="card mt-3 overflow-hidden">
          <ListRow
            title="Usar o tema do clube"
            subtitle="Vale dentro de cada clube"
            trailing={
              <Switch
                label="Usar o tema escolhido pelo clube"
                checked={preferences.use_club_theme}
                disabled={locked}
                onCheckedChange={(use_club_theme) => void update({ use_club_theme })}
              />
            }
          />
        </ul>
      </section>

      <ListSection title="Notificações">
        <ListRow title="Neste aparelho" subtitle="Mesmo com o app fechado" trailing={<PushNotificationButton />} />
        <ListRow
          title="Avisos dos meus clubes"
          trailing={
            <Switch
              label="Receber notificações dos meus clubes"
              checked={preferences.push_enabled}
              disabled={locked}
              onCheckedChange={(push_enabled) => void update({ push_enabled })}
            />
          }
        />
      </ListSection>

      <ListSection title="Preferências">
        <ListRow
          title="Escala das notas"
          trailing={
            <Segmented
              label="Escala das notas"
              size="sm"
              value={String(scale) as "10" | "5"}
              onChange={(value) => setScale(value === "5" ? 5 : 10)}
              options={[
                { value: "10", label: "0–10" },
                { value: "5", label: "5 estrelas" },
              ]}
            />
          }
        />
        <ListRow
          title="Reduzir movimento"
          subtitle="Troca deslizes e zooms por dissolves"
          trailing={<Switch label="Reduzir movimento" checked={reduceMotion} onCheckedChange={setReduceMotion} />}
        />
        <ListRow
          leading={<Megaphone className="size-5" />}
          title={`Novidades da ${currentProductUpdate.version}`}
          chevron
          onClick={openCurrentProductUpdate}
        />
      </ListSection>

      <ListSection title="Privacidade" footer="Anotações são sempre privadas.">
        <ListRow
          title="Biblioteca"
          subtitle="Quem pode ver seus jogos"
          trailing={
            <RowSelect
              label="Visibilidade da biblioteca"
              disabled={locked}
              value={preferences.library_visibility}
              options={LIBRARY_VISIBILITY}
              onValueChange={(library_visibility) => void update({ library_visibility }, "Visibilidade atualizada")}
            />
          }
        />
      </ListSection>

      <ListSection title="Conta">
        <ListRow
          leading={<ShieldCheck className="size-5" />}
          title="Senha, e-mail e duas etapas"
          href="/conta/seguranca"
        />
      </ListSection>

      <AccountDataControls />

      <ListSection>
        <ListRow
          leading={<LogOut className="size-5" />}
          title="Sair da conta"
          // Release this browser's push subscription while the session can still delete it.
          onClick={() => void releaseBrowserPush().then(signOut)}
        />
      </ListSection>
    </Page>
  );
}
