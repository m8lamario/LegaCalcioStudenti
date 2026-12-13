import type { FormResult } from "@/lib/team-form";
import styles from "./CupSubpage.module.css";

const LETTER: Record<FormResult, string> = { W: "V", D: "N", L: "P" };
const WORD: Record<FormResult, string> = { W: "vinta", D: "pareggiata", L: "persa" };
const CLASS: Record<FormResult, string> = {
  W: styles.formW,
  D: styles.formD,
  L: styles.formL,
};

export function FormStrip({ form }: { form: FormResult[] }) {
  if (form.length === 0) return null;
  return (
    <span
      className={styles.form}
      role="img"
      aria-label={`Ultime ${form.length}: ${form.map((result) => WORD[result]).join(", ")}`}
    >
      {form.map((result, index) => (
        <span key={index} className={`${styles.formChip} ${CLASS[result]}`} aria-hidden="true">
          {LETTER[result]}
        </span>
      ))}
    </span>
  );
}
