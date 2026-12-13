"use client";

import { useState } from "react";
import { revokePass } from "@/lib/admin/pass-actions";
import styles from "../admin.module.css";
import pass from "./abbonamenti.module.css";

export function RevokeButton({ passId, holderName }: { passId: string; holderName: string }) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button className={styles.danger} type="button" onClick={() => setAsking(true)}>
        Revoca
      </button>
    );
  }

  return (
    <form action={revokePass} className={pass.confirm}>
      <input type="hidden" name="passId" value={passId} />
      <p>Revocare il pass di {holderName}? Al cancello risulterà non valido.</p>
      <div className={pass.rowActions}>
        <button className={styles.danger} type="submit">
          Sì, revoca
        </button>
        <button className={styles.logout} type="button" onClick={() => setAsking(false)}>
          Annulla
        </button>
      </div>
    </form>
  );
}
