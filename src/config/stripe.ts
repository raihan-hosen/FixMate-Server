import Stripe from "stripe";

let stripeClient: Stripe | null = null;

/**
 * Lazily-created Stripe client (test mode keys: sk_test_...).
 * Throws a clear error when STRIPE_SECRET_KEY is not configured.
 */
export function getStripe(): Stripe {
  if (stripeClient) return stripeClient;

  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) {
    throw new Error("STRIPE_SECRET_KEY is not configured (see server/.env.example)");
  }

  stripeClient = new Stripe(secretKey);
  return stripeClient;
}

export function getWebhookSecret(): string {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    throw new Error("STRIPE_WEBHOOK_SECRET is not configured (see server/.env.example)");
  }
  return secret;
}
