import { callFx } from "@/api/callFx";
import type { Snowflake } from "@/api/types";
import { t as tr_ } from "@/i18n";
import { playSound, type SoundName } from "@/lib/sounds";
import { useCallFx } from "@/stores/callFx";

/**
 * The soundboard: the app's own short sounds (lib/sounds.ts, lib/soundPacks.ts),
 * played to everyone in the call. The call tones are left out: a ring or a
 * dialling tone would say someone is calling.
 */
export const SOUNDBOARD_SOUNDS: readonly SoundName[] = ["message", "mention", "friend", "join", "leave", "mute", "unmute", "deafen", "undeafen", "shareStart", "shareStop"];

/** Whether a sound is one the soundboard plays. */
export function isSoundboardSound(s: string): s is SoundName {
  return (SOUNDBOARD_SOUNDS as readonly string[]).includes(s);
}

/** A soundboard sound's name, in words. */
export function soundboardLabel(name: SoundName): string {
  return tr_(`board40.soundboard.sound.${name}`);
}

/**
 * Plays a sound to everyone in the call: the server tells the rest of the
 * call, and this device plays it itself once that answers. Each listener
 * hears it through their own sound pack, volume and switched-off list.
 * Resolves false when the server refused it.
 */
export async function sendSoundboard(channelId: Snowflake, sound: SoundName, userId: Snowflake): Promise<boolean> {
  try {
    await callFx.soundboard(channelId, sound);
  } catch {
    return false;
  }
  void playSound(sound);
  useCallFx.getState().push({ userId, kind: "sound", label: soundboardLabel(sound) });
  return true;
}
