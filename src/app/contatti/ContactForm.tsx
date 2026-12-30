"use client";

import { useActionState } from "react";
import Link from "next/link";
import { sendContactMessage, type ContactFormState } from "./actions";
import styles from "./page.module.css";

const initialState: ContactFormState = { ok: false, error: null };

export function ContactForm() {
  const [state, formAction, pending] = useActionState(
    sendContactMessage,
    initialState,
  );

  if (state.ok) {
    return (
      <p className={styles.success} role="status">
        Messaggio inviato. Ti rispondiamo all&apos;email che hai indicato.
      </p>
    );
  }

  return (
    <form className={styles.form} action={formAction} noValidate aria-busy={pending}>
      <div className={styles.honeypot} aria-hidden="true">
        <label htmlFor="contact-website">Sito web</label>
        <input
          id="contact-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      <label className={styles.field} htmlFor="contact-name">
        <span className={styles.channelLabel}>Nome</span>
        <input
          id="contact-name"
          className={styles.input}
          name="name"
          type="text"
          autoComplete="name"
          maxLength={80}
          required
        />
      </label>

      <label className={styles.field} htmlFor="contact-email">
        <span className={styles.channelLabel}>Email</span>
        <input
          id="contact-email"
          className={styles.input}
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
        />
      </label>

      <label className={styles.field} htmlFor="contact-message">
        <span className={styles.channelLabel}>Messaggio</span>
        <textarea
          id="contact-message"
          className={styles.textarea}
          name="message"
          maxLength={4000}
          rows={6}
          required
        />
      </label>

      {state.error ? (
        <p className={styles.error} role="alert">
          {state.error}
        </p>
      ) : null}

      <button className={styles.submit} type="submit" disabled={pending}>
        <span>{pending ? "Invio…" : "Invia messaggio"}</span>
        <span className={styles.submitArrow} aria-hidden="true">
          →
        </span>
      </button>

      <p className={styles.formNote}>
        I dati servono solo per rispondere e arrivano a{" "}
        <a href="mailto:marketing@estudentsleague.com">marketing@estudentsleague.com</a>.
        Leggi l&apos;
        <Link href="/privacy">informativa privacy</Link>.
      </p>
    </form>
  );
}
