import { create } from "zustand";
import { dmStreaks, type DMStreak } from "@/api/dmStreaks";
import type { Snowflake } from "@/api/types";

// The DM streaks: a flame, a number and a week row per 1:1 DM. The list
// arrives once per sign-in (the DM list's flames); one DM's streak arrives
// when its chat opens, and live "dm_streak" events keep it current.
interface DMStreaksState {
  byId: Record<Snowflake, DMStreak>;
  loaded: boolean;
  load: () => Promise<void>;
  loadOne: (channelId: Snowflake) => Promise<void>;
  set: (streak: DMStreak) => void;
  clear: () => void;
}

export const useDMStreaks = create<DMStreaksState>()((set, get) => ({
  byId: {},
  loaded: false,

  load: async () => {
    if (get().loaded) return;
    const byId = await dmStreaks.list();
    set({ byId, loaded: true });
  },

  loadOne: async (channelId) => {
    const streak = await dmStreaks.get(channelId);
    set((s) => ({ byId: { ...s.byId, [channelId]: streak } }));
  },

  set: (streak) => set((s) => ({ byId: { ...s.byId, [streak.channel_id]: streak } })),

  clear: () => set({ byId: {}, loaded: false }),
}));
