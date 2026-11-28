import { t } from "@/i18n";
import { board40 } from "@/api/board40";
import { promptText } from "@/components/modals/PromptModal";
import { useAuth } from "@/stores/auth";
import { useCookies } from "@/stores/cookies";
import { useUI } from "@/stores/ui";
import { useUsers } from "@/stores/users";
import type { DecryptedMessage } from "@/stores/messages";

/** Tips a message's author, from the message menu: asks for the amount, then sends it. */
export async function tipMessage(msg: DecryptedMessage): Promise<void> {
  const ui = useUI.getState();
  const me = useAuth.getState().me;
  if (!me || msg.author_id === me.id) {
    ui.toast(t("cookies.tip.self"), "error");
    return;
  }
  const raw = await promptText(t("cookies.tip.title"), {
    label: t("cookies.tip.amountLabel"),
    initial: "10",
    placeholder: "10",
    maxLength: 4,
    hint: t("cookies.tip.hint"),
  }, t("cookies.tip.send"));
  if (raw === null) return;
  const amount = Number.parseInt(raw.trim(), 10);
  // the server enforces 1 to 500 too; this only stops a wasted round trip
  if (!Number.isInteger(amount) || amount < 1 || amount > 500) {
    ui.toast(t("cookies.tip.invalid"), "error");
    return;
  }
  try {
    await board40.tipMessage(msg.id, amount);
    await useCookies.getState().load().catch(() => undefined);
    const name = useUsers.getState().byId[msg.author_id]?.display_name ?? "";
    ui.toast(t("cookies.tip.sent", { amount, name }), "success");
  } catch (err) {
    ui.toast(err instanceof Error && err.message.includes("not_enough_cookies") ? t("cookies.tip.notEnough") : t("cookies.tip.failed"), "error");
  }
}
