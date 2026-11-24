"use client";

import { ThumbsDown, ThumbsUp } from "lucide-react";
import { replaceUrlParams, useUrlDialog } from "@/hooks/use-url-state";
import type { VoteChoice, VoteParticipant } from "@/lib/types";
import { useProfileLink } from "./person-link";
import { Avatar } from "./ui/avatar";
import { EmptyState } from "./ui/empty-state";
import { ListRow, ListSection } from "./ui/list";
import { Segmented } from "./ui/segmented";
import { Sheet } from "./ui/sheet";
import { voteReasonLabel } from "./vote-reason-dialog";

const choices = [
  { value: "would_play", label: "Jogaria", Icon: ThumbsUp },
  { value: "would_not_play", label: "Não", Icon: ThumbsDown },
] as const;

function reasonLine(person: VoteParticipant) {
  if (person.reason === "other" && person.reasonText) return person.reasonText;
  return voteReasonLabel(person.reason);
}

function People({ people, showReason = false }: { people: VoteParticipant[]; showReason?: boolean }) {
  if (!people.length) return <EmptyState compact title="Ninguém escolheu esta opção" className="min-h-44 justify-center" />;
  return (
    <ListSection>
      {people.map((person) => (
        <PersonRow key={person.id} person={person} showReason={showReason} />
      ))}
    </ListSection>
  );
}

/** The whole row leads to the person's profile (yours opens `/perfil`). */
function PersonRow({ person, showReason }: { person: VoteParticipant; showReason: boolean }) {
  const href = useProfileLink(person.id);
  return (
    <ListRow
      href={href}
      leading={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="my-2 size-10" />}
      title={person.name || "Membro"}
      subtitle={showReason ? <span className="whitespace-normal [overflow-wrap:anywhere]">{reasonLine(person)}</span> : undefined}
    />
  );
}

const isChoice = (value: string | null): value is VoteChoice => choices.some((choice) => choice.value === value);

/**
 * Quem escolheu "Jogaria" e quem escolheu "Não" (com o motivo). Abre na aba pedida por `openAt`.
 * Vive na URL (`?modal=escolhas&item=<id>&modalTab=<escolha>`): voltar de um perfil reabre na mesma
 * aba. `id` distingue os diálogos da mesma tela (o id do jogo, numa lista de jogos).
 */
export function PreferenceParticipantsDialog({
  id,
  profiles,
  children,
  initialTab = "would_play",
}: {
  id: string;
  profiles: Record<VoteChoice, VoteParticipant[]>;
  children: (openAt: (choice: VoteChoice) => void) => React.ReactNode;
  initialTab?: VoteChoice;
}) {
  const dialog = useUrlDialog("escolhas", { item: id });
  const tab = dialog.getParam("modalTab");
  const active = isChoice(tab) ? tab : initialTab;
  const openAt = (choice: VoteChoice) => dialog.show({ modalTab: choice });
  // Switching tabs rewrites the entry: Back closes the sheet instead of walking through the tabs.
  const setActive = (choice: VoteChoice) => replaceUrlParams({ modalTab: choice });
  return (
    <>
      {children(openAt)}
      <Sheet open={dialog.open} onOpenChange={(open) => (open ? dialog.show({ modalTab: active }) : dialog.close())} title="Escolhas do clube">
        <div className="space-y-4 pt-1">
          <Segmented
            label="Escolha"
            value={active}
            onChange={setActive}
            className="flex w-full"
            options={choices.map(({ value, label, Icon }) => ({
              value,
              label: (
                <>
                  <Icon aria-hidden className="size-4" />
                  {label} · {profiles[value].length}
                </>
              ),
            }))}
          />
          <div className="min-h-44">
            <People people={profiles[active]} showReason={active === "would_not_play"} />
          </div>
        </div>
      </Sheet>
    </>
  );
}
