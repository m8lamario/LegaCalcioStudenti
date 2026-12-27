"use server";

import { writeAudit } from "@/lib/admin/audit";
import { canRunGlobalIntegrationActions, canViewIntegrations } from "@/lib/auth/access";
import { requireUser } from "@/lib/auth/guards";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import { activateLatestSkipped, retryFailedOutbox } from "@/lib/integrations/outbox";

function assertCanRunGlobalIntegrationActions(user: { role: "admin" | "staff_citta" | "refertista" }) {
  if (!canViewIntegrations(user)) {
    throw new Error("Non hai i permessi per le integrazioni.");
  }
  if (!canRunGlobalIntegrationActions(user)) {
    throw new Error("Solo un admin può ritentare gli invii o mandare gli arretrati di tutte le città.");
  }
}

export async function retryFailedIntegrations() {
  const user = await requireUser();
  assertCanRunGlobalIntegrationActions(user);
  await retryFailedOutbox();
  const flushed = await deliverDueOutbox(20);
  await writeAudit({
    userId: user.id,
    action: "retry",
    entity: "integration_outbox",
    summary: `Ritentati invii falliti (${flushed})`,
  });
}

export async function sendIntegrationBacklog(form: FormData) {
  const user = await requireUser();
  assertCanRunGlobalIntegrationActions(user);
  const target = String(form.get("target") ?? "");
  if (target !== "lcs_pass" && target !== "leonessa_app") {
    throw new Error("Target non valido.");
  }
  const activated = await activateLatestSkipped(target);
  await deliverDueOutbox(20);
  await writeAudit({
    userId: user.id,
    action: "backlog",
    entity: "integration_outbox",
    summary: `Inviati arretrati ${target} (${activated} ultime versioni)`,
  });
}
