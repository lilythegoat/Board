/**
 * Jump to date: pick a day in the channel header and land on the first
 * message sent on or after it.
 *
 * How it works, without a new endpoint: a day becomes a snowflake — the id
 * of the first message that could be sent at local midnight that day — and
 * the messages list is loaded around it, which the server answers by id
 * comparison alone. Then the first loaded message at or after that id is
 * jumped to, so the list scrolls to it and highlights it. When nothing was
 * sent on or after that day, the list goes back to the present and says so.
 */

import { CalendarDays } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { Channel } from "@/api/types";
import { Tooltip } from "@/components/common/Tooltip";
import { t } from "@/i18n";
import { compareIds } from "@/lib/ids";
import { snowflakeForDate } from "@/lib/snowflake";
import { useMessages } from "@/stores/messages";
import { useUI } from "@/stores/ui";

import s from "./Chat.module.css";
import j from "./JumpToDate.module.css";

/** The header button and its date picker, for one channel. */
export function JumpToDate({ channel }: { channel: Channel }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLSpanElement>(null);

  // Tapping anywhere else, or Escape, puts the picker away.
  useEffect(() => {
    if (!open) return;

    const onDown = (e: PointerEvent) => {
      if (!panelRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open ]);

  const today = new Date();
  const max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

  const jump = async () => {
    if (!value || busy) return;

    const [year, month, day] = value.split("-").map(Number);
    if (!year || !month || !day) return;

    setBusy(true);
    try {
      const target = snowflakeForDate(year, month, day);
      await useMessages.getState().loadAround(channel.id, target);

      const ids = useMessages.getState().channels[channel.id]?.ids ?? [];
      const first = ids.find((id) => compareIds(id, target) >= 0);

      if (first) {
        useUI.getState().setJumpTo({ channelId: channel.id, messageId: first });
      } else {
        useMessages.getState().returnToPresent(channel.id);
        useUI.getState().toast(t("board40.jumpToDate.noneOnOrAfter"), "error");
      }
      setOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className={j.wrap} ref={panelRef}>
      <Tooltip text={t("board40.jumpToDate.jumpToDate")} side="bottom">
        <button
          type="button"
          className={s.hBtn}
          data-on={open || undefined}
          aria-label={t("board40.jumpToDate.jumpToDate")}
          aria-expanded={open}
          data-testid="jump-to-date"
          onClick={() => setOpen((v) => !v)}
        >
          <CalendarDays size={22} />
        </button>
      </Tooltip>

      {open ? (
        <span className={j.panel} role="dialog" aria-label={t("board40.jumpToDate.jumpToDate")}>
          <label className={j.label} htmlFor="jump-to-date-input">
            {t("board40.jumpToDate.pickADay")}
          </label>
          <span className={j.row}>
            <input
              id="jump-to-date-input"
              type="date"
              className={j.input}
              value={value}
              min="2026-01-01"
              max={max}
              onChange={(e) => setValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void jump();
              }}
            />
            <button type="button" className={j.go} disabled={!value || busy} onClick={() => void jump()}>
              {t("board40.jumpToDate.jump")}
            </button>
          </span>
        </span>
      ) : null}
    </span>
  );
}
