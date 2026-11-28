import { UserPlus } from "lucide-react";
import { useEffect, useState } from "react";
import { profileExtras as profileExtrasApi, type FriendSuggestion } from "@/api/profileExtras";
import { relationships as relApi } from "@/api/relationships";
import type { Relationship } from "@/api/types";
import { Avatar } from "@/components/common/Avatar";
import { Button } from "@/components/common/Button";
import { PersonName } from "@/components/common/PersonName";
import { describeError } from "@/lib/errors";
import { guarded } from "@/lib/captcha";
import { useRelationships } from "@/stores/relationships";
import { useUI } from "@/stores/ui";
import s from "./ProfileExtras.module.css";

import { t as tr_ } from "@/i18n";

/**
 * People the account shares servers with but is not friends with yet, best
 * first by how many servers they share. Adding one sends the same friend
 * request as the Add Friend tab, and the row goes away once it is sent.
 * Nothing is shown when there is nobody to suggest.
 */
export function FriendSuggestions() {
  const [list, setList] = useState<FriendSuggestion[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const setRel = useRelationships((r) => r.set);
  const toast = useUI((u) => u.toast);

  useEffect(() => {
    let alive = true;
    void profileExtrasApi
      .suggestions()
      .then((res) => alive && setList(res.suggestions))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);

  if (!list.length) return null;
  const add = async (sg: FriendSuggestion) => {
    if (busy) return;
    setBusy(sg.user.id);
    try {
      const res = await guarded("friend_request", (captcha) => relApi.request(sg.user.username, captcha));
      setRel({ user: res.user, type: res.type as Relationship["type"], nickname: "", created_at: Date.now() });
      setList((cur) => cur.filter((x) => x.user.id !== sg.user.id));
    } catch (err) {
      toast(describeError(err, tr_("friends.thatFriendRequestCouldNotBe")), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className={s.section} aria-label={tr_("friends.suggestions.title")} data-testid="friends-suggestions">
      <h3 className={s.title}>
        <UserPlus size={16} aria-hidden="true" /> {tr_("friends.suggestions.title")}
      </h3>
      {list.map((sg) => (
        <div key={sg.user.id} className={s.row} data-testid="friends-suggestion-row">
          <button type="button" className={s.rowMain} onClick={() => useUI.getState().openModal("profile", { userId: sg.user.id })}>
            <Avatar id={sg.user.id} avatarId={sg.user.avatar_id} name={sg.user.display_name} size={32} />
            <span className={s.rowText}>
              <span className={s.rowName}>
                <PersonName user={sg.user}>{sg.user.display_name}</PersonName>
              </span>
              <span className={s.rowSub}>
                {sg.shared_servers === 1 ? tr_("friends.suggestions.sharedServers.one") : tr_("friends.suggestions.sharedServers.other", { count: sg.shared_servers })}
              </span>
            </span>
          </button>
          <Button size="sm" variant="secondary" className={s.addBtn} loading={busy === sg.user.id} disabled={busy !== null} onClick={() => void add(sg)} data-testid="friends-suggestion-add">
            {tr_("profile.profileCard.addFriend")}
          </Button>
        </div>
      ))}
    </section>
  );
}
