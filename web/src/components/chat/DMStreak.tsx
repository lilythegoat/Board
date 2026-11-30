import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { useDMStreaks, type DMStreak } from "@/stores/dmStreaks";
import type { Snowflake } from "@/api/types";
import s from "./DMStreak.module.css";

// A 1:1 DM's streak, Xbox-style: a flame and the day count, with a week row
// of 7 day-checkmarks in a popover when the flame is tapped. A checkmark is
// a day both friends messaged; an empty circle is a day they did not, or a
// day that has not happened yet. The streak itself lives or dies on a
// 24-hour clock (store/streaks.go): the hourglass shows when 6 hours or
// less are left to keep it alive.

/** Whole hours left before a streak dies, from its expiry. */
function hoursLeft(streak: DMStreak): number {
  if (!streak.expires_at) return 24;
  return Math.max(0, Math.ceil((streak.expires_at - Date.now()) / 3600000));
}

/** Whether both friends have messaged today yet (UTC days). */
function exchangedToday(streak: DMStreak): boolean {
  return streak.last_day === new Date().toISOString().slice(0, 10);
}

function WeekRow({ streak }: { streak: DMStreak }) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className={s.week} aria-label={t("streaks.weekTitle")}>
      {streak.days.map((d) => {
        const letter = new Date(`${d.day}T12:00:00Z`).toLocaleDateString(undefined, { weekday: "narrow" });
        return (
          <span key={d.day} className={s.day} data-done={d.both || undefined} data-today={d.day === today || undefined} title={d.day}>
            <span className={s.mark} aria-hidden>{d.both ? "✓" : ""}</span>
            <span className={s.letter}>{letter}</span>
          </span>
        );
      })}
    </div>
  );
}

export function DMStreakFlame({ channelId, compact }: { channelId: Snowflake; compact?: boolean }) {
  const streak = useDMStreaks((st) => st.byId[channelId]);
  const [open, setOpen] = useState(false);

  // a header flame fetches its own streak; the DM list fetches all of them
  // once, and its rows only read
  useEffect(() => {
    if (compact) return;
    void useDMStreaks.getState().loadOne(channelId).catch(() => undefined);
  }, [channelId, compact]);

  if (!streak || streak.count <= 0) return null;
  const left = hoursLeft(streak);
  const atRisk = left <= 6;

  if (compact) {
    return (
      <span className={s.compact} title={t("streaks.dayStreak", { count: streak.count })}>
        <span aria-hidden>{atRisk ? "⏳" : "🔥"}</span> {streak.count}
      </span>
    );
  }

  return (
    <span className={s.wrap}>
      <button type="button" className={s.flame} onClick={() => setOpen((v) => !v)} aria-label={t("streaks.dayStreak", { count: streak.count })} aria-expanded={open} title={t("streaks.dayStreak", { count: streak.count })}>
        <span aria-hidden>{atRisk ? "⏳" : "🔥"}</span> {streak.count}
      </button>
      {open ? (
        <>
          <span className={s.backdrop} onClick={() => setOpen(false)} aria-hidden />
          <span className={s.pop} role="dialog" aria-label={t("streaks.dayStreak", { count: streak.count })}>
            <span className={s.popTitle}><span aria-hidden>🔥</span> {t("streaks.dayStreak", { count: streak.count })}</span>
            <span className={s.weekTitle}>{t("streaks.weekTitle")}</span>
            <WeekRow streak={streak} />
            <span className={s.foot}>
              {exchangedToday(streak) ? (
                t("streaks.doneToday")
              ) : (
                <>
                  <span aria-hidden>⏳</span> {t("streaks.keepAlive")} · {t("streaks.hoursLeft", { hours: left })}
                </>
              )}
            </span>
          </span>
        </>
      ) : null}
    </span>
  );
}
