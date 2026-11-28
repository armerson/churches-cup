"use server";

import { subscribeToPush, unsubscribeFromPush, type PushSubscriptionJSON } from "@/lib/push";

export async function subscribeToPushAction(subscription: PushSubscriptionJSON): Promise<{ error: string | null }> {
  return subscribeToPush(subscription);
}

export async function unsubscribeFromPushAction(endpoint: string): Promise<{ error: string | null }> {
  return unsubscribeFromPush(endpoint);
}
