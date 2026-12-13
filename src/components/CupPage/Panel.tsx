import type { ReactNode } from "react";
import styles from "./CupSubpage.module.css";

export function Panel({
  accent = "aqua",
  category,
  title,
  meta,
  headingId,
  className,
  children,
}: {
  accent?: "aqua" | "blue";
  category?: string;
  title?: string;
  meta?: ReactNode;
  headingId?: string;
  className?: string;
  children: ReactNode;
}) {
  const classes = [styles.panel, accent === "blue" ? styles.panelBlue : "", className ?? ""]
    .filter(Boolean)
    .join(" ");
  return (
    <section className={classes} aria-labelledby={title ? headingId : undefined}>
      {category && !title && !meta ? (
        <p className={styles.panelCategory}>{category}</p>
      ) : category || title || meta ? (
        <header className={styles.panelHeader}>
          <div className={styles.panelTitleGroup}>
            {category ? <p className={styles.panelCategory}>{category}</p> : null}
            {title ? (
              <h2 id={headingId} className={styles.panelTitle}>
                {title}
              </h2>
            ) : null}
          </div>
          {meta ? <div className={styles.panelMeta}>{meta}</div> : null}
        </header>
      ) : null}
      {children}
    </section>
  );
}
