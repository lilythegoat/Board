import { Monitor, MonitorSmartphone, Smartphone, Tablet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { auth as authApi } from "@/api/auth";
import type { Session, UserIP } from "@/api/types";
import { LoadError } from "@/components/common/LoadError";
import { describeDevice, type DeviceInfo, type DeviceKind } from "@/lib/deviceLabel";
import { formatDateDivider, formatRelative } from "@/lib/time";
import s from "./Settings.module.css";

import { t } from "@/i18n";
const KIND_ICON: Record<DeviceKind, typeof Monitor> = { phone: Smartphone, tablet: Tablet, computer: Monitor, unknown: MonitorSmartphone };

/**
 * Where this account has signed in from: every address in user_ips (the
 * server records one at sign-in and refreshes it while a session is used
 * from it), newest first. The devices come from the sessions still signed
 * in from that address, so an address whose sessions are all gone says so
 * instead of naming a device nobody can still check. Addresses are kept
 * 180 days (store.UserIPRetentionDays); this page never shows one older.
 */
export default function LoginHistoryPage() {
  const [ips, setIps] = useState<UserIP[] | null>(null);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    Promise.all([authApi.loginHistory(), authApi.sessions()]).then(
      ([history, list]) => {
        setIps(history);
        setSessions(list);
        setFailed(false);
      },
      () => {
        setIps(null);
        setSessions(null);
        setFailed(true);
      },
    );
  };
  useEffect(() => {
    void load();
  }, []);
  // the devices seen from each address, from the sessions still signed in
  const devicesByIp = useMemo(() => {
    const out = new Map<string, DeviceInfo[]>();
    for (const se of sessions ?? []) {
      if (!se.ip) continue;
      const info = describeDevice(se.user_agent);
      const list = out.get(se.ip) ?? [];
      if (!list.some((d) => d.label === info.label)) list.push(info);
      out.set(se.ip, list);
    }
    return out;
  }, [sessions]);
  return (
    <>
      <h2 data-setting="loginHistory" className={s.title}>{t("settings.security.loginHistory")}</h2>
      <p className={s.hint}>{t("settings.security.loginHistoryHint")}</p>
      <div style={{ marginTop: 16 }}>
        {ips === null && !failed ? <p className={s.hint}>{t("chat.pins.loading")}</p> : null}
        {failed ? <LoadError message={t("settings.security.loginHistoryCouldNotBeLoaded")} onRetry={() => void load()} /> : null}
        {ips !== null && ips.length === 0 ? <p className={s.hint}>{t("settings.security.noSignInsRecorded")}</p> : null}
        {ips?.map((row) => {
          const devices = devicesByIp.get(row.ip) ?? [];
          // one kind of device: its icon; several, or none left to check: the generic one
          const kind: DeviceKind = devices.length > 0 && devices.every((d) => d.kind === devices[0]!.kind) ? devices[0]!.kind : "unknown";
          const Icon = KIND_ICON[kind];
            <div key={row.ip} className={s.device}>
              <div className={s.deviceMain}>
                <span className={s.deviceIcon} aria-hidden="true"><Icon size={20} /></span>
                <div className={s.deviceText}>
                  <div className={s.deviceName} dir="ltr">{row.ip}</div>
                  <div className={s.deviceSub}>
                    {devices.length ? devices.map((d) => d.label).join(" · ") : t("settings.security.noSessionsFromThisAddress")}
                    {` · ${t("settings.security.lastSeen", { when: formatRelative(row.last_seen_at) })}`}
                  </div>
                  <div className={s.deviceSub}>
                    {t("settings.security.firstSeen", { date: formatDateDivider(row.first_seen_at) })}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {ips !== null && ips.length > 0 ? (
        <p className={s.hint}>{t("settings.security.loginHistoryNote", { days: 180 })}</p>
      ) : null}
    </>
  );
}
