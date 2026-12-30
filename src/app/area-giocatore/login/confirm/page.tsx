import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { isPlayerAccountsEnabled } from "@/lib/integrations/flags";
import { confirmPlayerLoginToken } from "@/lib/player-auth/login";
import styles from "@/app/admin/login/login.module.css";

export const metadata: Metadata = {
  title: "Conferma accesso giocatore — Lega Calcio Studenti",
  robots: { index: false, follow: false },
};

export default function ConfirmPlayerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <Suspense fallback={<p className={styles.note}>Verifica del link…</p>}>
      <Confirm searchParams={searchParams} />
    </Suspense>
  );
}

async function Confirm({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  await connection();
  if (!isPlayerAccountsEnabled()) notFound();
  const { token } = await searchParams;
  const result = token ? await confirmPlayerLoginToken(token) : { ok: false, reason: "invalid" };
  return (
    <section className={styles.page}>
      <div className={styles.card}>
        <p className={styles.eyebrow}>Area giocatore</p>
        <h1 className={styles.title}>{result.ok ? "Accesso confermato" : "Link non valido"}</h1>
        <p className={styles.note}>
          {result.ok
            ? "Accesso confermato, puoi chiudere questa pagina."
            : "Questo link è scaduto o è già stato usato."}
        </p>
        {result.ok ? (
          <script
            dangerouslySetInnerHTML={{
              __html: "window.setTimeout(function(){window.close();}, 400);",
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
