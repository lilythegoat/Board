import { Cake } from "lucide-react";
import { useEffect, useState } from "react";
import { profileExtras as profileExtrasApi, type ProfileExtras } from "@/api/profileExtras";
import { Button } from "@/components/common/Button";
import { ProfileExtrasEditor } from "./ProfileExtrasEditor";
import { ProfileSongCard } from "./ProfileSongCard";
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
 * The batch-3 pieces on a profile's About tab: the birthday, the profile
 * song, and — on your own profile — the editor for the birthday, the song
 * and the favorite server. Nothing is shown for someone with none of them
 * set, and the favorite server itself lives on the Widgets tab.
 */
export function ProfileAboutExtras({ userId, isMe }: { userId: string; isMe: boolean }) {
  const [extras, setExtras] = useState<ProfileExtras | null>(null);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    let alive = true;
    setExtras(null);
    setEditing(false);
    void profileExtrasApi
      .of(userId)
      .then((e) => alive && setExtras(e))
      .catch(() => alive && setExtras(null));
    return () => {
      alive = false;
    };
  }, [userId]);

  if (!extras) return null;
  const hasBirthday = extras.birthday_month > 0 && extras.birthday_day > 0;
  if (!hasBirthday && !extras.profile_song && !isMe) return null;
  const now = new Date();
  const isToday = hasBirthday && extras.birthday_month === now.getMonth() + 1 && extras.birthday_day === now.getDate();

  return (
    <div className={s.extras} data-testid="profile-about-extras">
      {hasBirthday ? (
        <div className={s.row}>
          <Cake size={16} aria-hidden="true" />
          <span className={s.rowLabel}>{tr_("profile.birthday.label")}</span>
          <span>{birthdayLabel(extras.birthday_month, extras.birthday_day, translator().locale)}</span>
          {isToday ? <span className={s.rowToday}>{isMe ? tr_("profile.birthday.todayOwn") : tr_("profile.birthday.today")}</span> : null}
        </div>
      ) : null}
      {extras.profile_song ? <ProfileSongCard song={extras.profile_song} /> : null}
      {isMe ? (
        editing ? (
          <ProfileExtrasEditor extras={extras} onSaved={(e) => { setExtras(e); setEditing(false); }} onCancel={() => setEditing(false)} />
        ) : (
          <Button size="sm" variant="secondary" className={s.editBtn} onClick={() => setEditing(true)}>
            {tr_("profile.extras.edit")}
          </Button>
        )
      ) : null}
    </div>
  );
}
