"use client";

import { useActionState } from "react";
import { issuePassAtDesk, type IssueState } from "@/lib/admin/pass-actions";
import styles from "../admin.module.css";
import pass from "./abbonamenti.module.css";

const initial: IssueState = { status: "idle" };

export function IssueForm({ competitionId }: { competitionId: string }) {
  const [state, action, pending] = useActionState(issuePassAtDesk, initial);
  const failed = state.status === "error";

  return (
    <div className={pass.issue}>
      <form className={styles.form} action={action} aria-busy={pending}>
        <input type="hidden" name="competitionId" value={competitionId} />
        <label className={styles.label}>
          Nome e cognome
          <input
            className={styles.input}
            name="holderName"
            autoComplete="off"
            defaultValue={failed ? state.holderName : ""}
            key={state.status === "done" ? state.code : "holder"}
            required
          />
        </label>
        <label className={styles.label}>
          Email
          <input
            className={styles.input}
            type="email"
            name="email"
            autoComplete="off"
            defaultValue={failed ? state.email : ""}
            key={state.status === "done" ? `${state.code}-email` : "email"}
            required
          />
        </label>
        {failed ? (
          <p className={pass.alert} role="alert">
            {state.message}
          </p>
        ) : null}
        <button className={styles.button} type="submit" disabled={pending}>
          {pending ? "Emissione…" : "Emetti il pass"}
        </button>
      </form>
      {state.status === "done" ? (
        <div className={pass.issued} role="status">
          <p className={pass.issuedLabel}>Pass di {state.holderName}</p>
          <p className={pass.issuedCode}>{state.code}</p>
          <p className={pass.muted}>
            {state.emailSent
              ? "Email inviata. Se tarda, stampa il foglio da qui."
              : "L'email non è partita: stampa il foglio e consegnalo."}
          </p>
          <a className={styles.button} href={state.printPath} target="_blank" rel="noreferrer">
            Apri la stampa
          </a>
        </div>
      ) : null}
    </div>
  );
}
