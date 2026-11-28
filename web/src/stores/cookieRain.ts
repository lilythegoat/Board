import { create } from "zustand";
import { board40, type CookieRainDrop } from "@/api/board40";
import { useAuth } from "@/stores/auth";
import { useCookies } from "@/stores/cookies";
import type { Snowflake } from "@/api/types";

interface CookieRainStoreState {
  /** The drop showing in the open channel, once read; null when none. */
  drop: CookieRainDrop | null;
  /** Reads the channel's claimable drop; what the rain banner shows. */
  load: (channelId: Snowflake) => Promise<void>;
  /** A drop that arrived live on the gateway. */
  setDrop: (drop: CookieRainDrop) => void;
  /** A drop that was claimed live: clears it when it is the one showing. */
  claimed: (dropId: Snowflake, winnerId: Snowflake) => void;
  /** Claims the showing drop and keeps the balance in step. */
  claim: (dropId: Snowflake) => Promise<number>;
  clear: () => void;
}

export const useCookieRain = create<CookieRainStoreState>()((set, get) => ({
  drop: null,
  load: async (channelId) => {
    try {
      const r = await board40.rainActive(channelId);
      // a slow answer for a channel already left must not plant its drop
      if (r.drop && r.drop.channel_id === channelId) set({ drop: r.drop });
      else if (!r.drop) set((st) => (st.drop?.channel_id === channelId ? { drop: null } : st));
    } catch {
      // no drop to show is not an error worth surfacing
    }
  },
  setDrop: (drop) => set({ drop }),
  claimed: (dropId, winnerId) => {
    if (get().drop?.id !== dropId) return;
    set({ drop: null });
    // only the winner's balance moved
    if (winnerId && winnerId === useAuth.getState().me?.id) void useCookies.getState().load().catch(() => undefined);
  },
  claim: async (dropId) => {
    const r = await board40.claimRain(dropId);
    set({ drop: null });
    await useCookies.getState().load().catch(() => undefined);
    return r.amount;
  },
  clear: () => set({ drop: null }),
}));
