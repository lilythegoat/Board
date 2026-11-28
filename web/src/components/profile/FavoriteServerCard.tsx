import { useEffect, useRef, useState } from "react";
import { profileExtras as profileExtrasApi, type ProfileExtras } from "@/api/profileExtras";
import { iconUrl } from "@/api/users";
import { servers as serversApi } from "@/api/servers";
import { useServers } from "@/stores/servers";
import s from "./ProfileExtras.module.css";

import { t as tr_ } from "@/i18n";

interface FavServer {
  id: string;
  name: string;
  iconId: string | null;
  memberCount: number;
}

/**
 * A profile widget showing the account's favorite server: its icon, name
 * and member count, on the Widgets tab. The server is one the account is
 * in, so it usually comes from the servers already loaded; otherwise it is
 * asked for once. A server that cannot be read (the viewer is not in it and
 * the server does not share itself) simply shows nothing rather than a
 * broken card.
 */
export function FavoriteServerCard({ userId }: { userId: string }) {
  const [extras, setExtras] = useState<ProfileExtras | null>(null);
  const [server, setServer] = useState<FavServer | null>(null);
  const [failed, setFailed] = useState(false);
  const stored = useServers((st) => st.byId);
  const tried = useRef("");

  useEffect(() => {
    let alive = true;
    setExtras(null);
    setServer(null);
    setFailed(false);
    tried.current = "";
    void profileExtrasApi
      .of(userId)
      .then((e) => alive && setExtras(e))
      .catch(() => alive && setExtras(null));
    return () => {
      alive = false;
    };
  }, [userId]);

  useEffect(() => {
    const id = extras?.favorite_server_id;
    if (!id) return;
    const known = stored[id];
    if (known) {
      setServer({ id, name: known.server.name, iconId: known.server.icon_id, memberCount: known.memberCount });
      return;
    }
    if (tried.current === id || failed) return;
    tried.current = id;
    let alive = true;
    void serversApi
      .get(id)
      .then(({ server: sv, users }) => alive && setServer({ id, name: sv.name, iconId: sv.icon_id, memberCount: users.length }))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [extras, stored, failed]);

  if (!extras?.favorite_server_id || failed || !server) return null;
  const icon = iconUrl(server.iconId, 48);
  return (
    <div data-testid="profile-favorite-server">
      <h3 className={s.favTitle}>{tr_("profile.favoriteServer.title")}</h3>
      <div className={s.favCard}>
        <span className={s.favIcon} aria-hidden="true">
          {icon ? <img src={icon} alt="" /> : server.name.slice(0, 1)}
        </span>
        <span className={s.favText}>
          <span className={s.favName}>{server.name}</span>
          <span className={s.favSub}>{server.memberCount === 1 ? tr_("profile.favoriteServer.members.one") : tr_("profile.favoriteServer.members.other", { count: server.memberCount })}</span>
        </span>
      </div>
    </div>
  );
}
