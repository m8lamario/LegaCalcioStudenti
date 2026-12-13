export const CUP_NAV_GROUPS = [
  {
    key: "campo",
    label: "In campo",
    items: [
      { key: "partite", label: "Partite", href: (slug: string) => `/competizioni/${slug}/partite` },
      { key: "classifica", label: "Classifica", href: (slug: string) => `/competizioni/${slug}/classifica` },
      { key: "squadre", label: "Squadre", href: (slug: string) => `/competizioni/${slug}/squadre` },
      { key: "statistiche", label: "Statistiche", href: (slug: string) => `/competizioni/${slug}/statistiche` },
    ],
  },
  {
    key: "lega",
    label: "La lega",
    items: [
      { key: "cronache", label: "Cronache", href: (slug: string) => `/competizioni/${slug}/blog` },
      { key: "bacheca", label: "Bacheca", href: (slug: string) => `/competizioni/${slug}/bacheca` },
      { key: "regolamento", label: "Regolamento", href: (slug: string) => `/competizioni/${slug}/regolamento` },
      { key: "abbonamenti", label: "Abbonamenti", href: (slug: string) => `/competizioni/${slug}/abbonamenti` },
      { key: "info", label: "Info", href: (slug: string) => `/competizioni/${slug}/info` },
    ],
  },
] as const;

export type CupTabKey = (typeof CUP_NAV_GROUPS)[number]["items"][number]["key"];
