# FixMate Architecture

Two independent repositories: `client/` (Next.js, port 3000) and `server/` (Express, port 5000). No monorepo workspace or shared root lockfile.

## MongoDB collections (app data, via native driver — see `src/config/db.ts`, `src/types/models.ts`)

| Collection | Purpose |
|---|---|
| `user` | BetterAuth users plus FixMate profile fields — role, phone, area, bio, image. |
| `services` | Bookable services offered by providers — title, description, price, duration, category, images, availability. |
| `bookings` | A user's booking of a service — service/provider refs, scheduled time, status, notes. |
| `payments` | Payment records per booking — amount, currency, Stripe payment-intent/charge IDs, status, timestamps. |

## BetterAuth collections (auth, managed by BetterAuth)

| Collection | Purpose |
|---|---|
| `user` | Auth identity — email, name, email-verified flag. |
| `session` | Login sessions — token, expiry, IP/user-agent, user ref. |
| `account` | Linked credentials/OAuth accounts — provider, account id, tokens. |
| `verification` | Email verification / OTP tokens — identifier, value, expiry. |

## JWT boundary

BetterAuth owns browser sessions (cookies). The API server does **not** trust them directly: protected server routes require a short-lived JWT signed with `JWT_SECRET`, issued after BetterAuth authentication. The client sends it as `Authorization: Bearer <token>`; the server verifies signature/expiry and loads the app `users` record by the token subject. Never expose `JWT_SECRET` to the client.

## Stripe flow

1. Client (publishable key: `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`) creates a booking, then asks the server (`STRIPE_SECRET_KEY`) to create a PaymentIntent.
2. Client confirms payment with Stripe.js.
3. Stripe calls the server webhook (`STRIPE_WEBHOOK_SECRET` verifies the signature); the server marks the `payments` record and the linked `bookings` record paid/confirmed. Webhook events — not the browser redirect — are the source of truth.

## ImgBB uploads

Images go to ImgBB, not server disk/DB. The browser can upload directly with `NEXT_PUBLIC_IMGBB_API_KEY`, or the server proxies uploads with `IMGBB_API_KEY`. Only the returned ImgBB URL is stored — e.g. on `services` images or user avatars.
