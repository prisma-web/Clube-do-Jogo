import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { useClientSession, useGotyActions, useGotyEdition, useGotyPerson, useGotyState, useGotyWatch } from '@clube-do-jogo/client';
import {
  coverIndex,
  GOTY_MAIN_CATEGORY,
  gotyAudienceLabels,
  gotyAudiences,
  gotyAudienceView,
  gotyCopy,
  gotyPhase,
  hasUnresolvedGameCovers,
  orderedCategories,
  withGotyPerson,
  type GotyAudience,
  type GotyEventConfig,
} from '@clube-do-jogo/domain';
import { Segmented } from '@/ui/controls';
import { PageTabs } from '@/ui/page-tabs';
import { QueryState } from '@/ui/feedback';
import { Screen } from '@/ui/screen';
import { usePrefetchCategories } from './art';
import { GotyBolao } from './bolao';
import { GuessSheet, InspectSheet } from './bolao-sheets';
import { GotyHero } from './hero';
import { GameSheet, GotyPersonal, MemberSheet } from './personal';
import { PickerSheet } from './picker-sheet';
import { GotyPageSkeleton, GotySectionsSkeleton } from './skeletons';
import { useNow } from './use-now';

export type GotyTab = 'bolao' | 'seu-goty';

export interface GotyLinkParams {
  aba?: string;
  tab?: string;
  modal?: string;
  item?: string;
  categoria?: string;
}

const PERSON_DIALOGS = new Set(['palpites', 'goty-membro']);

export function GotyPage({ params }: { params: GotyLinkParams }) {
  const edition = useGotyEdition();
  const personal = params.aba === 'seu-goty' || params.tab === 'seu-goty';
  return (
    <Screen back="/inicio">
      <QueryState query={edition} skeleton={<GotyPageSkeleton personal={personal} />} errorTitle={gotyCopy.openError}>
        {(event) => <GotyEdition event={event} params={params} />}
      </QueryState>
    </Screen>
  );
}

function GotyEdition({ event, params }: { event: GotyEventConfig; params: GotyLinkParams }) {
  const session = useClientSession();
  const userId = session.userId ?? '';
  const editionYear = event.edition_year;
  const now = useNow();
  const query = useGotyState(editionYear);
  useGotyWatch(editionYear);
  const actions = useGotyActions(editionYear);

  const [tab, setTab] = useState<GotyTab>(params.aba === 'seu-goty' || params.tab === 'seu-goty' ? 'seu-goty' : 'bolao');
  const [guessSlug, setGuessSlug] = useState<string | null>(params.modal === 'palpite' ? (params.item ?? null) : null);
  const [inspectId, setInspectId] = useState<string | null>(params.modal === 'palpites' ? (params.item ?? null) : null);
  const [memberId, setMemberId] = useState<string | null>(params.modal === 'goty-membro' ? (params.item ?? null) : null);
  const [gameKey, setGameKey] = useState<string | null>(params.modal === 'goty-jogo' ? (params.item ?? null) : null);
  const [pickingId, setPickingId] = useState<string | null>(params.modal === 'goty-escolha' ? (params.item ?? null) : null);
  const [wallCategory, setWallCategory] = useState(params.categoria ?? '');
  const [picked, setPicked] = useState<GotyAudience | null>(null);

  const state = query.data;
  const personId = PERSON_DIALOGS.has(params.modal ?? '') ? (inspectId ?? memberId) : null;
  const known = !personId || !state || state.profiles.some((profile) => profile.id === personId);
  const person = useGotyPerson(editionYear, personId, !known);
  const guest = known ? null : person.data;
  const everyone = useMemo(() => state && withGotyPerson(state, guest), [guest, state]);
  const audiences = useMemo(() => (state ? gotyAudiences(state.circle) : []), [state]);
  const audience = picked && audiences.includes(picked) ? picked : (audiences[0] ?? 'clubs');
  const view = useMemo(() => state && gotyAudienceView(state, audience, userId), [audience, state, userId]);
  const phase = gotyPhase(state?.event ?? event, now);

  const coversTried = useRef(false);
  const missingCovers = Boolean(state && hasUnresolvedGameCovers(state.categories));
  useEffect(() => {
    if (session.isDemo || !missingCovers || coversTried.current) return;
    coversTried.current = true;
    void actions.syncCovers({ quiet: true });
  }, [actions, missingCovers, session.isDemo]);

  const main = useMemo(() => (state ? orderedCategories(state.categories).filter((category) => category.slug === GOTY_MAIN_CATEGORY) : null), [state]);
  usePrefetchCategories(main);

  const openCategory = (slug: string) => {
    if (tab !== 'bolao') setTab('bolao');
    setGuessSlug(slug);
  };

  const audienceFilter =
    audiences.length < 2 ? null : (
      <Segmented<GotyAudience> block label={gotyCopy.audienceLabel} value={audience} onChange={setPicked} options={audiences.map((value) => ({ value, label: gotyAudienceLabels[value] }))} />
    );

  const picking = (state?.event.personal_voting_open && state.personalCategories.find((category) => category.id === pickingId)) || null;
  const currentPick = picking && state ? (state.personalPicks.find((pick) => pick.user_id === userId && pick.category_id === picking.id) ?? null) : null;
  const cover = useMemo(() => (state ? coverIndex(state.categories) : null), [state]);

  return (
    <View className="gap-5">
      <GotyHero event={state?.event ?? event} state={view} userId={userId} now={now} onOpenMain={() => openCategory(GOTY_MAIN_CATEGORY)} />
      <QueryState query={{ data: view, error: query.error, refetch: query.refetch }} skeleton={<GotySectionsSkeleton personal={tab === 'seu-goty'} />} errorTitle={gotyCopy.loadError}>
        {(shown) => (
          <>
            <PageTabs<GotyTab>
              label={gotyCopy.sectionsLabel}
              value={tab}
              onChange={setTab}
              tabs={[
                {
                  value: 'bolao',
                  label: gotyCopy.tabBolao,
                  icon: 'trophy',
                  content: <GotyBolao state={shown} userId={userId} isDemo={session.isDemo} phase={phase} audienceFilter={audienceFilter} actions={actions} onOpenCategory={openCategory} onInspect={setInspectId} />,
                },
                {
                  value: 'seu-goty',
                  label: gotyCopy.tabPersonal,
                  icon: 'heart',
                  content: (
                    <GotyPersonal
                      state={shown}
                      everyone={everyone ?? shown}
                      userId={userId}
                      audienceFilter={audienceFilter}
                      category={wallCategory}
                      onCategory={setWallCategory}
                      onPick={(category) => setPickingId(category.id)}
                      onOpenGame={setGameKey}
                      onOpenMember={setMemberId}
                    />
                  ),
                },
              ]}
            />
            <GuessSheet state={shown} userId={userId} phase={phase} slug={guessSlug} onSlug={setGuessSlug} onClose={() => setGuessSlug(null)} onSelectVote={(categoryId, nomineeId) => void actions.selectVote(categoryId, nomineeId)} />
            <InspectSheet personId={inspectId} state={everyone ?? shown} onClose={() => setInspectId(null)} />
            <GameSheet state={shown} gameKey={gameKey} onClose={() => setGameKey(null)} />
            <MemberSheet state={shown} everyone={everyone ?? shown} userId={userId} memberId={memberId} onClose={() => setMemberId(null)} />
            <PickerSheet
              category={picking}
              current={currentPick}
              currentCover={currentPick && cover ? cover(currentPick) : null}
              onClose={() => setPickingId(null)}
              onPick={(game) => (picking ? actions.savePick(picking.id, game) : Promise.resolve(false))}
              onClear={() => {
                if (!picking) return;
                const id = picking.id;
                setPickingId(null);
                void actions.clearPick(id);
              }}
            />
          </>
        )}
      </QueryState>
    </View>
  );
}
