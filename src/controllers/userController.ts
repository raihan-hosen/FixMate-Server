import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { getUserCollection } from "../config/db.js";
import type { User } from "../types/models.js";

/** Find the current user's document (by JWT userId, falling back to email). */
async function findCurrentUser(req: Request): Promise<User | null> {
  const users = getUserCollection();
  const userId = req.user?.userId;
  if (userId && ObjectId.isValid(userId)) {
    const byId = await users.findOne({ _id: new ObjectId(userId) });
    if (byId) return byId;
  }
  if (userId) {
    const byStringId = await users.findOne({ _id: userId });
    if (byStringId) return byStringId;
  }
  if (req.user?.email) {
    return users.findOne({ email: req.user.email });
  }
  return null;
}

/** GET /api/users/me */
export async function getMyProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await findCurrentUser(req);
    if (!user) {
      res.status(404).json({ success: false, message: "User profile not found" });
      return;
    }
    res.status(200).json({ success: true, data: user });
  } catch (err) {
    next(err);
  }
}

const PROFILE_FIELDS = ["name", "phone", "area", "bio", "image"] as const;
type ProfileField = (typeof PROFILE_FIELDS)[number];

/** PATCH /api/users/profile — allowlisted fields only; role/email can never change here. */
export async function updateMyProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await findCurrentUser(req);
    if (!user) {
      res.status(404).json({ success: false, message: "User profile not found" });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const updates: Partial<Record<ProfileField, string>> = {};
    for (const field of PROFILE_FIELDS) {
      const value = body[field];
      if (value === undefined) continue;
      if (typeof value !== "string") {
        res.status(400).json({ success: false, message: `${field} must be a string` });
        return;
      }
      if (field === "name" && !value.trim()) {
        res.status(400).json({ success: false, message: "name cannot be empty" });
        return;
      }
      updates[field] = value;
    }
    // Deliberately ignore `role` and `email` — no self-escalation via this endpoint.

    const updated = await getUserCollection().findOneAndUpdate(
      { _id: user._id },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** POST /api/users/plan — create a Stripe Checkout (subscription) URL for the Pro plan. */
export async function createProPlanCheckout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { getStripe } = await import("../config/stripe.js");
    const clientUrl = (process.env.CLIENT_URL ?? "http://localhost:3000").replace(/\/$/, "");
    const session = await getStripe().checkout.sessions.create({
      mode: "subscription",
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: "FixMate Pro" },
            unit_amount: 990,
          },
        },
      ],
      success_url: `${clientUrl}/`,
      cancel_url: `${clientUrl}/`,
      metadata: { userId: req.user?.userId ?? "", email: req.user?.email ?? "", plan: "pro" },
    });
    if (!session.url) throw new Error("Stripe did not return a checkout URL");
    res.status(201).json({ success: true, data: { url: session.url } });
  } catch (err) {
    next(err);
  }
}
