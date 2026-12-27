export type CityScopedUser = {
  role: "admin" | "staff_citta" | "refertista";
  cityIds: string[];
};

export function canAccessCity(user: CityScopedUser, cityId?: string | null) {
  if (user.role === "admin") return true;
  if (!cityId) return false;
  return user.cityIds.includes(cityId);
}

export function canManageMatches(user: CityScopedUser, cityId?: string | null) {
  if (user.role === "admin") return true;
  if (!cityId) return false;
  return user.cityIds.includes(cityId);
}

export function canManageContent(user: CityScopedUser, cityId?: string | null) {
  if (user.role === "admin") return true;
  if (user.role === "refertista") return false;
  if (!cityId) return false;
  return user.cityIds.includes(cityId);
}

export function canManageMatchdays(user: CityScopedUser, cityId?: string | null) {
  return canManageContent(user, cityId);
}

export function canAssignMatchToMatchday(user: CityScopedUser, cityId?: string | null) {
  return canManageMatches(user, cityId);
}

export function canManageIntegrations(user: CityScopedUser, cityId?: string | null) {
  return canManageContent(user, cityId);
}

export function canViewIntegrations(user: Pick<CityScopedUser, "role">) {
  return user.role === "admin" || user.role === "staff_citta";
}

export function canRunGlobalIntegrationActions(user: Pick<CityScopedUser, "role">) {
  return user.role === "admin";
}
