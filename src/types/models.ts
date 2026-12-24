import type { ObjectId } from "mongodb";

/** MongoDB collection names (single source of truth). */
export const COLLECTIONS = {
  /** BetterAuth users (singular, managed by BetterAuth + app profile fields). */
  USERS: "user",
  SERVICES: "services",
  BOOKINGS: "bookings",
  PAYMENTS: "payments",
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

export type UserRole = "customer" | "technician" | "admin";

export const SERVICE_CATEGORIES = [
  "Smartphone",
  "Laptop & PC",
  "AC",
  "Refrigerator",
  "TV",
  "Washing Machine",
  "Electrical",
] as const;
export type ServiceCategory = (typeof SERVICE_CATEGORIES)[number];

export type ServiceMode = "onsite" | "pickup" | "remote";
export type ApprovalStatus = "pending" | "approved" | "rejected";
export type BookingStatus =
  | "requested"
  | "accepted"
  | "in-progress"
  | "completed"
  | "cancelled"
  | "rejected";
export type BookingPaymentStatus = "unpaid" | "paid" | "refunded";

/** `user` collection — BetterAuth identity plus FixMate profile fields. */
export interface User {
  _id?: ObjectId | string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  area: string;
  bio: string;
  image: string;
  plan?: "free" | "pro";
  emailVerified?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface Service {
  _id?: ObjectId | string;
  title: string;
  category: ServiceCategory;
  description: string;
  image: string;
  basePrice: number;
  estimatedDuration: string;
  serviceMode: ServiceMode;
  serviceArea: string;
  technicianId?: ObjectId | string;
  technicianName: string;
  technicianEmail: string;
  approvalStatus: ApprovalStatus;
  isAvailable: boolean;
  createdAt: Date;
  /** Plan of the owning technician ('free' | 'pro'). */
  technicianPlan?: "free" | "pro";
}

export interface Booking {
  _id?: ObjectId | string;
  serviceId: ObjectId | string;
  // Copied from the service at booking time (snapshot)
  serviceTitle: string;
  serviceCategory: ServiceCategory;
  serviceImage?: string;
  basePrice: number;
  estimatedDuration?: string;
  serviceMode?: ServiceMode;
  // Copied technician fields
  technicianId?: ObjectId | string;
  technicianName: string;
  technicianEmail: string;
  // Customer fields
  customerId?: ObjectId | string;
  customerName: string;
  customerEmail: string;
  customerPhone?: string;
  address: string;
  preferredDate: Date;
  problemDescription: string;
  status: BookingStatus;
  /** Stable idempotency key for imported/seeded bookings (optional in app flow). */
  seedKey?: string;
  finalAmount: number;
  paymentStatus: BookingPaymentStatus;
  createdAt?: Date;
  updatedAt?: Date;
  /** Pipeline audit trail: one entry per status change. */
  statusHistory?: { status: string; changedAt: string }[];
  /** Set once the booking is paid (customer review, 1-5). */
  rating?: number;
  review?: string;
}

export interface Payment {
  _id?: ObjectId | string;
  bookingId?: ObjectId | string;
  serviceTitle: string;
  customerId?: ObjectId | string;
  customerName: string;
  customerEmail: string;
  technicianId?: ObjectId | string;
  technicianName: string;
  technicianEmail: string;
  amount: number;
  currency: "usd";
  transactionId: string;
  /** Stripe Checkout Session id — unique index, prevents duplicate payments. */
  stripeSessionId: string;
  paymentStatus: "paid";
  paidAt: Date;
}
