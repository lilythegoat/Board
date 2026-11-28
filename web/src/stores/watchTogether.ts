import { create } from "zustand";
import { watchApi, type WatchQueueState } from "@/api/watch";
import type { Snowflake } from "@/api/types";

interface WatchTogetherStore extends WatchQueueState {
  channelId: Snowflake | null;
  loaded: boolean;
  /** Reads a call's queue; a later call for another channel wins. */
  load: (channelId: Snowflake) => void;
  /** A queue as the server just sent it, for this call only. */
  applyEvent: (channelId: Snowflake, state: WatchQueueState) => void;
  clear: () => void;
}

/** The watch-together queue of the call in front of you. */
export const useWatchTogether = create<WatchTogetherStore>()((set, get) => ({
  channelId: null,
  queue: [],
  current: null,
  loaded: false,
  load: (channelId) => {
    set({ channelId, queue: [], current: null, loaded: false });
    void watchApi
      .get(channelId)
      .then((s) => {
        if (get().channelId === channelId) set({ ...s, loaded: true });
      })
      .catch(() => {
        if (get().channelId === channelId) set({ loaded: true });
      });
  },
  applyEvent: (channelId, state) => {
    if (get().channelId === channelId) set({ ...state });
  },
  clear: () => set({ channelId: null, queue: [], current: null, loaded: false }),
}));
