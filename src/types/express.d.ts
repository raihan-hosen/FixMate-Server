import type { UserRole } from "./models.js";

/** Payload attached to `req.user` by verifyToken (minted by the client auth bridge). */
export interface AuthUser {
  userId: string;
  email: string;
  role: UserRole;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export {};
