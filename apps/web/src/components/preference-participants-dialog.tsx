"use client";

import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import type { VoteChoice, VoteParticipant } from "@/lib/types";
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
        <ListRow
          key={person.id}
          href={`/perfil/${person.id}`}
          leading={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="my-2 size-10" />}
          title={person.name || "Membro"}
          subtitle={
            showReason ? <span className="whitespace-normal [overflow-wrap:anywhere]">{reasonLine(person)}</span> : undefined
          }
        />
      ))}
    </ListSection>
  );
}

/** Quem escolheu "Jogaria" e quem escolheu "Não" (com o motivo). Abre na aba pedida por `openAt`. */
export function PreferenceParticipantsDialog({
  profiles,
  children,
  initialTab = "would_play",
}: {
  profiles: Record<VoteChoice, VoteParticipant[]>;
  children: (openAt: (choice: VoteChoice) => void) => React.ReactNode;
  initialTab?: VoteChoice;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState<VoteChoice>(initialTab);
  const openAt = (choice: VoteChoice) => {
    setActive(choice);
    setOpen(true);
  };
  return (
    <>
      {children(openAt)}
      <Sheet open={open} onOpenChange={setOpen} title="Escolhas do clube">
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
