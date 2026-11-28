import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { board40, type RaffleState } from "@/api/board40";
import { formatExact } from "@/lib/time";
import { useAuth } from "@/stores/auth";
import { useCookies } from "@/stores/cookies";
import { useUI } from "@/stores/ui";
import { useUsers } from "@/stores/users";
import s from "./CookieRaffle.module.css";

/** The Cookie raffle: buy tickets with Cookies, and one ticket holder takes the whole pot. */
export function CookieRaffle() {
  const [state, setState] = useState<RaffleState | null>(null);
  const [busy, setBusy] = useState(false);
  const cookies = useCookies((c) => c.cookies);
  const me = useAuth((a) => a.me);
  const toast = useUI((u) => u.toast);
  const users = useUsers((u) => u.byId);

  const load = async () => {
    try {
      setState(await board40.raffleCurrent());
    } catch {
      // no raffle to show is not an error worth surfacing
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const buy = async (count: number) => {
    const raffle = state?.raffle;
    if (!raffle || busy) return;
    setBusy(true);
    try {
      await board40.buyRaffleTickets(raffle.id, count);
      await useCookies.getState().load().catch(() => undefined);
      await load();
      toast(t("cookies.raffle.bought", { count }), "success");
    } catch {
      toast(t("cookies.raffle.buyFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    setBusy(true);
    try {
      await board40.createRaffle();
      await load();
    } catch {
      toast(t("cookies.raffle.createFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const draw = async () => {
    const raffle = state?.raffle;
    if (!raffle || busy) return;
    setBusy(true);
    try {
      await board40.drawRaffle(raffle.id);
      await load();
      toast(t("cookies.raffle.drawn"), "success");
    } catch {
      toast(t("cookies.raffle.drawFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const raffle = state?.raffle ?? null;
  if (!raffle) {
    return (
      <div className={s.card}>
        <span className={s.emoji}>🎟️</span>
        <span className={s.text}>{t("cookies.raffle.noRaffle")}</span>
        <button type="button" className={s.action} disabled={busy} onClick={() => void create()}>
          {t("cookies.raffle.create")}
        </button>
      </div>
    );
  }

  const ended = Date.now() >= raffle.ends_at;
  const winnerName = raffle.winner_id ? users[raffle.winner_id]?.display_name ?? "" : "";
  const isWinner = me && raffle.winner_id === me.id;
  const ticketCost = raffle.ticket_price;

  return (
    <div className={s.card}>
      <span className={s.emoji}>🎟️</span>
      <span className={s.text}>
        <span className={s.pot}>🍪 {raffle.pot}</span>
        <span className={s.sub}>
          {raffle.status === "drawn"
            ? raffle.winner_id
              ? t("cookies.raffle.winner", { name: isWinner ? t("cookies.raffle.you") : winnerName, pot: raffle.pot })
              : t("cookies.raffle.noWinner")
            : `${t("cookies.raffle.ticketPrice", { price: ticketCost })} · ${t("cookies.raffle.myTickets", { count: state?.my_tickets ?? 0 })} · ${t("cookies.raffle.ends", { date: formatExact(raffle.ends_at) })}`}
        </span>
      </span>
      {raffle.status === "open" && !ended ? (
        <>
          <button type="button" className={s.action} disabled={busy || (cookies !== null && cookies.balance < ticketCost)} onClick={() => void buy(1)}>
            {t("cookies.raffle.buyOne")}
          </button>
          <button type="button" className={s.action} disabled={busy || (cookies !== null && cookies.balance < ticketCost * 5)} onClick={() => void buy(5)}>
            {t("cookies.raffle.buyFive")}
          </button>
        </>
      ) : null}
      {raffle.status === "open" && ended ? (
        <button type="button" className={s.action} disabled={busy} onClick={() => void draw()}>
          {t("cookies.raffle.draw")}
        </button>
      ) : null}
      {raffle.status === "drawn" ? (
        <button type="button" className={s.action} disabled={busy} onClick={() => void create()}>
          {t("cookies.raffle.create")}
        </button>
      ) : null}
    </div>
  );
}
