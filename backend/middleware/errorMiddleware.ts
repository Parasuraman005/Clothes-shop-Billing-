import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../utils/httpError.ts';

export function apiNotFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) {
    return;
  }

  // Malformed JSON payload from express.json()
  if (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as SyntaxError & { status?: number }).status === 400
  ) {
    res.status(400).json({ error: 'Invalid JSON request payload.' });
    return;
  }

  // Payload exceeds JSON body size limit
  if (typeof (err as { type?: string })?.type === 'string' && (err as { type: string }).type === 'entity.too.large') {
    res.status(413).json({ error: 'Request payload is too large.' });
    return;
  }

  if (err instanceof HttpError) {
    res.status(err.status).json({ error: err.message });
    return;
  }

  if (err instanceof Error) {
    if (err.message.includes('UNIQUE constraint failed')) {
      res.status(409).json({ error: 'A record with this unique identifier already exists.' });
      return;
    }
    if (err.message.includes('FOREIGN KEY constraint failed')) {
      res.status(400).json({ error: 'Referenced record does not exist or is in use.' });
      return;
    }
    if (err.message.includes('CHECK constraint failed')) {
      res.status(400).json({ error: 'Input value violates data integrity rules.' });
      return;
    }
  }

  // Log sanitized error message on server without exposing stack/secrets to client
  console.error('[API Error]', err instanceof Error ? err.message : 'Unexpected server error');
  res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
}
