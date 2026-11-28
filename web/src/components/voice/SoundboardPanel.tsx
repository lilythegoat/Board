import { useEffect, useRef, useState } from "react";
import type { Snowflake } from "@/api/types";
import { useAuth } from "@/stores/auth";
import { SOUNDBOARD_SOUNDS, sendSoundboard, soundboardLabel } from "@/voice/soundboard";
import type { SoundName } from "@/lib/sounds";
import { t as tr_ } from "@/i18n";
import s from "./CallFx.module.css";

/** The soundboard: the app's own short sounds, played to everyone in the call. */
export function SoundboardPanel({ channelId, onClose }: { channelId: Snowflake; onClose: () => void }) {
  const meId = useAuth((a) => a.me?.id);
  const [failed, setFailed] = useState(false);
  const [cooling, setCooling] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const play = (sound: SoundName) => {
    if (!meId || cooling) return;
    setFailed(false);
    // the server paces sounds too, so the buttons rest a few seconds after one
    setCooling(true);
    timer.current = setTimeout(() => setCooling(false), 3000);
    void sendSoundboard(channelId, sound, meId).then((ok) => {
      if (!ok) setFailed(true);
    });
  };
  return (
    <div className={s.panel} data-testid="soundboard-panel">
      <div className={s.panelHead}>
        <span className={s.panelTitle}>{tr_("board40.soundboard.title")}</span>
        <button type="button" className={s.panelClose} aria-label={tr_("board40.close")} onClick={onClose}>
          ✕
        </button>
      </div>
      <p className={s.hint}>{tr_("board40.soundboard.hint")}</p>
      <div className={s.soundGrid}>
        {SOUNDBOARD_SOUNDS.map((sound) => (
          <button key={sound} type="button" className={s.soundBtn} disabled={cooling || !meId} onClick={() => play(sound)} data-testid={`soundboard-${sound}`}>
            🔊 {soundboardLabel(sound)}
          </button>
        ))}
      </div>
      {failed ? <p className={s.error} role="alert">{tr_("board40.soundboard.failed")}</p> : null}
    </div>
  );
}
