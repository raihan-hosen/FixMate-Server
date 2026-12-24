import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import type { UserRole } from "../types/models.js";
import type { AuthUser } from "../types/express.js";

const VALID_ROLES: UserRole[] = ["customer", "technician", "admin"];

function unauthorized(res: Response, message = "Unauthorized"): void {
  res.status(401).json({ success: false, message });
}

function forbidden(res: Response, message = "Forbidden"): void {
  res.status(403).json({ success: false, message });
}

/** Verify the Bearer JWT (signed with JWT_SECRET) and attach `req.user`. */
export function verifyToken(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    unauthorized(res, "Missing or malformed Authorization header");
    return;
  }

  const token = header.slice("Bearer ".length).trim();
  if (!token) {
    unauthorized(res, "Missing token");
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    unauthorized(res, "JWT_SECRET is not configured");
    return;
  }

  try {
    const decoded = jwt.verify(token, secret);
    if (typeof decoded === "string") {
      unauthorized(res, "Invalid token");
      return;
    }

    const { userId, email, role, name } = decoded as {
      userId?: unknown;
      email?: unknown;
      role?: unknown;
      name?: unknown;
    };

    if (
      typeof userId !== "string" ||
      typeof email !== "string" ||
      typeof name !== "string" ||
      typeof role !== "string" ||
      !VALID_ROLES.includes(role as UserRole)
    ) {
      unauthorized(res, "Invalid token payload");
      return;
    }

    req.user = { userId, email, role: role as UserRole, name };
    next();
  } catch {
    unauthorized(res, "Invalid or expired token");
  }
}

function requireRole(role: UserRole) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      unauthorized(res);
      return;
    }
    if (req.user.role !== role) {
      forbidden(res, `Access denied: requires ${role} role`);
      return;
    }
    next();
  };
}

/** Run after verifyToken. Allows only role === 'customer'. */
export const verifyCustomer = requireRole("customer");
/** Run after verifyToken. Allows only role === 'technician'. */
export const verifyTechnician = requireRole("technician");
/** Run after verifyToken. Allows only role === 'admin'. */
export const verifyAdmin = requireRole("admin");

export type { AuthUser };
