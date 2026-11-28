import { useChannels } from "@/stores/channels";
import { participantsOf, useVoice } from "@/stores/voice";

/**
 * Whether a voice channel is full: its user limit is set, and as many people
 * are in it as the limit allows. The server is the authority — it refuses
 * the join too — but saying so here, before the call starts, beats joining
 * and being turned away. A limit of 0 means no limit.
 */
export function voiceChannelFull(channelId: string): boolean {
  const ch = useChannels.getState().byId[channelId];
  if (!ch || ch.type !== "voice" || !ch.user_limit) return false;
  return participantsOf(useVoice.getState().byChannel, channelId).length >= ch.user_limit;
}

/** How many people a voice channel still has room for: 0 when it is full. */
export function voiceChannelRoom(channelId: string): number {
  const ch = useChannels.getState().byId[channelId];
  if (!ch || ch.type !== "voice" || !ch.user_limit) return Infinity;
  return Math.max(0, ch.user_limit - participantsOf(useVoice.getState().byChannel, channelId).length);
}
