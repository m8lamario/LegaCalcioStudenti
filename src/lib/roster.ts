export type RosterPlayer = {
  id: string;
  name: string;
  number: number | null;
  position: string | null;
};

export type RosterGroup = {
  key: string;
  label: string;
  players: RosterPlayer[];
};

const KNOWN_ROLES = [
  { key: "portieri", label: "Portieri", match: /^port/ },
  { key: "difesa", label: "Difesa", match: /^(dif|terz|centrale|stopper|libero)/ },
  { key: "centrocampo", label: "Centrocampo", match: /^(centroc|cen|med|mezz|regist|ala|esterno)/ },
  { key: "attacco", label: "Attacco", match: /^(att|punt|centrav|seconda punta)/ },
] as const;

function capitalize(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function byNumberThenName(a: RosterPlayer, b: RosterPlayer) {
  if (a.number != null && b.number != null && a.number !== b.number) return a.number - b.number;
  if (a.number != null && b.number == null) return -1;
  if (a.number == null && b.number != null) return 1;
  return a.name.localeCompare(b.name, "it");
}

/** Raggruppa la rosa per ruolo: portieri, difesa, centrocampo, attacco, poi gli altri ruoli scritti in admin. */
export function groupRoster(players: RosterPlayer[]): RosterGroup[] {
  const known = new Map<string, RosterGroup>();
  const other = new Map<string, RosterGroup>();
  const unassigned: RosterPlayer[] = [];

  for (const player of players) {
    const raw = player.position?.trim() ?? "";
    if (!raw) {
      unassigned.push(player);
      continue;
    }
    const normalized = raw.toLowerCase();
    const role = KNOWN_ROLES.find((item) => item.match.test(normalized));
    if (role) {
      const group = known.get(role.key) ?? { key: role.key, label: role.label, players: [] };
      group.players.push(player);
      known.set(role.key, group);
      continue;
    }
    const group = other.get(normalized) ?? {
      key: `altro-${normalized}`,
      label: capitalize(raw),
      players: [],
    };
    group.players.push(player);
    other.set(normalized, group);
  }

  const ordered = [
    ...KNOWN_ROLES.map((role) => known.get(role.key)).filter(
      (group): group is RosterGroup => Boolean(group),
    ),
    ...[...other.values()].sort((a, b) => a.label.localeCompare(b.label, "it")),
  ];
  if (unassigned.length > 0) {
    ordered.push({
      key: "rosa",
      label: ordered.length > 0 ? "Altri" : "Rosa",
      players: unassigned,
    });
  }
  return ordered.map((group) => ({ ...group, players: [...group.players].sort(byNumberThenName) }));
}
