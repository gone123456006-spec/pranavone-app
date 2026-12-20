import type { NextFunction, Request, Response } from 'express';
import type { ZodTypeAny } from 'zod';
import { AppError } from './error.middleware';

export function validateBody(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      next(
        new AppError(
          firstIssue?.message ?? 'Invalid request payload',
          400,
          'VALIDATION_ERROR',
        ),
      );
      return;
    }
    req.body = parsed.data;
    next();
  };
}
