"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { leonessaStaffActors, users } from "@/db/schema";
import { assertAdmin, requireUser } from "@/lib/auth/guards";
import { writeAudit } from "./audit";

function formString(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

export async function saveLeonessaStaffActor(form: FormData) {
  const admin = await requireUser();
  assertAdmin(admin);
  const leonessaStaffId = formString(form, "leonessaStaffId");
  const userId = formString(form, "userId");
  const label = formString(form, "label") || null;
  if (!leonessaStaffId || !userId) {
    throw new Error("leonessaStaffId e utente locale sono obbligatori.");
  }
  const [user] = await getDb().select().from(users).where(eq(users.id, userId)).limit(1);
  if (!user) throw new Error("Utente locale non trovato.");
  if (user.role !== "admin" && user.role !== "staff_citta" && user.role !== "refertista") {
    throw new Error("L'utente locale deve poter gestire le partite.");
  }
  const [byStaff] = await getDb()
    .select()
    .from(leonessaStaffActors)
    .where(eq(leonessaStaffActors.leonessaStaffId, leonessaStaffId))
    .limit(1);
  if (byStaff && !byStaff.revokedAt && byStaff.userId !== userId) {
    throw new Error("Questo leonessaStaffId è già mappato a un altro utente.");
  }
  const [activeUser] = await getDb()
    .select()
    .from(leonessaStaffActors)
    .where(and(eq(leonessaStaffActors.userId, userId), isNull(leonessaStaffActors.revokedAt)))
    .limit(1);
  if (activeUser && activeUser.leonessaStaffId !== leonessaStaffId) {
    throw new Error("Questo utente locale ha già un mapping staff Leonessa attivo.");
  }
  if (byStaff) {
    await getDb()
      .update(leonessaStaffActors)
      .set({ userId, label, revokedAt: null })
      .where(eq(leonessaStaffActors.id, byStaff.id));
  } else {
    await getDb().insert(leonessaStaffActors).values({
      leonessaStaffId,
      userId,
      label,
      createdBy: admin.id,
    });
  }
  await writeAudit({
    userId: admin.id,
    action: "staff-actor.save",
    entity: "leonessa_staff_actors",
    summary: `Mapping ${leonessaStaffId} → ${user.email}`,
  });
  revalidatePath("/admin/integrazioni");
}

export async function revokeLeonessaStaffActor(form: FormData) {
  const admin = await requireUser();
  assertAdmin(admin);
  const id = formString(form, "id");
  await getDb()
    .update(leonessaStaffActors)
    .set({ revokedAt: new Date() })
    .where(eq(leonessaStaffActors.id, id));
  await writeAudit({
    userId: admin.id,
    action: "staff-actor.revoke",
    entity: "leonessa_staff_actors",
    entityId: id,
    summary: "Revoca mapping staff Leonessa",
  });
  revalidatePath("/admin/integrazioni");
}
