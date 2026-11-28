import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { board40Servers, type ServerInsights } from "@/api/board40servers";
import { Avatar } from "@/components/common/Avatar";
import { LoadError } from "@/components/common/LoadError";
import { Spinner } from "@/components/common/Spinner";
import { t } from "@/i18n";
import { formatDateDivider } from "@/lib/time";
import { displayName, useUsers } from "@/stores/users";
import { useServers } from "@/stores/servers";
import s from "./ServerInsightsPage.module.css";

/** One row of day bars: each bar's height is its share of the busiest day. */
function DayBars({ days, label }: { days: { day: number; count: number }[]; label: string }) {
  const max = Math.max(1, ...days.map((d) => d.count));
  const first = days[0]?.day ?? 0;
  const last = days[days.length - 1]?.day ?? 0;

  return (
    <div className={s.section}>
      <h2 className={s.sectionTitle}>{label}</h2>
      {days.every((d) => d.count === 0) ? (
        <p className={s.empty}>{t("board40.insights.noData")}</p>
      ) : (
        <>
          <div className={s.bars} role="img" aria-label={label}>
            {days.map((d) => (
              <div
                key={d.day}
                className={s.bar}
                style={{ height: `${Math.max(2, (d.count / max) * 100)}%` }}
                title={`${formatDateDivider(d.day)}: ${d.count}`}
              />
            ))}
          </div>
          <div className={s.barLabels}>
            <span>{first ? formatDateDivider(first) : ""}</span>
            <span>{last ? formatDateDivider(last) : ""}</span>
          </div>
        </>
      )}
    </div>
  );
}

export default function ServerInsightsPage() {
  const { serverId } = useParams();
  const server = useServers((x) => (serverId ? x.byId[serverId]?.server : undefined));
  const users = useUsers((u) => u.byId);

  const [days, setDays] = useState(30);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<ServerInsights | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!serverId) return;

    let alive = true;
    setFailed(false);
    setData(null);

    board40Servers
      .insights(serverId, days)
      .then((r) => {
        if (!alive) return;
        useUsers.getState().upsert(r.users);
        setData(r);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });

    return () => {
      alive = false;
    };
  }, [serverId, days, tick]);

  if (!serverId) return null;

  return (
    <div className={s.page}>
      <Link className={s.back} to={`/channels/${serverId}`}>
        ← {server?.name ?? t("board40.insights.back")}
      </Link>

      <h1 className={s.title}>{t("board40.insights.title")}</h1>
      {server ? <p className={s.sub}>{server.name}</p> : null}

      <div className={s.range} role="group" aria-label={t("board40.insights.range")}>
        {[7, 30].map((d) => (
          <button key={d} type="button" className={s.rangeBtn} data-on={days === d ? "" : undefined} onClick={() => setDays(d)}>
            {t("board40.insights.days", { count: d })}
          </button>
        ))}
      </div>

      {failed ? (
        <LoadError message={t("board40.insights.failed")} onRetry={() => setTick((n) => n + 1)} />
      ) : null}
      {!data && !failed ? <Spinner label={t("chat.pins.loading")} /> : null}

      {data ? (
        <>
          <div className={s.cards}>
            <div className={s.card}>
              <div className={s.cardNumber}>{data.member_count}</div>
              <div className={s.cardLabel}>{t("board40.insights.members")}</div>
            </div>
            <div className={s.card}>
              <div className={s.cardNumber}>{data.joined_per_day.reduce((a, d) => a + d.count, 0)}</div>
              <div className={s.cardLabel}>{t("board40.insights.joinedIn", { count: days })}</div>
            </div>
            <div className={s.card}>
              <div className={s.cardNumber}>{data.messages_per_day.reduce((a, d) => a + d.count, 0)}</div>
              <div className={s.cardLabel}>{t("board40.insights.messagesIn", { count: days })}</div>
            </div>
          </div>

          <DayBars days={data.joined_per_day} label={t("board40.insights.memberGrowth")} />
          <DayBars days={data.messages_per_day} label={t("board40.insights.messageCounts")} />

          <div className={s.section}>
            <h2 className={s.sectionTitle}>{t("board40.insights.topChannels")}</h2>
            {data.top_channels.length === 0 ? (
              <p className={s.empty}>{t("board40.insights.noData")}</p>
            ) : (
              data.top_channels.map((c, i) => (
                <div key={c.channel_id} className={s.row}>
                  <span className={s.rank}>{i + 1}</span>
                  <span className={s.rowName}>#{c.name}</span>
                  <span className={s.rowCount}>{c.count}</span>
                </div>
              ))
            )}
          </div>

          <div className={s.section}>
            <h2 className={s.sectionTitle}>{t("board40.insights.topMembers")}</h2>
            {data.top_members.length === 0 ? (
              <p className={s.empty}>{t("board40.insights.noData")}</p>
            ) : (
              data.top_members.map((m, i) => (
                <div key={m.user_id} className={s.row}>
                  <span className={s.rank}>{i + 1}</span>
                  <Avatar id={m.user_id} avatarId={users[m.user_id]?.avatar_id ?? null} name={displayName(users[m.user_id])} size={28} />
                  <span className={s.rowName}>{displayName(users[m.user_id])}</span>
                  <span className={s.rowCount}>{m.count}</span>
                </div>
              ))
            )}
          </div>
        </>
      ) : null}
    </div>
  );
}
