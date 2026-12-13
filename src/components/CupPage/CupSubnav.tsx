import Link from "next/link";
import { CUP_NAV_GROUPS, type CupTabKey } from "@/lib/cup-nav";
import { NavRow } from "./NavRow";
import styles from "./CupSubpage.module.css";

export function CupSubnav({
  slug,
  current,
  showPass = false,
}: {
  slug: string;
  current?: CupTabKey;
  showPass?: boolean;
}) {
  return (
    <nav className={styles.nav} aria-label="Sezioni della coppa">
      {CUP_NAV_GROUPS.map((group) => {
        const items = group.items.filter((item) => item.key !== "abbonamenti" || showPass);
        const labelId = `cup-nav-${group.key}`;
        return (
          <div key={group.key} className={styles.navGroup}>
            <p id={labelId} className={styles.navGroupLabel}>
              {group.label}
            </p>
            <NavRow className={styles.navList} labelledBy={labelId}>
              {items.map((item) => {
                const active = item.key === current;
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href(slug)}
                      className={active ? styles.navLinkActive : styles.navLink}
                      aria-current={active ? "page" : undefined}
                    >
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </NavRow>
          </div>
        );
      })}
    </nav>
  );
}
