import { useEffect, useState } from "react";

import { ApiError } from "@/api/client";
import { board40Servers } from "@/api/board40servers";
import { Button } from "@/components/common/Button";
import { Field, TextArea } from "@/components/common/TextInput";
import { Spinner } from "@/components/common/Spinner";
import { t } from "@/i18n";
import { P } from "@/lib/perms";
import { formatFull } from "@/lib/time";
import { canI, useServers } from "@/stores/servers";
import { displayName, useUsers } from "@/stores/users";
import { useUI } from "@/stores/ui";
import s from "./Members.module.css";

/**
 * A moderator's private note on one member, in Mod View: what the
 * moderators need to remember about them, and who wrote it last. Only
 * moderators ever see it — members cannot read each other's notes.
 */
export function MemberNotes({ serverId, userId }: { serverId: string; userId: string }) {
  const entry = useServers((x) => x.byId[serverId]);
  const users = useUsers((u) => u.byId);
  const toast = useUI((u) => u.toast);

  const [loaded, setLoaded] = useState<{ text: string; author_id: string; updated_at: number } | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);

  const maySee = canI(entry, P.KICK_MEMBERS) || canI(entry, P.BAN_MEMBERS) || canI(entry, P.MANAGE_SERVER);

  useEffect(() => {
    if (!maySee) return;

    let alive = true;

    board40Servers
      .memberNote(serverId, userId)
      .then((r) => {
        if (!alive) return;
        setLoaded({ text: r.text, author_id: r.author_id, updated_at: r.updated_at });
        setText(r.text);
      })
      .catch(() => undefined);

    return () => {
      alive = false;
    };
  }, [serverId, userId, maySee]);

  if (!maySee) return null;
  if (loaded === null) return <Spinner label={t("chat.pins.loading")} />;

  const dirty = text !== loaded.text;

  const save = async () => {
    setBusy(true);
    try {
      const r = await board40Servers.setMemberNote(serverId, userId, text.trim());
      setLoaded({ text: r.text, author_id: r.author_id, updated_at: r.updated_at });
      setText(r.text);
      toast(t("board40.notes.saved"), "success");
    } catch (err) {
      toast(err instanceof ApiError ? err.message : t("board40.notes.failed"), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.block}>
      <h3 className={s.blockHead}>{t("board40.notes.title")}</h3>
      <Field label={t("board40.notes.label")} hint={t("board40.notes.hint")}>
        <TextArea value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={2000} placeholder={t("board40.notes.placeholder")} />
      </Field>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
        <Button size="sm" variant="secondary" loading={busy} disabled={!dirty} onClick={() => void save()}>
          {t("board40.notes.save")}
        </Button>
        {loaded.text ? (
          <span style={{ color: "var(--text-muted)", fontSize: 13 }}>
            {t("board40.notes.by", { name: displayName(users[loaded.author_id]), when: formatFull(loaded.updated_at) })}
          </span>
        ) : null}
      </div>
    </div>
  );
}
