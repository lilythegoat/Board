import { useEffect, useState } from "react";

import { ApiError } from "@/api/client";
import { board40Servers, type RulesAcceptanceList } from "@/api/board40servers";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { Spinner } from "@/components/common/Spinner";
import { t } from "@/i18n";
import { P } from "@/lib/perms";
import { formatDateDivider } from "@/lib/time";
import { canI, useServers } from "@/stores/servers";
import { displayName, useUsers } from "@/stores/users";
import { useUI } from "@/stores/ui";
import st from "@/components/settings/Settings.module.css";
import s from "./RulesAcceptance.module.css";

/**
 * A server's rules, accepted: whoever manages the server sees how many
 * members accepted and who has not, and every other member sees one button
 * to say they read them. Acceptance is recorded once per member; accepting
 * again moves the time. A server with no rules has nothing to accept.
 */
export function RulesAcceptance({ serverId }: { serverId: string }) {
  const entry = useServers((x) => x.byId[serverId]);
  const server = entry?.server;
  const users = useUsers((u) => u.byId);
  const toast = useUI((u) => u.toast);

  const manager = canI(entry, P.MANAGE_SERVER);

  const [mine, setMine] = useState<{ accepted: boolean; accepted_at: number } | null>(null);
  const [list, setList] = useState<RulesAcceptanceList | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;

    if (manager) {
      board40Servers
        .rulesAcceptanceMembers(serverId)
        .then((r) => {
          if (!alive) return;
          useUsers.getState().upsert(r.users);
          setList(r);
        })
        .catch(() => undefined);
    } else {
      board40Servers
        .rulesAcceptance(serverId)
        .then((r) => {
          if (alive) setMine(r);
        })
        .catch(() => undefined);
    }

    return () => {
      alive = false;
    };
  }, [serverId, manager]);

  if (!server) return null;

  const accept = async () => {
    setBusy(true);
    try {
      const r = await board40Servers.acceptRules(serverId);
      setMine(r);
      toast(t("board40.rulesAccept.accepted"), "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : t("board40.rulesAccept.failed"), "error");
    } finally {
      setBusy(false);
    }
  };

  if (manager) {
    if (!list) return <Spinner label={t("chat.pins.loading")} />;

    return (
      <div className={s.wrap}>
        <p className={st.hint} style={{ margin: 0 }}>
          {t("board40.rulesAccept.counts", { accepted: list.accepted, total: list.total })}
        </p>
        {list.rows.map((row) => (
          <div key={row.user_id} className={s.row}>
            <Avatar id={row.user_id} avatarId={users[row.user_id]?.avatar_id ?? null} name={displayName(users[row.user_id])} size={28} />
            <span className={s.name}>{displayName(users[row.user_id])}</span>
            <span className={s.when}>{row.accepted_at ? formatDateDivider(row.accepted_at) : t("board40.rulesAccept.notYet")}</span>
          </div>
        ))}
      </div>
    );
  }

  if (!mine) return <Spinner label={t("chat.pins.loading")} />;

  return (
    <div className={s.wrap}>
      {mine.accepted ? (
        <p className={st.hint} style={{ margin: 0 }}>
          {t("board40.rulesAccept.acceptedOn", { date: formatDateDivider(mine.accepted_at) })}
        </p>
      ) : (
        <Button variant="primary" loading={busy} onClick={() => void accept()}>
          {t("board40.rulesAccept.accept")}
        </Button>
      )}
    </div>
  );
}
