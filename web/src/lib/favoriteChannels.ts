// Favourite channels: the channels of a server pinned to a "Favourites"
// section at the top of its channel list (components/sidebar/ServerSidebar).
// Kept in settings (stores/settings, favouriteChannels: server id -> channel
// ids), so they travel with the account like the DM list's pins do, and a
// favourite is a shortcut only: favouriting never moves, renames or deletes
// the channel itself, and one that is deleted or that this account can no
// longer see simply drops out of the section.

import type { Channel } from "@/api/types";

/** The part of settings favourites read: the whole Settings shape is not needed here. */
export interface FavoriteSettings {
  favoriteChannels?: Record<string, string[]> | null;
}

/** How many favourites a server keeps; past this the oldest drop off. */
export const MAX_FAVORITE_CHANNELS = 100;
/** How many servers may carry favourites at all. */
export const MAX_FAVORITE_SERVERS = 50;

const isId = (v: unknown): v is string => typeof v === "string" && /^\d+$/.test(v);

/** The channel ids favourited in a server, in the order they were starred. */
export function favoriteChannelIds(settings: FavoriteSettings, serverId: string): string[] {
  const list = settings.favoriteChannels?.[serverId];
  return Array.isArray(list) ? list.filter(isId) : [];
}

/** Whether a channel is favourited in its server. */
export function isFavoriteChannel(settings: FavoriteSettings, serverId: string, channelId: string): boolean {
  return favoriteChannelIds(settings, serverId).includes(channelId);
}

/**
 * The favouriteChannels value with a channel starred or unstarred in its
 * server: pass the result straight to settings.patch. A favourite of a
 * channel that is not a channel (a category) is refused, and a server past
 * its cap keeps its newest favourites.
 */
export function toggleFavoriteChannel(settings: FavoriteSettings, serverId: string, channelId: string): Record<string, string[]> {
  const out: Record<string, string[]> = { ...(settings.favoriteChannels ?? {}) };
  const list = favoriteChannelIds(settings, serverId);
  if (list.includes(channelId)) {
    const kept = list.filter((id) => id !== channelId);
    if (kept.length) out[serverId] = kept;
    else delete out[serverId];
    return out;
  }
  out[serverId] = [...list, channelId].slice(-MAX_FAVORITE_CHANNELS);
  // a server past the cap, or a new server past the count of servers, drops
  // its oldest favourites rather than refusing the star
  const servers = Object.keys(out);
  if (servers.length > MAX_FAVORITE_SERVERS) {
    for (const id of servers.slice(0, servers.length - MAX_FAVORITE_SERVERS)) delete out[id];
  }
  return out;
}

/**
 * A server's favourited channels, in the order they were starred, leaving
 * out categories and channels this device does not hold (deleted, or hidden
 * from this account). The sidebar shows these at the top and leaves them out
 * of their usual place.
 */
export function selectFavoriteChannels(byId: Record<string, Channel>, serverId: string, ids: string[]): Channel[] {
  const out: Channel[] = [];
  for (const id of ids) {
    const ch = byId[id];
    if (ch && ch.server_id === serverId && ch.type !== "category") out.push(ch);
  }
  return out;
}

/** Favourites as stored, read defensively: ids only, capped per server. */
export function sanitizeFavoriteChannels(x: unknown): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!x || typeof x !== "object" || Array.isArray(x)) return out;
  for (const [serverId, ids] of Object.entries(x as Record<string, unknown>).slice(0, MAX_FAVORITE_SERVERS)) {
    if (!isId(serverId) || !Array.isArray(ids)) continue;
    const kept = ids.filter(isId).slice(-MAX_FAVORITE_CHANNELS);
    if (kept.length) out[serverId] = kept;
  }
  return out;
}
