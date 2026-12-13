"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Riga di voci a scorrimento: all'apertura porta in vista la voce attiva senza muovere la pagina. */
export function NavRow({
  className,
  labelledBy,
  children,
}: {
  className: string;
  labelledBy: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = ref.current;
    const active = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!list || !active || list.scrollWidth <= list.clientWidth) return;
    const listBox = list.getBoundingClientRect();
    const activeBox = active.getBoundingClientRect();
    if (activeBox.right <= listBox.right && activeBox.left >= listBox.left) return;
    const inset = parseFloat(getComputedStyle(list).paddingLeft) || 0;
    list.scrollLeft += activeBox.left - listBox.left - inset;
  }, []);

  return (
    <ul ref={ref} className={className} aria-labelledby={labelledBy}>
      {children}
    </ul>
  );
}
