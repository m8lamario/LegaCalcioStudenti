import { and, eq, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import { leonessaStaffActors, userCities, users } from "@/db/schema";
import { canManageMatches, type CityScopedUser } from "@/lib/auth/access";

export type MappedStaffUser = CityScopedUser & { id: string; email: string; name: string };

export async function resolveActiveStaffActor(leonessaStaffId: string): Promise<MappedStaffUser | null> {
  const [row] = await getDb()
    .select({ actor: leonessaStaffActors, user: users })
    .from(leonessaStaffActors)
    .innerJoin(users, eq(leonessaStaffActors.userId, users.id))
    .where(and(eq(leonessaStaffActors.leonessaStaffId, leonessaStaffId), isNull(leonessaStaffActors.revokedAt)))
    .limit(1);
  if (!row) return null;
  const cities = await getDb()
    .select({ cityId: userCities.cityId })
    .from(userCities)
    .where(eq(userCities.userId, row.user.id));
  return {
    id: row.user.id,
    email: row.user.email,
    name: row.user.name,
    role: row.user.role,
    cityIds: cities.map((item) => item.cityId),
  };
}

export function staffCanManageMatch(user: MappedStaffUser, cityId: string | null | undefined) {
  return canManageMatches(user, cityId);
}
