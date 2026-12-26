import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { addAuditLog, dbGet, dbRun, nowIso, uid } from '../config/db.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';
import { env } from '../config/env.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

const registerSchema = z.object({
  name: z.string().min(2).max(80),
  email: z.string().email(),
  password: z.string().min(6).max(128),
  role: z.enum(['ADMIN', 'OPS_MANAGER', 'SUPPORT_AGENT']).optional(),
});

router.post('/login', asyncHandler(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Valid email and password required' } });
  }
  const email = parsed.data.email.toLowerCase().trim();
  const user = dbGet('SELECT * FROM users WHERE email = ?', [email]);
  if (!user || !user.is_active || !bcrypt.compareSync(parsed.data.password, user.password_hash)) {
    return res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' } });
  }

  const token = signToken(user);
  addAuditLog({ userId: user.id, action: 'USER_LOGIN', entityType: 'user', entityId: user.id, ipAddress: req.ip });
  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
}));

router.post('/register', asyncHandler(async (req, res) => {
  if (!env.ALLOW_REGISTRATION) {
    return res.status(403).json({ error: { code: 'REGISTRATION_DISABLED', message: 'Self-registration is disabled on this deployment' } });
  }
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid registration details', details: parsed.error.flatten() } });
  }
  const email = parsed.data.email.toLowerCase().trim();
  const exists = dbGet('SELECT id FROM users WHERE email = ?', [email]);
  if (exists) {
    return res.status(409).json({ error: { code: 'EMAIL_EXISTS', message: 'An account with this email already exists' } });
  }

  const id = uid('usr');
  const now = nowIso();
  // Public registration defaults safely to SUPPORT_AGENT
  const role = 'SUPPORT_AGENT';
  const passwordHash = bcrypt.hashSync(parsed.data.password, 10);
  dbRun(
    `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
    [id, parsed.data.name.trim(), email, passwordHash, role, now, now]
  );

  const user = { id, name: parsed.data.name.trim(), email, role };
  const token = signToken(user);
  addAuditLog({ userId: id, action: 'USER_REGISTER', entityType: 'user', entityId: id, ipAddress: req.ip });
  res.status(201).json({ token, user });
}));

router.post('/forgot-password', asyncHandler(async (req, res) => {
  const email = String(req.body?.email || '').toLowerCase().trim();
  if (!email || !email.includes('@')) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Please provide a valid email address' } });
  }
  // Always return generic message to avoid user enumeration
  res.json({
    ok: true,
    message: 'If an account matches that email, a password reset link has been queued. In local dev mode, contact your administrator or use the documented demo accounts.',
  });
}));

router.get('/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

router.put('/profile', requireAuth, asyncHandler(async (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name.length < 2) {
    return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Name must be at least 2 characters' } });
  }
  dbRun('UPDATE users SET name = ?, updated_at = ? WHERE id = ?', [name, nowIso(), req.user.id]);
  const updated = dbGet('SELECT id, name, email, role FROM users WHERE id = ?', [req.user.id]);
  res.json({ user: updated });
}));

export default router;
