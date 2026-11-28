import { Cake } from "lucide-react";
import { useEffect, useState } from "react";
import { profileExtras as profileExtrasApi, type FriendBirthday } from "@/api/profileExtras";
import { Avatar } from "@/components/common/Avatar";
import { PersonName } from "@/components/common/PersonName";
import { useRelationships } from "@/stores/relationships";
import { useUI } from "@/stores/ui";
import s from "./ProfileExtras.module.css";

import { t as tr_, translator } from "@/i18n";

/** "Feb 14", in the reader's language; 2024 is a leap year, so 29 February formats. */
function birthdayLabel(month: number, day: number, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(new Date(2024, month - 1, day));
  } catch {
    return `${month}/${day}`;
  }
}

/**
 * Friends' birthdays in the next 30 days, soonest first, above the friends
 * list. A friend whose birthday is today is wished on the day; the rest say
 * how soon theirs comes. Nothing is shown when no birthday is near.
 */
export function BirthdaysSection() {
  const [list, setList] = useState<FriendBirthday[]>([]);
  const rels = useRelationships((r) => r.byUser);
  const friendCount = Object.values(rels).filter((r) => r.type === "friend").length;

  useEffect(() => {
    let alive = true;
    if (!friendCount) {
      setList([]);
      return;
    }
    void profileExtrasApi
      .birthdays()
      .then((res) => alive && setList(res.birthdays))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [friendCount]);

  if (!list.length) return null;
  const locale = translator().locale;
  return (
    <section className={s.section} aria-label={tr_("friends.birthdays.title")} data-testid="friends-birthdays">
      <h3 className={s.title}>
        <Cake size={16} aria-hidden="true" /> {tr_("friends.birthdays.title")}
      </h3>
      {list.map((b) => {
        const rel = rels[b.user_id];
        if (!rel) return null;
        const when = b.is_today ? tr_("friends.birthdays.today") : b.days_until === 1 ? tr_("friends.birthdays.tomorrow") : tr_("friends.birthdays.inDays", { count: b.days_until });
        return (
          <button
            key={b.user_id}
            type="button"
            className={s.row}
            onClick={() => useUI.getState().openModal("profile", { userId: b.user_id })}
            data-testid="friends-birthday-row"
          >
            <Avatar id={rel.user.id} avatarId={rel.user.avatar_id} name={rel.user.display_name} size={32} />
            <span className={s.rowText}>
              <span className={s.rowName}>
                <PersonName user={rel.user}>{rel.user.display_name}</PersonName>
              </span>
              <span className={s.rowSub}>
                {birthdayLabel(b.month, b.day, locale)} · <span className={b.is_today ? s.today : undefined}>{when}</span>
              </span>
            </span>
          </button>
        );
      })}
    </section>
  );
}
