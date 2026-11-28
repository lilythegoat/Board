import { useEffect, useRef, useState } from "react";
import type { Snowflake } from "@/api/types";
import { useAuth } from "@/stores/auth";
import { CALL_REACTIONS, sendCallReaction } from "@/voice/callReactions";
import { t as tr_ } from "@/i18n";
import s from "./CallFx.module.css";

/** A row of emoji to burst onto the call, seen by everyone in it. */
export function CallReactionBar({ channelId, onClose }: { channelId: Snowflake; onClose: () => void }) {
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
  const send = (emoji: string) => {
    if (!meId || cooling) return;
    setFailed(false);
    // a burst a second and a half apart, so a call cannot be filled with them
    setCooling(true);
    timer.current = setTimeout(() => setCooling(false), 1500);
    void sendCallReaction(channelId, emoji, meId).then((ok) => {
      if (!ok) setFailed(true);
    });
  };
  return (
    <div className={s.panel} data-testid="call-reactions-panel">
      <div className={s.panelHead}>
        <span className={s.panelTitle}>{tr_("board40.reactions.title")}</span>
        <button type="button" className={s.panelClose} aria-label={tr_("board40.close")} onClick={onClose}>
          ✕
        </button>
      </div>
      <p className={s.hint}>{tr_("board40.reactions.hint")}</p>
      <div className={s.reactionRow}>
        {CALL_REACTIONS.map((emoji) => (
          <button key={emoji} type="button" className={s.reactBtn} aria-label={emoji} disabled={cooling || !meId} onClick={() => send(emoji)} data-testid={`call-reaction-${emoji}`}>
            {emoji}
          </button>
        ))}
      </div>
      {failed ? <p className={s.error} role="alert">{tr_("board40.reactions.failed")}</p> : null}
    </div>
  );
}
