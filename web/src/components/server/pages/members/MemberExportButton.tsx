import { Download } from "lucide-react";

import type { MemberRow, PublicUser } from "@/api/types";
import { Button } from "@/components/common/Button";
import { t } from "@/i18n";
import { displayName, useUsers } from "@/stores/users";
import { useServers } from "@/stores/servers";
import { useUI } from "@/stores/ui";

/** One CSV cell: quoted when it needs it, with its quotes doubled. */
function cell(value: string): string {
  if (/[",\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/**
 * The member list as a spreadsheet: one row per member currently loaded on
 * the page (the filters and search decide which), with their name, when
 * they joined, how old their account is, their roles and how they joined.
 * The file downloads on the device; nothing is sent anywhere.
 */
export function MemberExportButton({ serverId, rows }: { serverId: string; rows: MemberRow[] }) {
  const server = useServers((x) => x.byId[serverId]?.server);
  const roles = useServers((x) => x.byId[serverId]?.roles);
  const users = useUsers((u) => u.byId);
  const toast = useUI((u) => u.toast);

  const download = () => {
    const lines = [
      ["username", "display_name", "nickname", "member_since", "account_created", "roles", "join_method"].join(","),
      ...rows.map((m) => {
        const user: PublicUser | undefined = users[m.user_id];
        const roleNames = (m.role_ids ?? []).map((id) => roles?.[id]?.name).filter(Boolean).join("; ");
        return [
          cell(user?.username ?? ""),
          cell(displayName(user)),
          cell(m.nickname ?? ""),
          cell(m.joined_at ? new Date(m.joined_at).toISOString() : ""),
          cell(m.account_created_at ? new Date(m.account_created_at).toISOString() : ""),
          cell(roleNames),
          cell(m.join?.join_method ?? ""),
        ].join(",");
      }),
    ];

    const name = `${(server?.name ?? "server").replace(/[^A-Za-z0-9]+/g, "-").toLowerCase()}-members.csv`;
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);

    toast(t("board40.export.done", { count: rows.length }), "success");
  };

  return (
    <Button size="sm" variant="secondary" disabled={rows.length === 0} onClick={download}>
      <Download size={14} aria-hidden="true" /> {t("board40.export.label", { count: rows.length })}
    </Button>
  );
}
