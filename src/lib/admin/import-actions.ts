"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { assertAdmin, requireUser } from "@/lib/auth/guards";
import {
  applyImport,
  previewImport,
  reconcileFromPiattaforma,
  unackAndErasePlayer,
} from "@/lib/piattaforma-lcs/import";

function formString(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

export async function previewRosterImport(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const competitionId = formString(form, "competitionId");
  const editionId = formString(form, "editionId");
  const includeStaff = form.get("includeStaff") === "on";
  return previewImport({ competitionId, editionId, includeStaff });
}

export async function applyRosterImport(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const competitionId = formString(form, "competitionId");
  const editionId = formString(form, "editionId");
  const includeStaff = form.get("includeStaff") === "on";
  const rawMappings = formString(form, "mappings");
  const mappings = z
    .array(
      z.object({
        externalTeamId: z.string().min(1),
        localTeamId: z.string().uuid().nullable().optional(),
        create: z.boolean().optional(),
        schoolId: z.string().uuid().nullable().optional(),
        teamName: z.string().nullable().optional(),
      }),
    )
    .parse(JSON.parse(rawMappings || "[]"));
  const result = await applyImport({
    competitionId,
    editionId,
    includeStaff,
    mappings,
    createdBy: user.id,
  });
  revalidatePath("/admin/import-rose");
  revalidatePath("/admin/giocatori");
  return result;
}

export async function unackImportedPlayerAction(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const playerId = formString(form, "playerId");
  await unackAndErasePlayer({ playerId, userId: user.id });
  revalidatePath("/admin/import-rose");
  revalidatePath("/admin/giocatori");
}

export async function reconcileRosterAction(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  await reconcileFromPiattaforma({
    competitionId: formString(form, "competitionId"),
    teamId: formString(form, "teamId") || null,
    createdBy: user.id,
  });
  revalidatePath("/admin/import-rose");
}
