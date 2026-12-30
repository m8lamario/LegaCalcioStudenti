import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isPlayerAccountsEnabled } from "@/lib/integrations/flags";
import styles from "@/app/admin/login/login.module.css";
import { PlayerCheckEmail } from "./CheckEmail";

export const metadata: Metadata = {
  title: "Area giocatore — Lega Calcio Studenti",
  robots: { index: false, follow: false },
};

export default function PlayerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  return (
    <Suspense fallback={<p className={styles.note}>Caricamento…</p>}>
      <LoginForm searchParams={searchParams} />
    </Suspense>
  );
}

async function LoginForm({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string }>;
}) {
  await connection();
  if (!isPlayerAccountsEnabled()) notFound();
  const { sent } = await searchParams;
  return (
    <section className={styles.page}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Area giocatore</p>
        <h1 className={styles.title}>Accesso</h1>
        {sent ? (
          <PlayerCheckEmail />
        ) : (
          <form className={styles.form} action="/api/player/login" method="post">
            <label className={styles.label} htmlFor="email">
              Email
            </label>
            <input
              id="email"
              className={styles.input}
              type="email"
              name="email"
              autoComplete="email"
              required
            />
            <button className={styles.button} type="submit">
              Invia link di accesso
            </button>
          </form>
        )}
      </div>
    </section>
  );
}
