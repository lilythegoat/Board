// Hidden channels: channels of a server this account hides from its own
// channel list (components/sidebar/ServerSidebar). Kept in settings
// (stores/settings, hiddenChannels: server id -> channel ids), so they
// travel with the account like the DM list's pins do. Hiding never leaves,
// renames or deletes the channel: it still opens from a link, search, or a
// jump, and the channel that is open never hides itself. Show it again from
// Settings → Chat → Hidden channels, or from the channel's own menu while
// it is open.

/** The part of settings hiding reads: the whole Settings shape is not needed here. */
export interface HiddenSettings {
  hiddenChannels?: Record<string, string[]> | null;
}

const isId = (v: unknown): v is string => typeof v === "string" && /^\d+$/.test(v);

/** The channel ids hidden in a server, in the order they were hidden. */
export function hiddenChannelIds(settings: HiddenSettings, serverId: string): string[] {
  const list = settings.hiddenChannels?.[serverId];
  return Array.isArray(list) ? list.filter(isId) : [];
}

/** Whether a channel is hidden in its server. */
export function isHiddenChannel(settings: HiddenSettings, serverId: string, channelId: string): boolean {
  return hiddenChannelIds(settings, serverId).includes(channelId);
}

/**
 * The hiddenChannels value with a channel hidden or shown again in its
 * server: pass the result straight to settings.patch. A category cannot be
 * hidden, and showing a channel that was never hidden changes nothing.
 */
export function toggleHiddenChannel(settings: HiddenSettings, serverId: string, channelId: string): Record<string, string[]> {
  const out: Record<string, string[]> = { ...(settings.hiddenChannels ?? {}) };
  const list = hiddenChannelIds(settings, serverId);
  if (list.includes(channelId)) {
    const kept = list.filter((id) => id !== channelId);
    if (kept.length) out[serverId] = kept;
    else delete out[serverId];
    return out;
  }
  out[serverId] = [...list, channelId];
  return out;
}

/** Hidden channels as stored, read defensively: ids only. */
export function sanitizeHiddenChannels(x: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  for (const [serverId, ids] of Object.entries(x as Record<string, unknown>)) {
    if (!isId(serverId) || !Array.isArray(ids)) continue;
    const kept = ids.filter(isId);
    if (kept.length) out[serverId] = kept;
  }
  return out;
}
