"use client";
import { Text } from "@/components/language-provider";
import { followTeamAction, unfollowTeamAction } from "./actions";
export function FollowButton({ teamId, isFollowing }: {
    teamId: string;
    isFollowing: boolean;
}) {
    const boundAction = isFollowing ? unfollowTeamAction.bind(null, teamId) : followTeamAction.bind(null, teamId);
    return (<form action={boundAction}>
      <button type="submit" className={isFollowing ? "button secondary" : "button"}>
        {isFollowing ? <Text>{"Following"}</Text> : <Text>{"Follow"}</Text>}
      </button>
    </form>);
}
