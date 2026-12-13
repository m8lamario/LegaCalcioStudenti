"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import styles from "./CupSubpage.module.css";

export type TabbedPanel = {
  id: string;
  label: string;
  content: ReactNode;
};

/**
 * Un pannello alla volta, scelto da un selettore. Lo stato vive nell'hash,
 * così il link a un girone resta condivisibile senza ricaricare la pagina.
 * Con `desktopAll` da 1080px i pannelli stanno tutti in griglia e il selettore sparisce.
 */
export function TabbedPanels({
  panels,
  label,
  desktopAll = false,
}: {
  panels: TabbedPanel[];
  label: string;
  desktopAll?: boolean;
}) {
  const baseId = useId();
  const [active, setActive] = useState(panels[0]?.id);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  useEffect(() => {
    const fromHash = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      if (panels.some((panel) => panel.id === hash)) setActive(hash);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [panels]);

  const select = (id: string, focus = false) => {
    setActive(id);
    window.history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    if (focus) tabRefs.current.get(id)?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = panels.length - 1;
    const next =
      event.key === "ArrowRight"
        ? index === last ? 0 : index + 1
        : event.key === "ArrowLeft"
          ? index === 0 ? last : index - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : null;
    if (next == null) return;
    event.preventDefault();
    select(panels[next].id, true);
  };

  return (
    <div className={`${styles.tabs} ${desktopAll ? styles.tabsAll : ""}`}>
      <div className={styles.tabList} role="tablist" aria-label={label}>
        {panels.map((panel, index) => {
          const selected = panel.id === active;
          return (
            <button
              key={panel.id}
              ref={(node) => {
                if (node) tabRefs.current.set(panel.id, node);
                else tabRefs.current.delete(panel.id);
              }}
              type="button"
              role="tab"
              id={`${baseId}-tab-${panel.id}`}
              aria-controls={`${baseId}-panel-${panel.id}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              className={styles.tab}
              onClick={() => select(panel.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
            >
              {panel.label}
            </button>
          );
        })}
      </div>
      <div className={styles.tabPanels}>
        {panels.map((panel) => (
          <div
            key={panel.id}
            role="tabpanel"
            id={`${baseId}-panel-${panel.id}`}
            aria-labelledby={`${baseId}-tab-${panel.id}`}
            className={styles.tabPanel}
            data-active={panel.id === active}
          >
            {panel.content}
          </div>
        ))}
      </div>
    </div>
  );
}
