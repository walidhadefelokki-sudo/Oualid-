import { Request, Response, NextFunction } from "express";

export const errorHandler = (err: any, req: Request, res: Response, next: NextFunction) => {
  const statusCode = err.statusCode || 500;
  console.error(`[Error] ${err.message}`);
  
  res.status(statusCode).json({
    status: "error",
    statusCode,
    message: err.message || "Internal Server Error",
    // Only when the thrower set one. A machine-readable reason lets the
    // browser act on a refusal — sending a candidate to the quiz, say —
    // instead of only printing a sentence at them.
    code: err.code || undefined,
    stack: process.env.NODE_ENV === "development" ? err.stack : undefined,
  });
};

export class AppError extends Error {
  statusCode: number;
  /** Optional machine-readable reason, e.g. "QUIZ_REQUIRED". */
  code?: string;

  constructor(message: string, statusCode: number, code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}
