import { db } from "@/lib/db";
import { log } from "@/lib/log";
import { sendMail } from "@/lib/mail";
import tr from "@/messages/tr.json";

const t = tr.mail.copyright;

/** Bildirimi yapanı sonuçtan haberdar eder. Gönderilemezse karar bozulmaz. */
export async function mailClaimant(
  actionOrClaim: string,
  result: "removed" | "rejected" | "restored",
  note: string,
): Promise<void> {
  const claim = await db.copyrightClaim.findFirst({
    where: { OR: [{ id: actionOrClaim }, { actionId: actionOrClaim }] },
    select: { id: true, claimantName: true, claimantEmail: true },
  });
  if (!claim) return;
  const values: Record<string, string> = {
    id: claim.id.slice(0, 8),
    name: claim.claimantName,
    note,
  };
  const fill = (text: string) =>
    text.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
  try {
    await sendMail({
      to: claim.claimantEmail,
      subject: fill(t.subject),
      text: fill(t[result]),
    });
  } catch (error) {
    log.error("copyright.mail_failed", { claimId: claim.id, error });
  }
}
