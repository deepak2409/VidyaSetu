import { NextFunction, Request, RequestHandler, Response } from 'express';

/**
 * Wraps Express 4 async route handlers so rejected promises are forwarded to next(err).
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown
): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
