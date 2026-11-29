"use client";

import { followTeamAction, unfollowTeamAction } from "./actions";

export function FollowButton({ teamId, isFollowing }: { teamId: string; isFollowing: boolean }) {
  const boundAction = isFollowing ? unfollowTeamAction.bind(null, teamId) : followTeamAction.bind(null, teamId);
  return (
    <form action={boundAction}>
      <button type="submit" className={isFollowing ? "button secondary" : "button"}>
        {isFollowing ? "Following" : "Follow"}
      </button>
    </form>
  );
}
