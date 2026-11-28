import { callFx } from "@/api/callFx";
import type { Snowflake } from "@/api/types";
import { useCallFx } from "@/stores/callFx";

/** The emoji a call takes as a reaction. */
export const CALL_REACTIONS: readonly string[] = ["👍", "❤️", "😂", "🎉", "👏", "🔥", "😮", "😢"];

/** Whether an emoji is one a call takes as a reaction. */
export function isCallReaction(s: string): boolean {
  return (CALL_REACTIONS as readonly string[]).includes(s);
}

/**
 * Sends an emoji burst to everyone in the call: the server tells the rest
 * of the call, and this device shows it at once. Resolves false when the
 * server refused it.
 */
export async function sendCallReaction(channelId: Snowflake, emoji: string, userId: Snowflake): Promise<boolean> {
  try {
    await callFx.reaction(channelId, emoji);
  } catch {
    return false;
  }
  useCallFx.getState().push({ userId, kind: "reaction", label: emoji });
  return true;
}
