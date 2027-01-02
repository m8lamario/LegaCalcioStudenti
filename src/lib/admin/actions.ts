"use server";

import { put } from "@vercel/blob";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { visibleStatNote } from "@/data/homeData";
import { getDb } from "@/db";
import {
  cities,
  competitions,
  homeBlocks,
  matchdays,
  matchdayWindows,
  matches,
  phases,
  players,
  posts,
  schools,
  siteSettings,
  sponsorSlots,
  sponsors,
  teams,
  userCities,
  users,
  venues,
} from "@/db/schema";
import { writeAudit } from "@/lib/admin/audit";
import { revalidateCupById, revalidateLive, revalidatePublic } from "@/lib/admin/revalidate";
import { assertAdmin, assertCityAccess, assertContentAccess, requireUser } from "@/lib/auth/guards";
import { deliverDueOutbox } from "@/lib/integrations/deliver";
import {
  enqueueCancelledForDispatchedMatchdays,
  enqueueCompetitionWebhook,
  enqueueMatchdaysAfterPhaseKindChange,
  enqueueLeonessaPlayerVisibilityUpdated,
  enqueueLeonessaRosterUpdated,
  enqueueMatchdaysAfterVenueRename,
  enqueueMatchScheduleUpdated,
  enqueueMatchWebhook,
} from "@/lib/integrations/enqueue";
import { slugify } from "@/lib/slug";

function formString(form: FormData, key: string) {
  return String(form.get(key) ?? "").trim();
}

export async function saveCompetition(form: FormData) {
  const user = await requireUser();
  const parsed = z
    .object({
      id: z.string().uuid().optional().or(z.literal("")),
      slug: z.string().min(2),
      name: z.string().min(2),
      cityId: z.string().uuid().optional().or(z.literal("")),
      regionTag: z.string().optional(),
      season: z.string().optional(),
      status: z.enum(["draft", "published", "archived"]),
      stageLabel: z.string().optional(),
      logo: z.string().optional(),
      image: z.string().optional(),
      imageAlt: z.string().optional(),
      description: z.string().optional(),
      ticketsUrl: z.string().optional(),
      ticketsActive: z.boolean().optional(),
      regulationsUrl: z.string().optional(),
      contactEmail: z.string().optional(),
      contactPhone: z.string().optional(),
      contactAddress: z.string().optional(),
      instagram: z.string().optional(),
      facebook: z.string().optional(),
      halfMinutes: z.coerce.number().int().min(5).max(45).default(25),
      extraHalfMinutes: z.coerce.number().int().min(5).max(20).default(10),
      sortOrder: z.coerce.number().int().default(0),
      editionId: z.string().optional(),
    })
    .parse({
      id: formString(form, "id"),
      slug: formString(form, "slug"),
      name: formString(form, "name"),
      cityId: formString(form, "cityId"),
      regionTag: formString(form, "regionTag"),
      season: formString(form, "season"),
      status: formString(form, "status") || "published",
      stageLabel: formString(form, "stageLabel"),
      logo: formString(form, "logo"),
      image: formString(form, "image"),
      imageAlt: formString(form, "imageAlt"),
      description: formString(form, "description"),
      ticketsUrl: formString(form, "ticketsUrl"),
      ticketsActive: form.get("ticketsActive") === "on",
      regulationsUrl: formString(form, "regulationsUrl"),
      contactEmail: formString(form, "contactEmail"),
      contactPhone: formString(form, "contactPhone"),
      contactAddress: formString(form, "contactAddress"),
      instagram: formString(form, "instagram"),
      facebook: formString(form, "facebook"),
      halfMinutes: formString(form, "halfMinutes") || "25",
      extraHalfMinutes: formString(form, "extraHalfMinutes") || "10",
      sortOrder: formString(form, "sortOrder") || "0",
      editionId: formString(form, "editionId"),
    });

  assertContentAccess(user, parsed.cityId || null);
  const db = getDb();
  const editionId = parsed.editionId?.trim() || null;
  let previousStatus: typeof competitions.$inferSelect.status | null = null;
  let previousEditionId: string | null = null;
  if (parsed.id) {
    const [existing] = await db.select().from(competitions).where(eq(competitions.id, parsed.id)).limit(1);
    if (existing) {
      previousStatus = existing.status;
      previousEditionId = existing.editionId;
      const days = await db.select().from(matchdays).where(eq(matchdays.competitionId, existing.id));
      const anyDispatched = days.some((row) => row.dispatchState === "dispatched");
      if (anyDispatched && existing.editionId !== editionId) {
        throw new Error(
          "editionId non si modifica dopo il primo invio a lcs-pass. Annulla la giornata e creane una nuova.",
        );
      }
    }
  }
  const values = {
    slug: parsed.slug,
    name: parsed.name,
    cityId: parsed.cityId || null,
    regionTag: parsed.regionTag || null,
    season: parsed.season || null,
    status: parsed.status,
    stageLabel: parsed.stageLabel || null,
    logo: parsed.logo || null,
    image: parsed.image || null,
    imageAlt: parsed.imageAlt || null,
    description: parsed.description || null,
    ticketsUrl: parsed.ticketsUrl || null,
    ticketsActive: Boolean(parsed.ticketsActive),
    regulationsUrl: parsed.regulationsUrl || null,
    contacts: {
      email: parsed.contactEmail || undefined,
      phone: parsed.contactPhone || undefined,
      address: parsed.contactAddress || undefined,
    },
    social: {
      ...(parsed.instagram ? { instagram: parsed.instagram } : {}),
      ...(parsed.facebook ? { facebook: parsed.facebook } : {}),
    },
    halfMinutes: parsed.halfMinutes,
    extraHalfMinutes: parsed.extraHalfMinutes,
    sortOrder: parsed.sortOrder,
    editionId,
    updatedAt: new Date(),
  };

  if (parsed.id) {
    const competitionId = parsed.id;
    await db.update(competitions).set(values).where(eq(competitions.id, competitionId));
    const unpublished =
      previousStatus === "published" && (parsed.status === "draft" || parsed.status === "archived");
    if (unpublished) {
      await db.transaction(async (tx) => {
        await enqueueCompetitionWebhook(tx, {
          kind: "competition.unpublished",
          competitionId,
          editionId: editionId ?? previousEditionId,
          data: { competitionId, status: parsed.status },
        });
      });
    }
  } else {
    await db.insert(competitions).values(values);
  }

  await writeAudit({
    userId: user.id,
    action: parsed.id ? "update" : "create",
    entity: "competitions",
    entityId: parsed.id || parsed.slug,
    summary: `Salvata coppa ${parsed.name}`,
  });
  if (parsed.id) await revalidateCupById(parsed.id);
  else await revalidatePublic();
  await deliverDueOutbox(10);
}

export async function saveCity(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const parsed = z
    .object({
      id: z.string().uuid().optional().or(z.literal("")),
      slug: z.string().min(2),
      name: z.string().min(2),
      region: z.string().optional(),
      lat: z.coerce.number().optional(),
      lon: z.coerce.number().optional(),
      mapCalloutDx: z.coerce.number().optional(),
      mapCalloutDy: z.coerce.number().optional(),
    })
    .parse({
      id: formString(form, "id"),
      slug: formString(form, "slug"),
      name: formString(form, "name"),
      region: formString(form, "region"),
      lat: form.get("lat") || undefined,
      lon: form.get("lon") || undefined,
      mapCalloutDx: form.get("mapCalloutDx") || undefined,
      mapCalloutDy: form.get("mapCalloutDy") || undefined,
    });

  const db = getDb();
  const values = {
    slug: parsed.slug,
    name: parsed.name,
    region: parsed.region || null,
    lat: parsed.lat,
    lon: parsed.lon,
    mapCalloutDx: parsed.mapCalloutDx,
    mapCalloutDy: parsed.mapCalloutDy,
    updatedAt: new Date(),
  };
  if (parsed.id) {
    await db.update(cities).set(values).where(eq(cities.id, parsed.id));
  } else {
    await db.insert(cities).values(values);
  }
  await writeAudit({
    userId: user.id,
    action: parsed.id ? "update" : "create",
    entity: "cities",
    entityId: parsed.id || parsed.slug,
    summary: `Salvata città ${parsed.name}`,
  });
  await revalidatePublic();
}

export async function savePhase(form: FormData) {
  const user = await requireUser();
  const competitionId = formString(form, "competitionId");
  const [competition] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  assertContentAccess(user, competition?.cityId);
  const id = formString(form, "id");
  const values = {
    competitionId,
    slug: formString(form, "slug"),
    name: formString(form, "name"),
    kind: (formString(form, "kind") || "group") as "group" | "knockout",
    startsOn: formString(form, "startsOn") || null,
    endsOn: formString(form, "endsOn") || null,
    halfMinutes: formString(form, "halfMinutes") ? Number(formString(form, "halfMinutes")) : null,
    extraHalfMinutes: formString(form, "extraHalfMinutes")
      ? Number(formString(form, "extraHalfMinutes"))
      : null,
    allowExtraTime: form.get("allowExtraTime") === "on",
    allowPenalties: form.get("allowPenalties") === "on",
    sortOrder: Number(formString(form, "sortOrder") || "0"),
  };
  const [existingPhase] = id
    ? await getDb().select().from(phases).where(eq(phases.id, id)).limit(1)
    : [];
  if (id && existingPhase && existingPhase.kind !== values.kind) {
    await getDb().transaction(async (tx) => {
      await tx.update(phases).set(values).where(eq(phases.id, id));
      await enqueueMatchdaysAfterPhaseKindChange(tx, id);
    });
  } else if (id) {
    await getDb().update(phases).set(values).where(eq(phases.id, id));
  } else {
    await getDb().insert(phases).values(values);
  }
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "phases",
    entityId: id || values.slug,
    summary: `Salvata fase ${values.name}`,
  });
  await revalidateCupById(competitionId);
  await deliverDueOutbox(10);
}

export async function saveVenue(form: FormData) {
  const user = await requireUser();
  const cityId = formString(form, "cityId") || null;
  assertContentAccess(user, cityId);
  const id = formString(form, "id");
  const values = {
    cityId,
    name: formString(form, "name"),
    address: formString(form, "address") || null,
    lat: formString(form, "lat") ? Number(formString(form, "lat")) : null,
    lon: formString(form, "lon") ? Number(formString(form, "lon")) : null,
    mapsUrl: formString(form, "mapsUrl") || null,
  };
  const [existingVenue] = id
    ? await getDb().select().from(venues).where(eq(venues.id, id)).limit(1)
    : [];
  if (id && existingVenue && existingVenue.name !== values.name) {
    await getDb().transaction(async (tx) => {
      await tx.update(venues).set(values).where(eq(venues.id, id));
      await enqueueMatchdaysAfterVenueRename(tx, id);
    });
  } else if (id) {
    await getDb().update(venues).set(values).where(eq(venues.id, id));
  } else {
    await getDb().insert(venues).values(values);
  }
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "venues",
    entityId: id,
    summary: `Salvato campo ${values.name}`,
  });
  await deliverDueOutbox(10);
}

export async function saveSchool(form: FormData) {
  const user = await requireUser();
  const cityId = formString(form, "cityId") || null;
  assertContentAccess(user, cityId);
  const id = formString(form, "id");
  const values = {
    cityId,
    name: formString(form, "name"),
    slug: formString(form, "slug"),
  };
  if (id) await getDb().update(schools).set(values).where(eq(schools.id, id));
  else await getDb().insert(schools).values(values);
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "schools",
    entityId: id || values.slug,
    summary: `Salvata scuola ${values.name}`,
  });
}

export async function saveTeam(form: FormData) {
  const user = await requireUser();
  const competitionId = formString(form, "competitionId");
  const [competition] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  assertContentAccess(user, competition?.cityId);
  const id = formString(form, "id");
  const values = {
    schoolId: formString(form, "schoolId"),
    competitionId,
    phaseId: formString(form, "phaseId") || null,
    groupId: formString(form, "groupId") || null,
    name: formString(form, "name"),
    slug: formString(form, "slug") || slugify(formString(form, "name")),
    logo: formString(form, "logo") || null,
  };
  if (id) await getDb().update(teams).set(values).where(eq(teams.id, id));
  else await getDb().insert(teams).values(values);
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "teams",
    entityId: id,
    summary: `Salvata squadra ${values.name}`,
  });
  await revalidateCupById(competitionId, { teamIds: id ? [id] : [] });
}

export async function savePlayer(form: FormData) {
  const user = await requireUser();
  const teamId = formString(form, "teamId");
  const [team] = await getDb()
    .select({
      cityId: competitions.cityId,
      competitionId: competitions.id,
      editionId: competitions.editionId,
    })
    .from(teams)
    .innerJoin(competitions, eq(teams.competitionId, competitions.id))
    .where(eq(teams.id, teamId))
    .limit(1);
  assertContentAccess(user, team?.cityId);
  const id = formString(form, "id");
  const values = {
    teamId,
    name: formString(form, "name"),
    number: formString(form, "number") ? Number(formString(form, "number")) : null,
    position: formString(form, "position") || null,
    publicationConsent: form.get("publicationConsent") === "on",
    updatedAt: new Date(),
  };
  let playerId = id;
  let version = 1;
  let visible = true;
  if (id) {
    const [updated] = await getDb()
      .update(players)
      .set({
        ...values,
        version: sql`${players.version} + 1`,
      })
      .where(eq(players.id, id))
      .returning();
    version = updated?.version ?? 1;
    visible = Boolean(
      updated &&
        !updated.erasedAt &&
        !updated.revokedAt &&
        !updated.visibilityHold &&
        (updated.importedAt == null && updated.registrationId == null
          ? true
          : updated.registrationStatus === "APPROVED" && updated.userLifecycle === "ACTIVE"),
    );
  } else {
    const [created] = await getDb().insert(players).values(values).returning();
    playerId = created?.id ?? id;
    version = created?.version ?? 1;
  }
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "players",
    entityId: playerId,
    summary: `Salvato giocatore ${values.name}`,
  });
  await revalidateCupById(team?.competitionId, {
    teamIds: [teamId],
    playerIds: playerId ? [playerId] : [],
    immediate: true,
  });
  if (team?.competitionId && playerId) {
    await enqueueLeonessaRosterUpdated(getDb(), {
      competitionId: team.competitionId,
      editionId: team.editionId,
      teamIds: [teamId],
      sourceVersion: version,
    });
    await enqueueLeonessaPlayerVisibilityUpdated(getDb(), {
      playerId,
      competitionId: team.competitionId,
      teamId,
      editionId: team.editionId,
      visible,
      version,
    });
    await deliverDueOutbox(10);
  }
}

export async function saveMatch(form: FormData) {
  const user = await requireUser();
  const competitionId = formString(form, "competitionId");
  const [competition] = await getDb()
    .select()
    .from(competitions)
    .where(eq(competitions.id, competitionId))
    .limit(1);
  assertCityAccess(user, competition?.cityId);
  const id = formString(form, "id");
  const matchdayId = formString(form, "matchdayId") || null;
  const windowId = formString(form, "windowId") || null;
  if (!id && !matchdayId) {
    throw new Error("Le nuove partite devono essere assegnate a una giornata.");
  }
  let roundLabel = formString(form, "roundLabel") || null;
  let roundNumber = formString(form, "roundNumber") ? Number(formString(form, "roundNumber")) : null;
  let phaseId = formString(form, "phaseId") || null;
  let venueId = formString(form, "venueId") || null;
  if (matchdayId) {
    const [day] = await getDb().select().from(matchdays).where(eq(matchdays.id, matchdayId)).limit(1);
    if (!day || day.competitionId !== competitionId) {
      throw new Error("La giornata non appartiene a questa coppa.");
    }
    roundLabel = day.label;
    roundNumber = day.number;
    phaseId = day.phaseId;
    if (windowId) {
      const [window] = await getDb().select().from(matchdayWindows).where(eq(matchdayWindows.id, windowId)).limit(1);
      if (!window || window.matchdayId !== matchdayId) {
        throw new Error("La finestra non appartiene alla giornata scelta.");
      }
      if (venueId && venueId !== window.venueId) {
        throw new Error("L'impianto della partita non coincide con quello della finestra.");
      }
      venueId = window.venueId;
    }
  } else if (windowId) {
    throw new Error("La finestra richiede una giornata.");
  }
  const values = {
    competitionId,
    phaseId,
    groupId: formString(form, "groupId") || null,
    venueId,
    matchdayId,
    windowId,
    roundLabel,
    roundNumber,
    dateLabel: formString(form, "dateLabel") || null,
    homeTeamId: formString(form, "homeTeamId") || null,
    awayTeamId: formString(form, "awayTeamId") || null,
    homeScore: formString(form, "homeScore") ? Number(formString(form, "homeScore")) : null,
    awayScore: formString(form, "awayScore") ? Number(formString(form, "awayScore")) : null,
    status: (formString(form, "status") || "scheduled") as
      | "scheduled"
      | "live"
      | "finished"
      | "postponed",
  };
  const kickoffRaw = formString(form, "kickoffAt");
  let matchId = id;
  await getDb().transaction(async (tx) => {
    if (id) {
      const [existing] = await tx.select().from(matches).where(eq(matches.id, id)).limit(1);
      await tx
        .update(matches)
        .set({
          ...values,
          ...(kickoffRaw ? { kickoffAt: new Date(kickoffRaw) } : {}),
          version: (existing?.version ?? 1) + 1,
          updatedAt: new Date(),
        })
        .where(eq(matches.id, id));
      matchId = id;
    } else {
      const [created] = await tx
        .insert(matches)
        .values({
          ...values,
          ...(kickoffRaw ? { kickoffAt: new Date(kickoffRaw) } : {}),
        })
        .returning();
      matchId = created.id;
    }
    const [saved] = await tx.select().from(matches).where(eq(matches.id, matchId)).limit(1);
    if (saved) {
      await enqueueMatchScheduleUpdated(tx, saved, competition?.editionId ?? null);
    }
  });
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "matches",
    entityId: matchId,
    summary: `Salvata partita ${values.roundLabel ?? ""}`,
  });
  await revalidateCupById(competitionId, {
    matchId,
    teamIds: [values.homeTeamId, values.awayTeamId].filter(Boolean) as string[],
    immediate: values.status === "live" || values.status === "finished",
  });
  if (matchId) revalidateLive(matchId, true);
  await deliverDueOutbox(10);
}

export async function savePost(form: FormData) {
  const user = await requireUser();
  const competitionId = formString(form, "competitionId") || null;
  if (competitionId) {
    const [competition] = await getDb()
      .select()
      .from(competitions)
      .where(eq(competitions.id, competitionId))
      .limit(1);
    assertContentAccess(user, competition?.cityId);
  } else {
    assertAdmin(user);
  }

  let image = formString(form, "image");
  const file = form.get("imageFile");
  if (file instanceof File && file.size > 0 && process.env.BLOB_READ_WRITE_TOKEN) {
    const uploaded = await put(`blog/${Date.now()}-${file.name}`, file, {
      access: "public",
      token: process.env.BLOB_READ_WRITE_TOKEN,
    });
    image = uploaded.url;
  }

  const id = formString(form, "id");
  const bodyRaw = formString(form, "body");
  const values = {
    competitionId,
    kind: (formString(form, "kind") || "blog") as "blog" | "news",
    slug: formString(form, "slug"),
    title: formString(form, "title"),
    dek: formString(form, "dek"),
    authors: formString(form, "authors")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
    dateLabel: formString(form, "dateLabel"),
    dateIso: formString(form, "dateIso"),
    image,
    imageAlt: formString(form, "imageAlt"),
    imageCredit: formString(form, "imageCredit") || null,
    body: JSON.parse(bodyRaw || "[]"),
    published: form.get("published") === "on",
    updatedAt: new Date(),
  };
  if (id) await getDb().update(posts).set(values).where(eq(posts.id, id));
  else await getDb().insert(posts).values(values);
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "posts",
    entityId: id || values.slug,
    summary: `Salvato articolo ${values.title}`,
  });
  await revalidatePublic();
}

export async function saveSponsor(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const id = formString(form, "id");
  const values = {
    name: formString(form, "name"),
    kind: formString(form, "kind") || "sponsor",
    logo: formString(form, "logo") || null,
    href: formString(form, "href") || null,
  };
  let sponsorId = id;
  if (id) {
    await getDb().update(sponsors).set(values).where(eq(sponsors.id, id));
  } else {
    const [created] = await getDb().insert(sponsors).values(values).returning();
    sponsorId = created.id;
  }
  const placement = formString(form, "placement") || "home";
  const competitionId = formString(form, "competitionId") || null;
  await getDb().insert(sponsorSlots).values({
    sponsorId,
    placement,
    competitionId,
  });
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "sponsors",
    entityId: sponsorId,
    summary: `Salvato sponsor ${values.name}`,
  });
  await revalidatePublic();
}

function normalizeHomePayload(key: string, payload: unknown) {
  if (key !== "circuit_stats" || !Array.isArray(payload)) return payload;
  return payload.map((item) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) return item;
    const stat = { ...(item as Record<string, unknown>) };
    const note = visibleStatNote(typeof stat.note === "string" ? stat.note : undefined);
    if (!note) delete stat.note;
    else stat.note = note;
    return stat;
  });
}

export async function saveHomeBlock(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const key = formString(form, "key");
  const payload = normalizeHomePayload(key, JSON.parse(formString(form, "payload") || "{}"));
  await getDb()
    .update(homeBlocks)
    .set({ payload, updatedAt: new Date() })
    .where(eq(homeBlocks.key, key));
  await writeAudit({
    userId: user.id,
    action: "update",
    entity: "home_blocks",
    entityId: key,
    summary: `Aggiornato blocco home ${key}`,
  });
  await revalidatePublic();
}

export async function saveSetting(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const key = formString(form, "key");
  const value = formString(form, "value");
  await getDb()
    .insert(siteSettings)
    .values({ key, value, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: siteSettings.key,
      set: { value, updatedAt: new Date() },
    });
  await writeAudit({
    userId: user.id,
    action: "update",
    entity: "site_settings",
    entityId: key,
    summary: `Aggiornata impostazione ${key}`,
  });
  await revalidatePublic();
}

export async function saveUser(form: FormData) {
  const user = await requireUser();
  assertAdmin(user);
  const id = formString(form, "id");
  const email = formString(form, "email").toLowerCase();
  const name = formString(form, "name");
  const role = formString(form, "role") as "admin" | "staff_citta" | "refertista";
  const cityIds = form.getAll("cityIds").map(String);
  let userId = id;
  if (id) {
    await getDb().update(users).set({ email, name, role, updatedAt: new Date() }).where(eq(users.id, id));
  } else {
    const [created] = await getDb().insert(users).values({ email, name, role }).returning();
    userId = created.id;
  }
  await getDb().delete(userCities).where(eq(userCities.userId, userId));
  if (cityIds.length > 0) {
    await getDb().insert(userCities).values(cityIds.map((cityId) => ({ userId, cityId })));
  }
  await writeAudit({
    userId: user.id,
    action: id ? "update" : "create",
    entity: "users",
    entityId: userId,
    summary: `Salvato utente ${email}`,
  });
}

export async function deleteEntity(form: FormData) {
  const user = await requireUser();
  const entity = formString(form, "entity");
  const id = formString(form, "id");
  const confirm = formString(form, "confirm");
  if (confirm !== "ELIMINA") {
    throw new Error("Conferma l'eliminazione scrivendo ELIMINA.");
  }

  const db = getDb();
  switch (entity) {
    case "competitions":
      assertContentAccess(user, null);
      if (user.role !== "admin") throw new Error("Solo admin può eliminare una coppa.");
      await db.transaction(async (tx) => {
        const [cup] = await tx.select().from(competitions).where(eq(competitions.id, id)).limit(1);
        await enqueueCancelledForDispatchedMatchdays(tx, id);
        await enqueueCompetitionWebhook(tx, {
          kind: "competition.deleted",
          competitionId: id,
          editionId: cup?.editionId ?? null,
          data: { competitionId: id },
        });
        await tx.delete(competitions).where(eq(competitions.id, id));
      });
      break;
    case "posts":
      await db.delete(posts).where(eq(posts.id, id));
      break;
    case "matches": {
      const [row] = await db
        .select({ match: matches, cityId: competitions.cityId, editionId: competitions.editionId })
        .from(matches)
        .innerJoin(competitions, eq(matches.competitionId, competitions.id))
        .where(eq(matches.id, id))
        .limit(1);
      if (row) {
        assertCityAccess(user, row.cityId);
        await db.transaction(async (tx) => {
          await enqueueMatchWebhook(tx, {
            kind: "match.deleted",
            matchId: id,
            competitionId: row.match.competitionId,
            editionId: row.editionId,
            version: row.match.version,
            data: {
              matchId: id,
              competitionId: row.match.competitionId,
              version: row.match.version,
            },
          });
          await tx.delete(matches).where(eq(matches.id, id));
        });
      }
      break;
    }
    default:
      throw new Error("Entità non eliminabile da qui.");
  }
  await writeAudit({
    userId: user.id,
    action: "delete",
    entity,
    entityId: id,
    summary: `Eliminato ${entity} ${id}`,
  });
  await revalidatePublic();
  await deliverDueOutbox(10);
}
