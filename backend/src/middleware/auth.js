import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { dbGet } from '../config/db.js';

export function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, role: user.role, name: user.name },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN }
  );
}

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
  }
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    const user = dbGet('SELECT id, name, email, role, is_active FROM users WHERE id = ?', [payload.sub]);
    if (!user || !user.is_active) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'User account is inactive or missing' } });
    }
    req.user = user;
    next();
  } catch {
    return res.status(401).json({ error: { code: 'INVALID_TOKEN', message: 'Invalid or expired token' } });
  }
}

export function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : null;
  if (token) {
    try {
      const payload = jwt.verify(token, env.JWT_SECRET);
      const user = dbGet('SELECT id, name, email, role, is_active FROM users WHERE id = ?', [payload.sub]);
      if (user && user.is_active) req.user = user;
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

export function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: { code: 'UNAUTHORIZED', message: 'Authentication required' } });
    }
    if (!allowedRoles.includes(req.user.role)) {
      return res.status(403).json({
        error: { code: 'FORBIDDEN', message: `Requires role: ${allowedRoles.join(' or ')}` },
      });
    }
    next();
  };
}
