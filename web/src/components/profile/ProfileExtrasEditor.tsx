import { useMemo, useState, type ReactNode } from "react";
import { profileExtras as profileExtrasApi, type ProfileExtras } from "@/api/profileExtras";
import { Button } from "@/components/common/Button";
import { describeError } from "@/lib/errors";
import { useServers } from "@/stores/servers";
import s from "./ProfileExtras.module.css";

import { t as tr_, translator } from "@/i18n";

/**
 * The account's own birthday, profile song and favorite server, edited in
 * one place on its profile. A birthday is a month and a day only — never a
 * year. A song is a title with a direct audio link. A favorite server is one
 * the account is in, picked from its own servers.
 */
export function ProfileExtrasEditor({ extras, onSaved, onCancel }: { extras: ProfileExtras; onSaved: (e: ProfileExtras) => void; onCancel: () => void }) {
  const [month, setMonth] = useState(extras.birthday_month ? String(extras.birthday_month) : "");
  const [day, setDay] = useState(extras.birthday_day ? String(extras.birthday_day) : "");
  const [songTitle, setSongTitle] = useState(extras.profile_song?.title ?? "");
  const [songUrl, setSongUrl] = useState(extras.profile_song?.url ?? "");
  const [favServer, setFavServer] = useState(extras.favorite_server_id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ReactNode>(null);
  const servers = useServers((st) => st.order);
  const byId = useServers((st) => st.byId);

  const locale = translator().locale;
  const monthNames = useMemo(() => {
    try {
      return Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat(locale, { month: "long" }).format(new Date(2024, i, 1)));
    } catch {
      return ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    }
  }, [locale]);
  // 2024 is a leap year, so 29 February stays a choice in February.
  const daysInMonth = month ? new Date(2024, Number(month), 0).getDate() : 31;

  const save = async () => {
    const m = month === "" ? 0 : Number(month);
    const d = month === "" ? 0 : Number(day);
    const title = songTitle.trim();
    const url = songUrl.trim();
    if (title && !url) {
      setError(tr_("profile.extras.songUrlNeeded"));
      return;
    }
    if (url && !title) {
      setError(tr_("profile.extras.songTitleNeeded"));
      return;
    }
    if (url && !/^https?:\/\//i.test(url)) {
      setError(tr_("profile.extras.songUrlInvalid"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await profileExtrasApi.patchMine({
        birthday_month: m,
        birthday_day: d,
        profile_song: title ? { title, url } : null,
        favorite_server_id: favServer === "" ? null : favServer,
      });
      onSaved(updated);
    } catch (err) {
      setError(describeError(err, tr_("profile.extras.couldNotSave")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={s.editor} data-testid="profile-extras-editor">
      <h3 className={s.editorTitle}>{tr_("profile.extras.title")}</h3>
      <label className={s.field}>
        {tr_("profile.extras.birthday")}
        <span className={s.birthdayRow}>
          <select value={month} onChange={(e) => { setMonth(e.target.value); setDay(e.target.value === "" ? "" : "1"); }} aria-label={tr_("profile.extras.birthday")}>
            <option value="">{tr_("profile.extras.noBirthday")}</option>
            {monthNames.map((name, i) => (
              <option key={i + 1} value={i + 1}>{name}</option>
            ))}
          </select>
          <select value={day} onChange={(e) => setDay(e.target.value)} disabled={!month} aria-label={tr_("profile.extras.birthdayDay")}>
            {Array.from({ length: daysInMonth }, (_, i) => (
              <option key={i + 1} value={i + 1}>{i + 1}</option>
            ))}
          </select>
        </span>
      </label>
      <label className={s.field}>
        {tr_("profile.extras.songTitle")}
        <input value={songTitle} onChange={(e) => setSongTitle(e.target.value)} maxLength={100} autoComplete="off" placeholder={tr_("profile.extras.songTitlePlaceholder")} />
      </label>
      <label className={s.field}>
        {tr_("profile.extras.songUrl")}
        <input value={songUrl} onChange={(e) => setSongUrl(e.target.value)} autoComplete="off" inputMode="url" placeholder="https://…" />
        <span className={s.hint}>{tr_("profile.extras.songHint")}</span>
      </label>
      <label className={s.field}>
        {tr_("profile.extras.favoriteServer")}
        <select value={favServer} onChange={(e) => setFavServer(e.target.value)}>
          <option value="">{tr_("profile.extras.noFavoriteServer")}</option>
          {servers.map((id) => (
            <option key={id} value={id}>{byId[id]?.server.name ?? id}</option>
          ))}
        </select>
        <span className={s.hint}>{tr_("profile.extras.favoriteServerHint")}</span>
      </label>
      {error ? <p className={s.error} role="alert">{error}</p> : null}
      <div className={s.actions}>
        <Button size="sm" loading={busy} onClick={() => void save()}>{tr_("profile.extras.save")}</Button>
        <Button size="sm" variant="secondary" disabled={busy} onClick={onCancel}>{tr_("profile.extras.cancel")}</Button>
      </div>
    </div>
  );
}
