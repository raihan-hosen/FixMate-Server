import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import type Stripe from "stripe";
import { getBookingsCollection, getPaymentsCollection } from "../config/db.js";
import { getStripe, getWebhookSecret } from "../config/stripe.js";
import type { Booking, Payment } from "../types/models.js";

function parseObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === 11000
  );
}

/**
 * Idempotent payment save shared by the verify endpoint AND the webhook.
 * The unique index on payments.stripeSessionId guarantees a Checkout
 * Session can never be recorded twice, even if both pathways race.
 * Returns the payment document (new or existing), or null when the
 * session carries no usable booking reference / booking is gone.
 */
export async function savePaidPayment(session: Stripe.Checkout.Session): Promise<Payment | null> {
  const bookingIdRaw = session.metadata?.bookingId;
  if (!bookingIdRaw) return null;
  const bookingObjectId = parseObjectId(bookingIdRaw);
  if (!bookingObjectId) return null;

  const booking = await getBookingsCollection().findOne({ _id: bookingObjectId });
  if (!booking) return null;

  const payments = getPaymentsCollection();

  const existing = await payments.findOne({ stripeSessionId: session.id });
  if (existing) return existing;

  const paymentIntentId =
    typeof session.payment_intent === "string"
      ? session.payment_intent
      : (session.payment_intent?.id ?? session.id);

  const payment: Payment = {
    bookingId: booking._id as ObjectId,
    serviceTitle: booking.serviceTitle,
    customerId: booking.customerId,
    customerName: booking.customerName,
    customerEmail: booking.customerEmail,
    technicianId: booking.technicianId,
    technicianName: booking.technicianName,
    technicianEmail: booking.technicianEmail,
    amount: session.amount_total != null ? session.amount_total / 100 : booking.finalAmount,
    currency: "usd",
    transactionId: paymentIntentId,
    stripeSessionId: session.id,
    paymentStatus: "paid",
    paidAt: new Date(),
  };

  let saved: Payment;
  try {
    const result = await payments.insertOne(payment);
    saved = (await payments.findOne({ _id: result.insertedId })) ?? payment;
  } catch (err) {
    if (!isDuplicateKeyError(err)) throw err;
    // Lost the race with the verify endpoint / a retried webhook — fetch existing.
    const raced = await payments.findOne({ stripeSessionId: session.id });
    if (!raced) throw err;
    saved = raced;
  }

  if (booking.paymentStatus !== "paid") {
    await getBookingsCollection().updateOne(
      { _id: booking._id },
      { $set: { paymentStatus: "paid", updatedAt: new Date() } },
    );
  }

  return saved;
}

async function loadOwnedBooking(
  req: Request,
  res: Response,
  bookingIdRaw: unknown,
): Promise<Booking | null> {
  if (typeof bookingIdRaw !== "string" || !bookingIdRaw) {
    res.status(400).json({ success: false, message: "bookingId is required" });
    return null;
  }
  const objectId = parseObjectId(bookingIdRaw);
  if (!objectId) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }
  const booking = await getBookingsCollection().findOne({ _id: objectId });
  if (!booking) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }
  if (booking.customerEmail !== req.user?.email) {
    res.status(403).json({ success: false, message: "You can only pay for your own bookings" });
    return null;
  }
  return booking;
}

/** POST /api/payments/create-checkout-session — customer pays a completed job. */
export async function createCheckoutSession(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await loadOwnedBooking(req, res, (req.body as { bookingId?: unknown })?.bookingId);
    if (!booking) return;

    if (booking.status !== "completed") {
      res.status(400).json({ success: false, message: "Only completed bookings can be paid for" });
      return;
    }
    if (booking.paymentStatus !== "unpaid") {
      res.status(409).json({ success: false, message: "This booking has already been paid" });
      return;
    }
    if (!(booking.finalAmount > 0)) {
      res.status(400).json({ success: false, message: "Booking finalAmount must be greater than 0" });
      return;
    }

    const clientUrl = (process.env.CLIENT_URL ?? "http://localhost:3000").replace(/\/$/, "");
    const session = await getStripe().checkout.sessions.create({
      mode: "payment",
      customer_email: req.user?.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: Math.round(booking.finalAmount * 100),
            product_data: {
              name: booking.serviceTitle,
              description: `${booking.serviceTitle} — FixMate booking`,
            },
          },
        },
      ],
      metadata: {
        bookingId: String(booking._id),
        customerEmail: booking.customerEmail,
      },
      success_url: `${clientUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl}/payment/cancel?booking_id=${String(booking._id)}`,
    });

    res.status(201).json({
      success: true,
      data: { sessionId: session.id, url: session.url },
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/payments/verify?session_id=... — success-page verification (idempotent). */
export async function verifyPayment(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const sessionId = req.query.session_id;
    if (typeof sessionId !== "string" || !sessionId) {
      res.status(400).json({ success: false, message: "session_id query parameter is required" });
      return;
    }

    const session = await getStripe().checkout.sessions.retrieve(sessionId);

    if (session.metadata?.customerEmail && session.metadata.customerEmail !== req.user?.email) {
      res.status(403).json({ success: false, message: "This payment session belongs to another customer" });
      return;
    }

    if (session.payment_status !== "paid") {
      res.status(200).json({
        success: true,
        data: { paid: false, paymentStatus: session.payment_status, bookingId: session.metadata?.bookingId ?? null },
      });
      return;
    }

    const payment = await savePaidPayment(session);
    if (!payment) {
      res.status(404).json({ success: false, message: "Booking for this payment session was not found" });
      return;
    }

    res.status(200).json({
      success: true,
      data: { paid: true, payment },
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/payments/my — customer's payment history. */
export async function getMyPayments(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const payments = await getPaymentsCollection()
      .find({ customerEmail: req.user?.email })
      .sort({ paidAt: -1 })
      .toArray();
    res.status(200).json({ success: true, data: payments });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/payments/webhook — Stripe webhook (raw body, signature-verified).
 * Mounted in app.ts BEFORE express.json() so the raw bytes are intact for
 * stripe.webhooks.constructEvent. Runs the same idempotent savePaidPayment
 * helper as the verify endpoint, so verify + webhook can never double-record.
 */
export async function handleStripeWebhook(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const signature = req.headers["stripe-signature"];
    if (typeof signature !== "string" || !signature) {
      res.status(400).json({ success: false, message: "Missing stripe-signature header" });
      return;
    }

    let event: Stripe.Event;
    try {
      event = getStripe().webhooks.constructEvent(req.body as Buffer, signature, getWebhookSecret());
    } catch (err) {
      console.error("Stripe webhook signature verification failed:", (err as Error).message);
      res.status(400).json({ success: false, message: "Invalid webhook signature" });
      return;
    }

    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        if (session.payment_status === "paid") {
          await savePaidPayment(session);
        }
        break;
      }
      case "checkout.session.expired":
        // Nothing to record — the booking simply remains unpaid.
        break;
      default:
        // Unhandled event types are acknowledged so Stripe stops retrying.
        break;
    }

    res.status(200).json({ success: true, received: true });
  } catch (err) {
    next(err);
  }
}
