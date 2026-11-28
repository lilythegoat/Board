import { useCallFx } from "@/stores/callFx";
import type { Snowflake } from "@/api/types";
import s from "./CallFx.module.css";

/** The sound and reaction bursts on one person's tile, floating up and gone in a few seconds. */
export function CallFxBursts({ userId }: { userId: Snowflake }) {
  const bursts = useCallFx((v) => v.bursts);
  const mine = bursts.filter((b) => b.userId === userId);
  if (mine.length === 0) return null;
  return (
    <div className={s.bursts} aria-hidden="true">
      {mine.map((b) => (
        <span key={b.id} className={s.burst} data-kind={b.kind}>
          {b.kind === "reaction" ? b.label : `🔊 ${b.label}`}
        </span>
      ))}
    </div>
  );
}
