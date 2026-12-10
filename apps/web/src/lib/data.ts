import type { DataSupabaseClient } from "@clube-do-jogo/data";
import type {
  Game,
  LibraryGame,
  Profile,
  ProfileWithGames,
  ProgressStatus,
  RankingItem,
  RatingDetails,
  RatingMode,
  VoteChoice,
  VoteParticipant,
  VoteReason,
} from "./types";
import {
  ACTIVE_RANKING_FORMULA,
  choiceParticipants,
  compareRankingItems,
  isVoteChoice,
  legacyPlaytimePoints,
  preferenceRankingScore,
  rankingScore,
  voteChoices,
} from "./ranking";
import { shiftMonth } from "./utils";

function fallbackProfile(id: string): Profile {
  return { id, name: "Membro", avatar_url: null };
}

type RankingProfile = Pick<
  Profile,
  "id" | "name" | "avatar_url" | "avatar_crop"
>;

async function fetchProfilesById(
  supabase: DataSupabaseClient,
  ids: readonly string[],
): Promise<Map<string, RankingProfile>> {
  if (!ids.length) return new Map();
  const { data, error } = await supabase
    .from("profiles")
    .select("id, name, avatar_url, avatar_crop")
    .in("id", ids);
  if (error) throw error;
  return new Map(
    ((data || []) as RankingProfile[]).map((profile) => [profile.id, profile]),
  );
}

let clubRankingRpcAvailable = true;

export async function fetchRankingData(
  supabase: DataSupabaseClient,
  votingMonth: string,
  userId: string,
  isDemo: boolean,
  historical = false,
  clubId: string | null = null,
): Promise<RankingItem[]> {
  if (isDemo) return (await import("./demo-data")).demoRanking();
  if (clubId && clubRankingRpcAvailable) {
    const items = await fetchRankingFromRpc(supabase, votingMonth, userId, clubId);
    if (items) return items;
    clubRankingRpcAvailable = false;
  }
  return fetchRankingFromTables(
    supabase,
    votingMonth,
    userId,
    historical,
    clubId,
  );
}

function withoutReason(participant: VoteParticipant): Profile {
  const profile = { ...participant };
  delete profile.reason;
  delete profile.reasonText;
  return profile;
}

type RankingRpcProfile = VoteParticipant;
interface RankingRpcItem {
  game: Omit<Game, "description">;
  added_at: string;
  would_play: RankingRpcProfile[];
  neutral?: RankingRpcProfile[];
  would_not_play: RankingRpcProfile[];
  would_play_count: number;
  neutral_count?: number;
  would_not_play_count: number;
  points: number;
  completed_by: Profile[];
  completed_count: number;
  completed_by_me: boolean;
  my_choice: VoteChoice | null;
  in_backlog: boolean;
  my_reason?: VoteReason | null;
  my_reason_text?: string | null;
  voters?: Profile[];
  vote_count?: number;
  playtime_points?: number;
  rating_multiplier?: number;
  legacy_total_points?: number;
}

export async function fetchRankingFromRpc(
  supabase: DataSupabaseClient,
  votingMonth: string,
  userId: string,
  clubId: string,
): Promise<RankingItem[] | null> {
  const { data, error } = await supabase.rpc("club_ranking", {
    target_club: clubId,
    vote_month: shiftMonth(votingMonth, 1),
  });
  if (error?.code === "PGRST202") return null;
  if (error) throw error;
  const result = data as unknown as { mode: "live" | "snapshot"; items: RankingRpcItem[] };
  return result.items
    .map((row): RankingItem => {
      const game = { description: "", ...row.game } as Game;
      const choiceProfiles: Record<VoteChoice, VoteParticipant[]> = {
        would_play: row.would_play,
        neutral: row.neutral || [],
        would_not_play: row.would_not_play,
      };
      const choiceCounts: Record<VoteChoice, number> = {
        would_play: row.would_play_count,
        neutral: row.neutral_count ?? choiceProfiles.neutral.length,
        would_not_play: row.would_not_play_count,
      };
      const common = {
        game,
        choiceCounts,
        choiceProfiles,
        myChoice: row.my_choice,
        completedCount: row.completed_count,
        completedBy: row.completed_by,
        votedByMe: row.my_choice !== null,
        completedByMe: row.completed_by_me,
        inBacklog: row.in_backlog,
      };
      if (result.mode === "snapshot") {
        const legacyTotalPoints = Number(row.legacy_total_points);
        return {
          ...common,
          addedAt: row.added_at || `${votingMonth}-01T00:00:00.000Z`,
          votesCount: Number(row.vote_count),
          voters: row.voters || [],
          playtimePoints: Number(row.playtime_points),
          ratingMultiplier: Number(row.rating_multiplier),
          totalPoints:
            ACTIVE_RANKING_FORMULA === "legacy"
              ? legacyTotalPoints
              : row.points,
          legacyTotalPoints,
        };
      }
      const voters = choiceParticipants(choiceProfiles);
      const legacyTotalPoints = rankingScore(
        "legacy",
        game,
        choiceCounts,
        row.completed_count,
      );
      return {
        ...common,
        addedAt: row.added_at,
        myReason: row.my_reason || null,
        myReasonText: row.my_reason_text || null,
        votesCount: voters.length,
        voters: voters.map(withoutReason),
        playtimePoints: legacyPlaytimePoints(Number(game.duration_hours)),
        ratingMultiplier: Number(game.average_rating ?? 50) / 100,
        totalPoints:
          ACTIVE_RANKING_FORMULA === "legacy" ? legacyTotalPoints : row.points,
        legacyTotalPoints,
      };
    })
    .sort(compareRankingItems);
}

export async function fetchRankingFromTables(
  supabase: DataSupabaseClient,
  votingMonth: string,
  userId: string,
  historical = false,
  clubId: string | null = null,
): Promise<RankingItem[]> {
  const voteMonth = shiftMonth(votingMonth, 1);

  if (historical) {
    const { data: snapshots, error: snapshotError } = await supabase
      .from("ranking_snapshots")
      .select("*, games (*)")
      .eq("voting_month", votingMonth)
      .order("position");
    if (snapshotError) throw snapshotError;
    const snapshotRows = (snapshots || []) as unknown as Array<{
      game_id: string;
      vote_count: number;
      completed_count: number;
      voter_ids: string[];
      completed_user_ids: string[];
      playtime_points: number;
      rating_multiplier: number;
      total_points: number;
      finalized_at?: string;
      legacy_total_points?: number | null;
      would_play_count?: number;
      neutral_count?: number;
      would_not_play_count?: number;
      would_play_user_ids?: string[];
      neutral_user_ids?: string[];
      would_not_play_user_ids?: string[];
      games: Game;
    }>;
    if (!snapshotRows.length) return [];
    const participantIds = Array.from(
      new Set(
        snapshotRows.flatMap((row) => [
          ...(row.would_play_user_ids || row.voter_ids || []),
          ...(row.neutral_user_ids || []),
          ...(row.would_not_play_user_ids || []),
          ...(row.completed_user_ids || []),
        ]),
      ),
    );
    const gameIds = snapshotRows.map((row) => row.game_id);
    const [profileMap, backlogResponse] = await Promise.all([
      fetchProfilesById(supabase, participantIds),
      supabase
        .from("backlogs")
        .select("game_id")
        .eq("user_id", userId)
        .in("game_id", gameIds),
    ]);
    if (backlogResponse.error) throw backlogResponse.error;
    const backlogIds = new Set(
      (backlogResponse.data || []).map((item) => item.game_id),
    );
    return snapshotRows
      .map((row) => {
        const choiceIds: Record<VoteChoice, string[]> = {
          would_play: row.would_play_user_ids || row.voter_ids || [],
          neutral: row.neutral_user_ids || [],
          would_not_play: row.would_not_play_user_ids || [],
        };
        const choiceCounts: Record<VoteChoice, number> = {
          would_play: row.would_play_count ?? choiceIds.would_play.length,
          neutral: row.neutral_count ?? choiceIds.neutral.length,
          would_not_play:
            row.would_not_play_count ?? choiceIds.would_not_play.length,
        };
        const myChoice =
          voteChoices.find((choice) => choiceIds[choice].includes(userId)) ||
          null;
        const legacyTotalPoints = Number(
          row.legacy_total_points ?? row.total_points,
        );
        return {
          game: row.games,
          addedAt: row.finalized_at || `${votingMonth}-01T00:00:00.000Z`,
          choiceCounts,
          choiceProfiles: Object.fromEntries(
            voteChoices.map((choice) => [
              choice,
              choiceIds[choice].map(
                (id) => profileMap.get(id) || fallbackProfile(id),
              ),
            ]),
          ) as Record<VoteChoice, VoteParticipant[]>,
          myChoice,
          votesCount: row.vote_count,
          completedCount: row.completed_count,
          voters: (row.voter_ids || []).map(
            (id) => profileMap.get(id) || fallbackProfile(id),
          ),
          completedBy: (row.completed_user_ids || []).map(
            (id) => profileMap.get(id) || fallbackProfile(id),
          ),
          playtimePoints: Number(row.playtime_points),
          ratingMultiplier: Number(row.rating_multiplier),
          totalPoints:
            ACTIVE_RANKING_FORMULA === "legacy"
              ? legacyTotalPoints
              : preferenceRankingScore(choiceCounts),
          legacyTotalPoints,
          votedByMe: myChoice !== null,
          completedByMe: (row.completed_user_ids || []).includes(userId),
          inBacklog: backlogIds.has(row.game_id),
        };
      })
      .sort(compareRankingItems);
  }

  const [votesResponse, members] = await Promise.all([
    supabase
      .from("votes")
      .select("game_id, user_id, choice, reason, reason_text, created_at")
      .eq("vote_month", voteMonth),
    clubId
      ? supabase
          .from("club_memberships")
          .select("user_id")
          .eq("club_id", clubId)
          .eq("status", "active")
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (votesResponse.error) throw votesResponse.error;
  if (members.error) throw members.error;
  const votes = (votesResponse.data || []).filter((vote) =>
    isVoteChoice(vote.choice),
  );
  const gameIds = Array.from(new Set(votes.map((vote) => vote.game_id)));
  if (!gameIds.length) return [];
  const memberIds = members.data
    ? (members.data as Array<{ user_id: string }>).map((row) => row.user_id)
    : null;
  let completedQuery = supabase
    .from("game_progress")
    .select("game_id, user_id")
    .eq("status", "finished")
    .in("game_id", gameIds);
  if (memberIds) completedQuery = completedQuery.in("user_id", memberIds);
  const [
    { data: completed, error: completedError },
    { data: games, error: gamesError },
    { data: backlog, error: backlogError },
    profileMap,
  ] = await Promise.all([
    completedQuery,
    supabase.from("games").select("*").in("id", gameIds),
    supabase
      .from("backlogs")
      .select("game_id")
      .eq("user_id", userId)
      .in("game_id", gameIds),
    fetchProfilesById(
      supabase,
      Array.from(
        new Set([...votes.map((vote) => vote.user_id), ...(memberIds || [])]),
      ),
    ),
  ]);
  if (completedError) throw completedError;
  if (gamesError) throw gamesError;
  if (backlogError) throw backlogError;
  const backlogIds = new Set((backlog || []).map((item) => item.game_id));
  return ((games || []) as Game[])
    .map((game) => {
      const gameVotes = votes.filter((vote) => vote.game_id === game.id);
      const gameCompleted = (completed || []).filter(
        (item) => item.game_id === game.id,
      );
      const choiceProfiles = Object.fromEntries(
        voteChoices.map((choice) => [
          choice,
          gameVotes
            .filter((vote) => (vote.choice || "would_play") === choice)
            .map((vote) => ({
              ...(profileMap.get(vote.user_id) ||
                fallbackProfile(vote.user_id)),
              reason: vote.reason as VoteReason | null,
              reasonText: vote.reason_text as string | null,
            })),
        ]),
      ) as Record<VoteChoice, VoteParticipant[]>;
      const choiceCounts = Object.fromEntries(
        voteChoices.map((choice) => [choice, choiceProfiles[choice].length]),
      ) as Record<VoteChoice, number>;
      const durationPoints = legacyPlaytimePoints(Number(game.duration_hours));
      const ratingMultiplier = Number(game.average_rating ?? 50) / 100;
      const legacyTotalPoints = rankingScore(
        "legacy",
        game,
        choiceCounts,
        gameCompleted.length,
      );
      const myVote = gameVotes.find((vote) => vote.user_id === userId);
      const myChoice = myVote
        ? ((myVote.choice || "would_play") as VoteChoice)
        : null;
      const addedAt = gameVotes.reduce(
        (earliest, vote) =>
          !earliest || vote.created_at < earliest ? vote.created_at : earliest,
        "",
      );
      return {
        game,
        addedAt,
        choiceCounts,
        choiceProfiles,
        myChoice,
        myReason: (myVote?.reason as VoteReason | null) || null,
        myReasonText: myVote?.reason_text || null,
        votesCount: gameVotes.length,
        completedCount: gameCompleted.length,
        voters: gameVotes.map(
          (vote) =>
            profileMap.get(vote.user_id) || fallbackProfile(vote.user_id),
        ),
        completedBy: gameCompleted.map(
          (item) =>
            profileMap.get(item.user_id) || fallbackProfile(item.user_id),
        ),
        playtimePoints: durationPoints,
        ratingMultiplier,
        totalPoints:
          ACTIVE_RANKING_FORMULA === "legacy"
            ? legacyTotalPoints
            : preferenceRankingScore(choiceCounts),
        legacyTotalPoints,
        votedByMe: myChoice !== null,
        completedByMe: gameCompleted.some((item) => item.user_id === userId),
        inBacklog: backlogIds.has(game.id),
      };
    })
    .sort(compareRankingItems);
}

export async function fetchGameOfMonth(
  supabase: DataSupabaseClient,
  month: string,
  isDemo: boolean,
): Promise<Game | null> {
  if (isDemo) return (await import("./demo-data")).demoGames[0];
  const { data, error } = await supabase
    .from("club_cycles")
    .select("game_id, games (*)")
    .eq("month", month)
    .maybeSingle();
  if (error) throw error;
  if (!data?.games) return null;
  return data.games as unknown as Game;
}
