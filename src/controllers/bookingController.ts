import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import { getBookingsCollection, getServicesCollection } from "../config/db.js";
import type { Booking, BookingStatus } from "../types/models.js";

const ACTIVE_STATUSES: Booking["status"][] = ["requested", "accepted", "in-progress"];

function parseObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

/** POST /api/bookings — customer only; snapshots the service, blocks duplicates. */
export async function createBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = (req.body ?? {}) as {
      serviceId?: unknown;
      address?: unknown;
      preferredDate?: unknown;
      problemDescription?: unknown;
      customerPhone?: unknown;
    };

    if (typeof body.serviceId !== "string" || !body.serviceId) {
      res.status(400).json({ success: false, message: "serviceId is required" });
      return;
    }
    const serviceObjectId = parseObjectId(body.serviceId);
    if (!serviceObjectId) {
      res.status(404).json({ success: false, message: "Service not found or not available" });
      return;
    }

    const service = await getServicesCollection().findOne({
      _id: serviceObjectId,
      approvalStatus: "approved",
      isAvailable: true,
    });
    if (!service) {
      res.status(404).json({ success: false, message: "Service not found or not available" });
      return;
    }

    if (service.technicianEmail === req.user?.email) {
      res.status(403).json({ success: false, message: "You cannot book your own service" });
      return;
    }

    if (typeof body.address !== "string" || !body.address.trim()) {
      res.status(400).json({ success: false, message: "address is required" });
      return;
    }

    const preferredDate = new Date(body.preferredDate as string);
    if (typeof body.preferredDate !== "string" || Number.isNaN(preferredDate.getTime())) {
      res.status(400).json({ success: false, message: "preferredDate must be a valid date" });
      return;
    }
    const day = new Date(preferredDate);
    day.setHours(0, 0, 0, 0);
    if (day < startOfToday()) {
      res.status(400).json({ success: false, message: "preferredDate must be today or in the future" });
      return;
    }

    if (typeof body.problemDescription !== "string" || body.problemDescription.trim().length < 20) {
      res.status(400).json({
        success: false,
        message: "problemDescription must be at least 20 characters",
      });
      return;
    }

    const duplicate = await getBookingsCollection().findOne({
      customerEmail: req.user?.email,
      serviceId: service._id,
      status: { $in: ACTIVE_STATUSES },
    });
    if (duplicate) {
      res.status(409).json({
        success: false,
        message: "You already have an active booking for this service",
      });
      return;
    }

    const now = new Date();
    const booking: Booking = {
      serviceId: service._id,
      serviceTitle: service.title,
      serviceCategory: service.category,
      serviceImage: service.image,
      basePrice: service.basePrice,
      estimatedDuration: service.estimatedDuration,
      serviceMode: service.serviceMode,
      technicianId: service.technicianId,
      technicianName: service.technicianName,
      technicianEmail: service.technicianEmail,
      customerId: req.user?.userId,
      customerName: req.user?.name ?? "",
      customerEmail: req.user?.email ?? "",
      customerPhone: typeof body.customerPhone === "string" ? body.customerPhone : undefined,
      address: body.address.trim(),
      preferredDate,
      problemDescription: body.problemDescription.trim(),
      status: "requested",
      finalAmount: service.basePrice,
      paymentStatus: "unpaid",
      createdAt: now,
      updatedAt: now,
      statusHistory: [{ status: "requested", changedAt: now.toISOString() }],
    };

    const result = await getBookingsCollection().insertOne(booking);
    const created = await getBookingsCollection().findOne({ _id: result.insertedId });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    next(err);
  }
}

/** GET /api/bookings/my — customer's own bookings only. */
export async function getMyBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bookings = await getBookingsCollection()
      .find({ customerEmail: req.user?.email })
      .sort({ createdAt: -1 })
      .toArray();
    res.status(200).json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
}

/** Load a booking by id; returns null after responding 404. */
async function getBookingOr404(req: Request, res: Response): Promise<Booking | null> {
  const objectId = parseObjectId(req.params.id as string);
  if (!objectId) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }
  const booking = await getBookingsCollection().findOne({ _id: objectId });
  if (!booking) {
    res.status(404).json({ success: false, message: "Booking not found" });
    return null;
  }
  return booking;
}

/** PATCH /api/bookings/:id/cancel — owner only, only while status is 'requested'. */
export async function cancelBooking(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await getBookingOr404(req, res);
    if (!booking) return;

    if (booking.customerEmail !== req.user?.email) {
      res.status(403).json({ success: false, message: "You can only cancel your own bookings" });
      return;
    }
    if (booking.status !== "requested") {
      res.status(400).json({
        success: false,
        message: `Only requested bookings can be cancelled (current status: ${booking.status})`,
      });
      return;
    }

    const updatedAt = new Date();
    const updated = await getBookingsCollection().findOneAndUpdate(
      { _id: booking._id },
      {
        $set: { status: "cancelled" as const, updatedAt },
        $push: {
          statusHistory: { status: "cancelled", changedAt: updatedAt.toISOString() },
        },
      },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

// ----- Technician-protected handlers ---------------------------------------

const ALL_STATUSES: BookingStatus[] = [
  "requested",
  "accepted",
  "rejected",
  "in-progress",
  "completed",
  "cancelled",
];

/** Strict pipeline: only these transitions are legal; terminal states have none. */
const ALLOWED_TRANSITIONS: Record<BookingStatus, BookingStatus[]> = {
  requested: ["accepted", "rejected"],
  accepted: ["in-progress"],
  "in-progress": ["completed"],
  completed: [],
  cancelled: [],
  rejected: [],
};

/** GET /api/bookings/technician — technician's jobs, optional ?status= filter. */
export async function getTechnicianBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = { technicianEmail: req.user?.email };
    const status = req.query.status;
    if (typeof status === "string" && status) {
      if (!ALL_STATUSES.includes(status as BookingStatus)) {
        res.status(400).json({ success: false, message: `Invalid status filter: ${status}` });
        return;
      }
      filter.status = status;
    }

    const bookings = await getBookingsCollection()
      .find(filter)
      .sort({ createdAt: -1 })
      .toArray();
    res.status(200).json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/bookings/:id/status — owner technician only; enforces the transition pipeline. */
export async function updateBookingStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await getBookingOr404(req, res);
    if (!booking) return;

    if (booking.technicianEmail !== req.user?.email) {
      res.status(403).json({ success: false, message: "You can only update your own bookings" });
      return;
    }

    const body = (req.body ?? {}) as { status?: unknown; finalAmount?: unknown };
    const target = body.status;
    if (typeof target !== "string" || !ALL_STATUSES.includes(target as BookingStatus)) {
      res.status(400).json({ success: false, message: "A valid target status is required" });
      return;
    }

    if (!ALLOWED_TRANSITIONS[booking.status].includes(target as BookingStatus)) {
      res.status(400).json({
        success: false,
        message: `Invalid status transition: ${booking.status} → ${target}`,
      });
      return;
    }

    let finalAmount = booking.finalAmount;
    if (body.finalAmount !== undefined) {
      if (typeof body.finalAmount !== "number" || body.finalAmount <= 0) {
        res.status(400).json({ success: false, message: "finalAmount must be greater than 0" });
        return;
      }
      finalAmount = body.finalAmount;
    }
    if (target === "completed" && !(finalAmount > 0)) {
      res.status(400).json({ success: false, message: "finalAmount must be greater than 0 to complete a booking" });
      return;
    }

    const updated = await getBookingsCollection().findOneAndUpdate(
      { _id: booking._id },
      { $set: { status: target as BookingStatus, finalAmount, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/bookings/:id/rating — customer only; only completed+paid bookings can be rated. */
export async function setBookingRating(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const booking = await getBookingOr404(req, res);
    if (!booking) return;

    if (booking.customerEmail !== req.user?.email) {
      res.status(403).json({ success: false, message: "You can only rate your own bookings" });
      return;
    }
    if (booking.status !== "completed" || booking.paymentStatus !== "paid") {
      res.status(400).json({ success: false, message: "Only completed and paid bookings can be rated" });
      return;
    }

    const body = req.body as { rating?: number; review?: string };
    const rating = body.rating;
    if (typeof rating !== "number" || !Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({ success: false, message: "rating must be an integer between 1 and 5" });
      return;
    }
    const review = typeof body.review === "string" ? body.review.trim() : "";

    const updated = await getBookingsCollection().findOneAndUpdate(
      { _id: booking._id },
      { $set: { rating, review, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** GET /api/bookings/ratings — all bookings that have a rating (for average rating display). */
export async function getRatedBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const bookings = await getBookingsCollection()
      .find({ rating: { $exists: true } })
      .toArray();
    const rated = bookings.filter((b) => typeof b.rating === "number");
    res.status(200).json({ success: true, data: rated });
  } catch (err) {
    next(err);
  }
}

/** GET /api/bookings/:id — get a single booking by ID. */
export async function getBookingById(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { id } = req.params;
    const objectId = parseObjectId(id);
    if (!objectId) {
      res.status(404).json({ success: false, message: "Booking not found" });
      return;
    }
    const booking = await getBookingsCollection().findOne({ _id: objectId });
    if (!booking) {
      res.status(404).json({ success: false, message: "Booking not found" });
      return;
    }
    res.status(200).json({ success: true, data: booking });
  } catch (err) {
    next(err);
  }
}
