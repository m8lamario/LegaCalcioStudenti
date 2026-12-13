"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { askAreaLink, type AreaLinkState } from "./actions";

const initial: AreaLinkState = { status: "idle", error: null };

export function AreaLinkForm({ notice }: { notice?: string | null }) {
  const [state, action, pending] = useActionState(askAreaLink, initial);
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.status === "idle" && state.error) inputRef.current?.focus();
  }, [state]);

  if (state.status === "sent" && !editing) {
    return (
      <div className={styles.buyForm} role="status">
        <p className={styles.closedTitle}>Controlla la posta</p>
        <p className={styles.note}>
          Se a <strong>{state.email}</strong> corrisponde un pass, trovi un link per entrare. Vale 30
          minuti.
        </p>
        <button
          className={styles.textLink}
          type="button"
          onClick={() => {
            setEditing(true);
            window.requestAnimationFrame(() => inputRef.current?.focus());
          }}
        >
          Usa un altro indirizzo
        </button>
      </div>
    );
  }

  const error = state.status === "idle" ? state.error : null;

  return (
    <form
      className={styles.buyForm}
      action={(form) => {
        setEditing(false);
        return action(form);
      }}
      noValidate
      aria-busy={pending}
    >
      {notice ? (
        <p className={styles.formAlert} role="alert">
          {notice}
        </p>
      ) : null}
      <label className={styles.field} htmlFor="area-email">
        <span className={styles.fieldLabel}>Email del pass</span>
        <input
          ref={inputRef}
          id="area-email"
          className={styles.input}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "area-email-error" : "area-email-note"}
          required
        />
        {error ? (
          <span id="area-email-error" className={styles.fieldError}>
            {error}
          </span>
        ) : null}
      </label>
      <p id="area-email-note" className={styles.note}>
        Ti mandiamo un link: niente password, niente account.
      </p>
      <button className={styles.cta} type="submit" disabled={pending}>
        {pending ? "Invio…" : "Mandami il link"}
      </button>
    </form>
  );
}
