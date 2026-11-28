import { useSettings } from "@/stores/settings";
import { useVoice } from "@/stores/voice";
import { AUDIBLE_LEVEL } from "./speaking";

/**
 * Away timeout: a call this device leaves on its own, after minutes with
 * no voice and no input. The setting is settings.voice.afkTimeoutMin
 * (stores/settings.ts), 0 for never. Only the device leaves; the call goes
 * on without it, and joining again starts the count over.
 */

/** The timeouts the settings page offers, in minutes; 0 never leaves. */
export const AFK_TIMEOUTS: readonly number[] = [0, 5, 15, 30, 60];

/** How often the count is checked. */
const CHECK_MS = 15_000;

let installed = false;
let onAfk: (() => void) | null = null;
let active = false;
let timer: ReturnType<typeof setInterval> | null = null;
let lastInput = 0;
let lastVoice = 0;

/** Any touch, press or scroll counts as being here. */
function noteInput(): void {
  lastInput = Date.now();
}

/**
 * Starts watching for away-ness once. `cb` runs when the timeout is reached;
 * it leaves the call (voice/session.ts).
 */
export function installAfk(cb: () => void): void {
  if (installed) return;
  installed = true;
  onAfk = cb;
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(type, noteInput, { passive: true });
  // the call's own level: only sound loud enough to send counts as talking
  useVoice.subscribe((st) => {
    if (st.level >= AUDIBLE_LEVEL) lastVoice = Date.now();
  });
}

/**
 * Whether a call is going that could go away: the count runs only then, and
 * starts over whenever a call begins.
 */
export function setAfkActive(on: boolean): void {
  active = on;
  lastInput = Date.now();
  lastVoice = Date.now();
  if (on && !timer) timer = setInterval(check, CHECK_MS);
  if (!on && timer) {
    clearInterval(timer);
    timer = null;
  }
}

function check(): void {
  if (!active) return;
  const mins = useSettings.getState().settings.voice.afkTimeoutMin;
  if (typeof mins !== "number" || mins <= 0) return;
  const ms = mins * 60 * 1000;
  const now = Date.now();
  if (now - lastInput < ms || now - lastVoice < ms) return;
  // the timeout fired: stop watching, so a slow leave cannot fire it twice
  setAfkActive(false);
  onAfk?.();
}
