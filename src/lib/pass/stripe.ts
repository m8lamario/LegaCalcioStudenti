import Stripe from "stripe";

let client: Stripe | null = null;

/** Senza `STRIPE_SECRET_KEY` la vendita online resta spenta e il pass si prende solo in cassa. */
export function getStripe() {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  client ??= new Stripe(key);
  return client;
}

export function isOnlineSaleConfigured() {
  return Boolean(process.env.STRIPE_SECRET_KEY);
}
