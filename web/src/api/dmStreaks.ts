import { api } from "./client";
import type { Snowflake } from "./types";

// A 1:1 DM's streak, as the server sends it (store/streaks.go): the count in
// days, the last day both friends messaged, when it dies without another
// message, and the 7-day checkmark row.
export interface StreakDay {
  day: string;
  both: boolean;
}

export interface DMStreak {
  channel_id: Snowflake;
  count: number;
  last_day: string;
  expires_at: number;
  days: StreakDay[];
  milestone?: number;
  badge_granted?: boolean;
}

export const dmStreaks = {
  list: () => api.request<Record<Snowflake, DMStreak>>("GET", "/dm-streaks"),
  get: (channelId: Snowflake) => api.request<DMStreak>("GET", `/dm-streaks/${channelId}`),
};
