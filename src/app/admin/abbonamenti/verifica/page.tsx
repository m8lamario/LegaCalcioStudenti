import { requireUser } from "@/lib/auth/guards";
import { AdminRoute } from "../../AdminRoute";
import styles from "../../admin.module.css";
import pass from "../abbonamenti.module.css";
import { GateCheck } from "./GateCheck";

export default function AdminGatePage() {
  return (
    <AdminRoute>
      <Content />
    </AdminRoute>
  );
}

async function Content() {
  await requireUser();
  return (
    <section className={pass.gatePage}>
      <h1 className={styles.title}>Verifica pass</h1>
      <p className={styles.message}>Serata di oggi, ora di Roma.</p>
      <GateCheck />
    </section>
  );
}
