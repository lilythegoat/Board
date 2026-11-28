import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { board40, type ServerGoal } from "@/api/board40";
import { promptText } from "@/components/modals/PromptModal";
import { useAuth } from "@/stores/auth";
import { useCookies } from "@/stores/cookies";
import { useServers } from "@/stores/servers";
import { useUI } from "@/stores/ui";
import type { Snowflake } from "@/api/types";
import s from "./ServerCookieGoal.module.css";

/** A server's Cookie goal: the owner sets it, members donate toward it, and the bar shows how far it has got. */
export function ServerCookieGoal({ serverId }: { serverId: Snowflake }) {
  const [goal, setGoal] = useState<ServerGoal | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const me = useAuth((a) => a.me);
  const server = useServers((x) => x.byId[serverId]?.server);
  const toast = useUI((u) => u.toast);

  const load = async () => {
    try {
      const r = await board40.goal(serverId);
      setGoal(r.goal);
    } catch {
      // no goal to show is not an error worth surfacing
    } finally {
      setLoaded(true);
    }
  };

  useEffect(() => {
    void load();
  }, [serverId]);

  if (!loaded || !server) return null;
  const isOwner = !!me && server.owner_id === me.id;
  // members only see a goal that exists; the owner also sees the empty state, so they can set one
  if (!goal && !isOwner) return null;

  const set = async () => {
    const raw = await promptText(t("cookies.goal.setGoal"), {
      label: t("cookies.goal.targetLabel"),
      initial: "1000",
      placeholder: "1000",
      maxLength: 7,
      hint: t("cookies.goal.targetHint"),
    }, t("cookies.goal.setGoal"));
    if (raw === null) return;
    const target = Number.parseInt(raw.trim(), 10);
    if (!Number.isInteger(target) || target < 100 || target > 1000000) {
      toast(t("cookies.goal.targetInvalid"), "error");
      return;
    }
    setBusy(true);
    try {
      const r = await board40.setGoal(serverId, target);
      setGoal(r.goal);
      toast(t("cookies.goal.set"), "success");
    } catch {
      toast(t("cookies.goal.setFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const donate = async () => {
    if (!goal) return;
    const raw = await promptText(t("cookies.goal.donate"), {
      label: t("cookies.goal.donateLabel"),
      initial: "50",
      placeholder: "50",
      maxLength: 5,
      hint: t("cookies.goal.donateHint"),
    }, t("cookies.goal.donate"));
    if (raw === null) return;
    const amount = Number.parseInt(raw.trim(), 10);
    if (!Number.isInteger(amount) || amount < 1 || amount > 10000) {
      toast(t("cookies.goal.donateInvalid"), "error");
      return;
    }
    setBusy(true);
    try {
      const r = await board40.donateGoal(serverId, amount);
      setGoal(r.goal);
      await useCookies.getState().load().catch(() => undefined);
      toast(t("cookies.goal.donated", { amount }), "success");
    } catch (err) {
      toast(err instanceof Error && err.message.includes("not_enough_cookies") ? t("cookies.goal.notEnough") : t("cookies.goal.donateFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  if (!goal) {
    return (
      <div className={s.card}>
        <span className={s.emoji}>🎯</span>
        <span className={s.text}>{t("cookies.goal.noGoalOwner")}</span>
        <button type="button" className={s.action} disabled={busy} onClick={() => void set()}>
          {t("cookies.goal.setGoal")}
        </button>
      </div>
    );
  }

  const pct = Math.min(100, Math.round((goal.raised / Math.max(1, goal.target)) * 100));
  const done = goal.completed_at !== 0;

  return (
    <div className={s.card}>
      <span className={s.emoji}>🎯</span>
      <span className={s.text}>
        <span className={s.title}>{done ? t("cookies.goal.completed") : t("cookies.goal.title")}</span>
        <span className={s.progress}>
          {t("cookies.goal.raised", { raised: goal.raised, target: goal.target })}
          {goal.donors > 0 ? ` · ${t("cookies.goal.donors", { count: goal.donors })}` : ""}
        </span>
        <span className={s.bar}>
          <span className={s.fill} style={{ width: `${pct}%` }} />
        </span>
      </span>
      {!done ? (
        <button type="button" className={s.action} disabled={busy} onClick={() => void donate()}>
          {t("cookies.goal.donate")}
        </button>
      ) : null}
      {isOwner ? (
        <button type="button" className={s.ghost} disabled={busy} onClick={() => void set()}>
          {t("cookies.goal.setGoal")}
        </button>
      ) : null}
    </div>
  );
}
