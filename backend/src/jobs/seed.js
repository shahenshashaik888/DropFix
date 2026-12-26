import bcrypt from 'bcryptjs';
import { dbGet, dbRun, getDb, nowIso, uid } from '../config/db.js';
import { ensureBrand } from '../services/importService.js';
import { env } from '../config/env.js';

export function seedDefaultUsers() {
  getDb();
  const now = nowIso();
  // Local-dev convenience accounts (documented in README). Never created when SEED_DEMO_USERS=false,
  // which is the default in production.
  const users = env.SEED_DEMO_USERS
    ? [
        { name: 'Ritu Malhotra', email: 'admin@dellivery.in', role: 'ADMIN', pass: 'Admin@123' },
        { name: 'Fatima Khan', email: 'ops@dellivery.in', role: 'OPS_MANAGER', pass: 'Ops@123' },
        { name: 'Aarav Verma', email: 'agent@dellivery.in', role: 'SUPPORT_AGENT', pass: 'Agent@123' },
      ]
    : [];
  // Production accounts: passwords only ever come from environment variables.
  const envUsers = [];
  if (env.JUDGE_PASSWORD) envUsers.push({ name: 'Judge (demo)', email: env.JUDGE_EMAIL, role: 'OPS_MANAGER', pass: env.JUDGE_PASSWORD });
  if (env.ADMIN_EMAIL && env.ADMIN_PASSWORD) envUsers.push({ name: 'Administrator', email: env.ADMIN_EMAIL, role: 'ADMIN', pass: env.ADMIN_PASSWORD });
  for (const u of envUsers) {
    const existing = dbGet('SELECT id, password_hash FROM users WHERE email = ?', [u.email]);
    if (existing) {
      // Keep the stored hash in step with the env var so rotating the secret takes effect on restart.
      if (!bcrypt.compareSync(u.pass, existing.password_hash)) {
        dbRun('UPDATE users SET password_hash = ?, role = ?, is_active = 1, updated_at = ? WHERE id = ?', [bcrypt.hashSync(u.pass, 10), u.role, now, existing.id]);
      }
    } else {
      users.push(u);
    }
  }

  const created = [];
  for (const u of users) {
    const existing = dbGet('SELECT id FROM users WHERE email = ?', [u.email]);
    if (!existing) {
      const hash = bcrypt.hashSync(u.pass, 10);
      dbRun(
        `INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 1, ?, ?)`,
        [uid('usr'), u.name, u.email, hash, u.role, now, now]
      );
      created.push(u.email);
    }
  }

  // Ensure key pilot brands exist even before import
  const brands = ['Wakefit', 'Plum', 'Bewakoof', 'Snitch', 'boAt', 'The Souled Store', 'Bombay Shaving Co', 'Lenskart Lite', 'Sugar Cosmetics', 'Mamaearth'];
  for (const b of brands) ensureBrand(b);

  return created;
}

if (process.argv[1] && (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('seed.js'))) {
  const created = seedDefaultUsers();
  console.log(JSON.stringify({ ok: true, createdUsers: created }));
}
