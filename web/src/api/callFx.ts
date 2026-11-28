import { api } from "./client";
import type { Snowflake } from "./types";

/** The call effects backend (internal/api/voice_fx.go): a soundboard sound, or an emoji reaction, played to everyone in a call. */
export const callFx = {
  /** Plays a sound to everyone else in the call; the caller plays it on their own device once this answers. */
  soundboard(channelId: Snowflake, sound: string): Promise<void> {
    return api.request("POST", `/channels/${channelId}/voice/soundboard`, { sound });
  },
  /** Sends an emoji burst to everyone else in the call; the caller shows it at once. */
  reaction(channelId: Snowflake, emoji: string): Promise<void> {
    return api.request("POST", `/channels/${channelId}/voice/reaction`, { emoji });
  },
};
