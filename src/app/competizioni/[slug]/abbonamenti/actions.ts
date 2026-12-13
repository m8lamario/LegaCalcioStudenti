"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { competitions, passOffers } from "@/db/schema";
import { consumeRateLimit } from "@/lib/auth/rate-limit";
import { getAppUrl } from "@/lib/env";
import { romeDayBounds } from "@/lib/live/rome-day";
import { offerState } from "@/lib/pass/pricing";
import { attachStripeSession, createPendingPass } from "@/lib/pass/store";
import { getStripe } from "@/lib/pass/stripe";

export type CheckoutState = {
  status: "idle" | "error";
  message: string | null;
  fieldErrors: { holderName?: string; email?: string };
  values: { holderName: string; email: string };
};

const schema = z.object({
  holderName: z.string().trim().min(2, "Scrivi nome e cognome.").max(120, "Il nome è troppo lungo."),
  email: z.email("Scrivi un'email valida.").max(254, "L'email è troppo lunga."),
});

async function requestIp() {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";
}

export async function startCheckout(_prev: CheckoutState, form: FormData): Promise<CheckoutState> {
  const values = {
    holderName: String(form.get("holderName") ?? "").trim(),
    email: String(form.get("email") ?? "").trim(),
  };
  const slug = String(form.get("slug") ?? "");
  const fail = (message: string | null, fieldErrors: CheckoutState["fieldErrors"] = {}) => ({
    status: "error" as const,
    message,
    fieldErrors,
    values,
  });

  const parsed = schema.safeParse(values);
  if (!parsed.success) {
    const fieldErrors: CheckoutState["fieldErrors"] = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path[0];
      if ((key === "holderName" || key === "email") && !fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }
    return fail(null, fieldErrors);
  }

  if (!consumeRateLimit(`checkout:${await requestIp()}`, 10, 15 * 60 * 1000)) {
    return fail("Troppi tentativi ravvicinati. Riprova tra qualche minuto.");
  }

  const [row] = await getDb()
    .select({ competition: competitions, offer: passOffers })
    .from(passOffers)
    .innerJoin(competitions, eq(passOffers.competitionId, competitions.id))
    .where(and(eq(competitions.slug, slug), eq(competitions.status, "published")))
    .limit(1);
  if (!row || offerState(row.offer, romeDayBounds().day) !== "selling") {
    return fail("La vendita è chiusa.");
  }

  const stripe = getStripe();
  if (!stripe) {
    return fail("Il pagamento online non è attivo: il pass si prende alla cassa del campo.");
  }

  const pending = await createPendingPass({
    competitionId: row.competition.id,
    holderName: parsed.data.holderName,
    email: parsed.data.email,
    priceCents: row.offer.priceCents,
  });

  const base = `${getAppUrl()}/competizioni/${row.competition.slug}/abbonamenti`;
  let url: string | null = null;
  try {
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      locale: "it",
      customer_email: parsed.data.email,
      client_reference_id: pending.id,
      metadata: { passId: pending.id, competition: row.competition.slug },
      payment_intent_data: { metadata: { passId: pending.id } },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "eur",
            unit_amount: row.offer.priceCents,
            product_data: {
              name: `Pass gironi · ${row.competition.name}`,
              description: `Titolare: ${parsed.data.holderName}`,
            },
          },
        },
      ],
      success_url: `${base}?esito=ok&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${base}?esito=annullato&ref=${pending.id}`,
    });
    await attachStripeSession(pending.id, session.id);
    url = session.url;
  } catch (error) {
    console.error("[pass] Checkout non creato", error);
  }
  if (!url) return fail("Il pagamento non risponde. Riprova tra un momento.");
  redirect(url);
}
