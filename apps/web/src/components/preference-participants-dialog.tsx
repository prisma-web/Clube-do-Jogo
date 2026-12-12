"use client";

import { replaceUrlParams, useUrlDialog } from "@/hooks/use-url-state";
import type { Game, VoteChoice, VoteParticipant } from "@/lib/types";
import { BadgeMedal, useClubBadges } from "./club-badges";
import { useProfileLink } from "./person-link";
import { Avatar } from "./ui/avatar";
import { EmptyState } from "./ui/empty-state";
import { ListRow, ListSection } from "./ui/list";
import { Poster } from "./ui/poster";
import { TabBar } from "./ui/segmented";
import { Sheet } from "./ui/sheet";
import { TabPanel } from "./ui/tab-swipe";
import { voteChoiceOptions } from "./vote-choice-options";
import { voteReasonLabel } from "./vote-reason-dialog";

const choiceValues = voteChoiceOptions.map((choice) => choice.value);

function reasonLine(person: VoteParticipant) {
  if (person.reason === "other" && person.reasonText) return person.reasonText;
  return voteReasonLabel(person.reason);
}

function People({ people, showReason = false }: { people: VoteParticipant[]; showReason?: boolean }) {
  if (!people.length) return <EmptyState compact title="Ninguém escolheu esta opção" className="h-full justify-center" />;
  return (
    <ListSection>
      {people.map((person) => (
        <PersonRow key={person.id} person={person} showReason={showReason} />
      ))}
    </ListSection>
  );
}

function PersonRow({ person, showReason }: { person: VoteParticipant; showReason: boolean }) {
  const href = useProfileLink(person.id);
  const badges = useClubBadges().data;
  return (
    <ListRow
      href={href}
      leading={<Avatar src={person.avatar_url} crop={person.avatar_crop} name={person.name} className="my-2 size-10" />}
      title={
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate">{person.name || "Membro"}</span>
          <BadgeMedal badges={badges} userId={person.id} />
        </span>
      }
      subtitle={showReason ? <span className="whitespace-normal [overflow-wrap:anywhere]">{reasonLine(person)}</span> : undefined}
    />
  );
}

const isChoice = (value: string | null): value is VoteChoice => voteChoiceOptions.some((choice) => choice.value === value);

export function PreferenceParticipantsDialog({
  game,
  profiles,
  disabled = false,
  children,
  initialTab = "would_play",
}: {
  game: Game;
  disabled?: boolean;
  profiles: Record<VoteChoice, VoteParticipant[]>;
  children: (openAt: (choice: VoteChoice) => void) => React.ReactNode;
  initialTab?: VoteChoice;
}) {
  const id = game.id;
  const dialog = useUrlDialog("escolhas", { item: id });
  const tab = dialog.getParam("modalTab");
  const active = isChoice(tab) ? tab : initialTab;
  const openAt = (choice: VoteChoice) => dialog.show({ modalTab: choice });
  const setActive = (choice: VoteChoice) => replaceUrlParams({ modalTab: choice });
  return (
    <>
      {children(openAt)}
      <Sheet open={dialog.open && !disabled} onOpenChange={(open) => (open ? dialog.show({ modalTab: active }) : dialog.close())} title="Escolhas do clube">
        <div className="space-y-4 pt-1">
          <div className="flex min-w-0 items-center gap-3">
            <Poster thumb eager src={game.image_url} title={game.title} gameId={game.id} className="w-12" />
            <div className="min-w-0">
              <h3 className="line-clamp-2 text-headline text-label [overflow-wrap:anywhere]">{game.title}</h3>
              {game.release_year && <p className="tabular text-footnote text-label-2">{game.release_year}</p>}
            </div>
          </div>
          <TabBar
            id={`escolhas-${id}`}
            label="Escolha"
            value={active}
            onChange={setActive}
            className="flex w-full"
            options={voteChoiceOptions.map(({ value, label, Icon }) => ({
              value,
              label: (
                <>
                  <Icon aria-hidden className="size-4 max-[400px]:hidden" />
                  {label} · {profiles[value].length}
                </>
              ),
            }))}
          />
          <TabPanel id={`escolhas-${id}`} tabs={choiceValues} value={active} onChange={setActive} className="h-[min(40svh,20rem)] overflow-y-auto overscroll-contain">
            {(shown) => <People people={profiles[shown]} showReason={shown === "would_not_play"} />}
          </TabPanel>
        </div>
      </Sheet>
    </>
  );
}
