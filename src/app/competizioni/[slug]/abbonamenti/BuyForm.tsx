"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "@/components/CupPage/CupSubpage.module.css";
import { startCheckout, type CheckoutState } from "./actions";

export function BuyForm({
  slug,
  cancelled = false,
  defaults,
}: {
  slug: string;
  cancelled?: boolean;
  defaults?: { holderName: string; email: string };
}) {
  const [state, action, pending] = useActionState<CheckoutState, FormData>(startCheckout, {
    status: "idle",
    message: null,
    fieldErrors: {},
    values: defaults ?? { holderName: "", email: "" },
  });
  const [open, setOpen] = useState(cancelled);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.fieldErrors.holderName) nameRef.current?.focus();
    else if (state.fieldErrors.email) emailRef.current?.focus();
  }, [state]);

  if (!open) {
    return (
      <button
        className={styles.cta}
        type="button"
        onClick={() => {
          setOpen(true);
          window.requestAnimationFrame(() => nameRef.current?.focus());
        }}
      >
        Prendi il pass
      </button>
    );
  }

  const alert = state.message ?? (cancelled && state.status === "idle" ? "Il pagamento non è andato a buon fine." : null);

  return (
    <form className={styles.buyForm} action={action} noValidate aria-busy={pending} id="acquisto">
      <input type="hidden" name="slug" value={slug} />
      {alert ? (
        <p className={styles.formAlert} role="alert">
          {alert}
        </p>
      ) : null}
      <label className={styles.field} htmlFor="pass-name">
        <span className={styles.fieldLabel}>Nome e cognome del titolare</span>
        <input
          ref={nameRef}
          id="pass-name"
          className={styles.input}
          name="holderName"
          autoComplete="name"
          maxLength={120}
          defaultValue={state.values.holderName}
          aria-invalid={state.fieldErrors.holderName ? true : undefined}
          aria-describedby={state.fieldErrors.holderName ? "pass-name-error" : undefined}
          required
        />
        {state.fieldErrors.holderName ? (
          <span id="pass-name-error" className={styles.fieldError}>
            {state.fieldErrors.holderName}
          </span>
        ) : null}
      </label>
      <label className={styles.field} htmlFor="pass-email">
        <span className={styles.fieldLabel}>Email</span>
        <input
          ref={emailRef}
          id="pass-email"
          className={styles.input}
          type="email"
          name="email"
          autoComplete="email"
          inputMode="email"
          maxLength={254}
          defaultValue={state.values.email}
          aria-invalid={state.fieldErrors.email ? true : undefined}
          aria-describedby={state.fieldErrors.email ? "pass-email-error" : "pass-email-note"}
          required
        />
        {state.fieldErrors.email ? (
          <span id="pass-email-error" className={styles.fieldError}>
            {state.fieldErrors.email}
          </span>
        ) : null}
      </label>
      <p id="pass-email-note" className={styles.note}>
        Nome ed email servono a emettere il pass e a mandartelo in posta. Il pagamento si apre sul
        sito di Stripe. <Link href="/privacy">Informativa privacy</Link>.
      </p>
      <button className={styles.cta} type="submit" disabled={pending}>
        {pending ? "Ti stiamo portando al pagamento…" : "Vai al pagamento"}
      </button>
    </form>
  );
}
