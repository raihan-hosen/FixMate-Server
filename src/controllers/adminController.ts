import type { NextFunction, Request, Response } from "express";
import { ObjectId } from "mongodb";
import {
  getBookingsCollection,
  getPaymentsCollection,
  getServicesCollection,
  getUserCollection,
} from "../config/db.js";
import type { ApprovalStatus, BookingStatus, UserRole } from "../types/models.js";

const ROLES: UserRole[] = ["customer", "technician", "admin"];
const APPROVAL_STATUSES: ApprovalStatus[] = ["pending", "approved", "rejected"];
const BOOKING_STATUSES: BookingStatus[] = [
  "requested",
  "accepted",
  "rejected",
  "in-progress",
  "completed",
  "cancelled",
];

function parseObjectId(id: string): ObjectId | null {
  return ObjectId.isValid(id) ? new ObjectId(id) : null;
}

async function computeTotalRevenue(): Promise<number> {
  const [result] = await getPaymentsCollection()
    .aggregate<{ totalRevenue: number }>([
      { $match: { paymentStatus: "paid" } },
      { $group: { _id: null, totalRevenue: { $sum: "$amount" } } },
    ])
    .toArray();
  return result?.totalRevenue ?? 0;
}

/** GET /api/admin/stats */
export async function getAdminStats(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [totalUsers, totalTechnicians, pendingServices, totalBookings, totalRevenue] = await Promise.all([
      getUserCollection().countDocuments({}),
      getUserCollection().countDocuments({ role: "technician" }),
      getServicesCollection().countDocuments({ approvalStatus: "pending" }),
      getBookingsCollection().countDocuments({}),
      computeTotalRevenue(),
    ]);

    res.status(200).json({
      success: true,
      data: { totalUsers, totalTechnicians, pendingServices, totalBookings, totalRevenue },
    });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/users */
export async function getAllUsers(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const users = await getUserCollection().find({}).sort({ createdAt: -1 }).toArray();
    res.status(200).json({ success: true, data: users });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/admin/users/:id/role — admins cannot change their own role. */
export async function updateUserRole(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const role = (req.body as { role?: unknown })?.role;
    if (typeof role !== "string" || !ROLES.includes(role as UserRole)) {
      res.status(400).json({ success: false, message: `role must be one of: ${ROLES.join(", ")}` });
      return;
    }

    const objectId = parseObjectId(req.params.id as string);
    const target = objectId
      ? await getUserCollection().findOne({ _id: objectId })
      : await getUserCollection().findOne({ _id: req.params.id as string });
    if (!target) {
      res.status(404).json({ success: false, message: "User not found" });
      return;
    }

    const isSelf =
      String(target._id) === req.user?.userId || target.email === req.user?.email;
    if (isSelf) {
      res.status(400).json({ success: false, message: "You cannot change your own role" });
      return;
    }

    const updated = await getUserCollection().findOneAndUpdate(
      { _id: target._id },
      { $set: { role: role as UserRole, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/services — optional ?approvalStatus=..., pending first. */
export async function getAdminServices(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = {};
    const approvalStatus = req.query.approvalStatus;
    if (typeof approvalStatus === "string" && approvalStatus) {
      if (!APPROVAL_STATUSES.includes(approvalStatus as ApprovalStatus)) {
        res.status(400).json({ success: false, message: `Invalid approvalStatus filter: ${approvalStatus}` });
        return;
      }
      filter.approvalStatus = approvalStatus;
    }

    const services = await getServicesCollection()
      .aggregate([
        { $match: filter },
        {
          $addFields: {
            _approvalPriority: {
              $cond: [{ $eq: ["$approvalStatus", "pending"] }, 0, 1],
            },
          },
        },
        { $sort: { _approvalPriority: 1, createdAt: -1 } },
        { $unset: "_approvalPriority" },
      ])
      .toArray();

    res.status(200).json({ success: true, data: services });
  } catch (err) {
    next(err);
  }
}

/** PATCH /api/admin/services/:id/approval — approve or reject a service. */
export async function updateServiceApproval(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const approvalStatus = (req.body as { approvalStatus?: unknown })?.approvalStatus;
    if (approvalStatus !== "approved" && approvalStatus !== "rejected") {
      res.status(400).json({ success: false, message: "approvalStatus must be 'approved' or 'rejected'" });
      return;
    }

    const objectId = parseObjectId(req.params.id as string);
    if (!objectId) {
      res.status(404).json({ success: false, message: "Service not found" });
      return;
    }

    const updated = await getServicesCollection().findOneAndUpdate(
      { _id: objectId },
      { $set: { approvalStatus } },
      { returnDocument: "after" },
    );
    if (!updated) {
      res.status(404).json({ success: false, message: "Service not found" });
      return;
    }

    res.status(200).json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/bookings — read-only, optional ?status=... filter. */
export async function getAdminBookings(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const filter: Record<string, unknown> = {};
    const status = req.query.status;
    if (typeof status === "string" && status) {
      if (!BOOKING_STATUSES.includes(status as BookingStatus)) {
        res.status(400).json({ success: false, message: `Invalid status filter: ${status}` });
        return;
      }
      filter.status = status;
    }

    const bookings = await getBookingsCollection().find(filter).sort({ createdAt: -1 }).toArray();
    res.status(200).json({ success: true, data: bookings });
  } catch (err) {
    next(err);
  }
}

/** GET /api/admin/payments — all payments + computed total revenue. */
export async function getAdminPayments(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const [payments, totalRevenue] = await Promise.all([
      getPaymentsCollection().find({}).sort({ paidAt: -1 }).toArray(),
      computeTotalRevenue(),
    ]);
    res.status(200).json({ success: true, data: { payments, totalRevenue } });
  } catch (err) {
    next(err);
  }
}
