import type { NextFunction, Request, Response } from "express";

/** 404 handler for unmatched routes. */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
}

interface HttpError extends Error {
  status?: number;
  statusCode?: number;
}

/** Centralized error handler — consistent `{ success: false, message }` shape. */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  void _next; // required 4-arg signature so Express recognizes this as an error handler
  const e = err as HttpError;
  let status = e.status ?? e.statusCode ?? 500;
  let message = e.message ?? "Internal server error";

  // express.json() body-parser SyntaxError → 400
  if (err instanceof SyntaxError && "body" in (err as object)) {
    status = 400;
    message = "Invalid JSON in request body";
  }

  if (status >= 500) {
    console.error("Unhandled error:", err);
    if (process.env.NODE_ENV === "production") {
      message = "Internal server error";
    }
  }

  res.status(status).json({ success: false, message });
}
