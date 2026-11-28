import { create } from "zustand";
import type { Snowflake } from "@/api/types";

/** One sound or reaction burst, on its way up and off a tile. */
export interface CallFxBurst {
  id: number;
  userId: Snowflake;
  kind: "sound" | "reaction";
  /** A sound's name, or the reaction's emoji. */
  label: string;
}

interface CallFxStore {
  bursts: CallFxBurst[];
  push: (b: Omit<CallFxBurst, "id">) => void;
}

let nextId = 1;
/** How long a burst stays on a tile. */
const BURST_MS = 2600;

/** The sound and reaction bursts showing in the call, by tile. */
export const useCallFx = create<CallFxStore>()((set) => ({
  bursts: [],
  push: (b) => {
    const id = nextId++;
    set((s) => ({ bursts: [...s.bursts.slice(-11), { ...b, id }] }));
    setTimeout(() => set((s) => ({ bursts: s.bursts.filter((x) => x.id !== id) })), BURST_MS);
  },
}));
