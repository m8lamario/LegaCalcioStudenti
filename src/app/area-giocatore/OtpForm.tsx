"use client";

import { useState, useTransition } from "react";
import { requestPlayerOtpAction, verifyPlayerOtpAction } from "@/lib/player-auth/actions";
import styles from "@/app/admin/admin.module.css";

export function OtpForm({
  options,
}: {
  options: { registrationId: string; editionId: string; label: string }[];
}) {
  const [pending, start] = useTransition();
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  if (options.length === 0) {
    return <p className={styles.message}>Nessuna iscrizione importata disponibile per il collegamento OTP.</p>;
  }

  return (
    <div>
      <form
        className={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          start(async () => {
            try {
              const result = await requestPlayerOtpAction(form);
              setChallengeId(result.challengeId);
              setMessage("Se l'iscrizione è collegabile, il codice è stato inviato all'email di iscrizione.");
            } catch (error) {
              setMessage(error instanceof Error ? error.message : "Richiesta OTP non riuscita.");
            }
          });
        }}
      >
        <label className={styles.label}>
          Iscrizione
          <select
            className={styles.select}
            name="registrationId"
            required
            onChange={(event) => {
              const option = options.find((item) => item.registrationId === event.target.value);
              const hidden = event.currentTarget.form?.elements.namedItem("editionId");
              if (hidden && hidden instanceof HTMLInputElement && option) hidden.value = option.editionId;
            }}
          >
            {options.map((option) => (
              <option key={option.registrationId} value={option.registrationId}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <input type="hidden" name="editionId" defaultValue={options[0]?.editionId ?? ""} />
        <button className={styles.button} type="submit" disabled={pending}>
          Richiedi codice
        </button>
      </form>
      {challengeId ? (
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            start(async () => {
              try {
                await verifyPlayerOtpAction(form);
                setMessage("Account collegato.");
              } catch (error) {
                setMessage(error instanceof Error ? error.message : "Codice non valido.");
              }
            });
          }}
        >
          <input type="hidden" name="challengeId" value={challengeId} />
          <input type="hidden" name="editionId" value={options[0]?.editionId ?? ""} />
          <label className={styles.label}>
            Codice
            <input className={styles.input} name="code" required />
          </label>
          <button className={styles.button} type="submit" disabled={pending}>
            Verifica codice
          </button>
        </form>
      ) : null}
      {message ? <p className={styles.message}>{message}</p> : null}
    </div>
  );
}
