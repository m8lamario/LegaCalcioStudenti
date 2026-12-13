import type Stripe from "stripe";
import { activatePass, closePass } from "@/lib/pass/store";
import { getStripe } from "@/lib/pass/stripe";

async function onSessionPaid(session: Stripe.Checkout.Session) {
  const passId = session.metadata?.passId;
  if (!passId || session.payment_status !== "paid") return;
  await activatePass(passId, session.id);
}

async function onChargeRefunded(stripe: Stripe, charge: Stripe.Charge) {
  if (!charge.refunded) return;
  const intentId =
    typeof charge.payment_intent === "string" ? charge.payment_intent : charge.payment_intent?.id;
  if (!intentId) return;
  const intent = await stripe.paymentIntents.retrieve(intentId);
  const passId = intent.metadata?.passId;
  if (passId) await closePass(passId, "refunded");
}

export async function POST(request: Request) {
  const stripe = getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) {
    return new Response("Pagamenti non configurati", { status: 503 });
  }

  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Firma mancante", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await request.text(), signature, secret);
  } catch {
    return new Response("Firma non valida", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded":
        await onSessionPaid(event.data.object);
        break;
      case "charge.refunded":
        await onChargeRefunded(stripe, event.data.object);
        break;
      default:
        break;
    }
  } catch (error) {
    console.error(`[pass] Webhook ${event.type} non elaborato`, error);
    return new Response("Errore", { status: 500 });
  }

  return Response.json({ received: true });
}
