import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { board40, type CookieTransaction } from "@/api/board40";
import { formatExact } from "@/lib/time";
import { useUsers } from "@/stores/users";
import s from "./CookieHistory.module.css";

/** The emoji for one kind of Cookie move. */
function kindEmoji(kind: string): string {
  switch (kind) {
    case "give":
    case "tip_sent":
      return "🍪";
    case "receive":
    case "tip_received":
    case "rain":
      return "🎁";
    case "daily":
    case "streak":
      return "🎉";
    case "shop":
    case "shop_deal":
      return "🛍️";
    case "boost":
      return "🚀";
    case "level_up":
      return "⭐";
    case "raffle_ticket":
      return "🎟️";
    case "raffle_win":
      return "🏆";
    case "goal_donate":
      return "🎯";
    default:
      return "🍪";
  }
}

/** An account's Cookie history: gives, receives, shop buys, bonuses and tips. */
export function CookieHistory() {
  const [rows, setRows] = useState<CookieTransaction[]>([]);
  const [loaded, setLoaded] = useState(false);
  const users = useUsers((u) => u.byId);

  useEffect(() => {
    let alive = true;
    board40
      .history()
      .then((r) => {
        if (alive) {
          setRows(r.transactions);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (alive) setLoaded(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!loaded) return null;
  if (rows.length === 0) return <div className={s.empty}>{t("cookies.history.empty")}</div>;

  return (
    <div>
      {rows.map((row) => {
        const other = row.counterparty_id ? users[row.counterparty_id]?.display_name : "";
        return (
          <div key={row.id} className={s.row}>
            <span className={s.emoji}>{kindEmoji(row.kind)}</span>
            <span className={s.label}>
              <span className={s.kind}>{t(`cookies.history.kind.${row.kind}`)}</span>
              {other ? <span className={s.other}>{other}</span> : null}
              {row.note ? <span className={s.other}>{row.note}</span> : null}
            </span>
            <span className={s.when}>{formatExact(row.created_at)}</span>
            <span className={row.amount >= 0 ? s.in : s.out}>
              {row.amount >= 0 ? `+${row.amount}` : row.amount} 🍪
            </span>
          </div>
        );
      })}
    </div>
  );
}
