import { logger } from '../config/logger.js';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: { code: 'NOT_FOUND', message: `Route not found: ${req.method} ${req.originalUrl}` },
  });
}

export function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  logger.error('Request failed', {
    method: req.method,
    url: req.originalUrl,
    status,
    code: err.code || 'INTERNAL_ERROR',
    message: err.message,
  });

  res.status(status).json({
    error: {
      code: err.code || 'INTERNAL_ERROR',
      message: status >= 500 && env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error',
      ...(err.details ? { details: err.details } : {}),
    },
  });
}

export function asyncHandler(fn) {
  return (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
}
