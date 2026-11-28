import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { useCookieRain } from "@/stores/cookieRain";
import { useUI } from "@/stores/ui";
import type { Snowflake } from "@/api/types";
import s from "./CookieRain.module.css";

/** A Cookie rain drop in this channel: the first person to tap it wins. */
export function CookieRain({ channelId }: { channelId: Snowflake }) {
  const drop = useCookieRain((r) => r.drop);
  const claim = useCookieRain((r) => r.claim);
  const toast = useUI((u) => u.toast);
  const [, setNow] = useState(Date.now());

  useEffect(() => {
    void useCookieRain.getState().load(channelId).catch(() => undefined);
  }, [channelId]);

  // the countdown ticks once a second so an expired drop vanishes on its own
  useEffect(() => {
    if (!drop) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [drop]);

  if (!drop || drop.channel_id !== channelId) return null;
  const left = Math.max(0, Math.ceil((drop.expires_at - Date.now()) / 1000));
  if (left <= 0) return null;

  const take = async () => {
    try {
      const amount = await claim(drop.id);
      toast(t("cookies.rain.claimed", { amount }), "success");
    } catch {
      toast(t("cookies.rain.tooLate"), "error");
    }
  };

  return (
    <div className={s.rain}>
      <span className={s.emoji}>🍪</span>
      <span className={s.text}>{t("cookies.rain.title")}</span>
      <span className={s.timer}>{left}s</span>
      <button type="button" className={s.claim} onClick={() => void take()}>
        {t("cookies.rain.claim", { amount: drop.amount })}
      </button>
    </div>
  );
}
