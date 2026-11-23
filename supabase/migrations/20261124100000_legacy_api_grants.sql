BEGIN;
GRANT SELECT ON games,votes,club_comments,comment_reactions,ranking_snapshots,cycle_progress_snapshots,cycle_note_snapshots,club_rewards,user_reward_grants,user_roles TO authenticated;
GRANT SELECT,INSERT,UPDATE,DELETE ON backlogs,favorite_games,completed_games,game_progress,game_notes,user_platforms,push_subscriptions TO authenticated;
GRANT INSERT,UPDATE,DELETE ON votes,club_comments,comment_reactions TO authenticated;
GRANT UPDATE(name,avatar_url,bio) ON profiles TO authenticated;
GRANT UPDATE(seen_at) ON user_reward_grants TO authenticated;
COMMIT;
