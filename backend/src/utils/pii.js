import crypto from 'node:crypto';

/**
 * Masks Indian mobile numbers while preserving last 4 digits for support agents.
 */
export function maskPhone(phone) {
  if (!phone) return '******0000';
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 4) return '******';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

/**
 * Masks personal names: "Kavya Sharma" -> "Ka*** Sh***"
 */
export function maskName(name) {
  if (!name) return 'Customer';
  return String(name)
    .trim()
    .split(/\s+/)
    .map((part) => {
      if (part.length <= 2) return `${part[0]}*`;
      return `${part.slice(0, 2)}${'*'.repeat(Math.min(4, part.length - 2))}`;
    })
    .join(' ');
}

/**
 * Masks PII (phones, emails, API keys) before sending to external LLMs or writing logs.
 */
export function maskPiiInText(text) {
  if (text == null) return '';
  return String(text)
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, '[PHONE_MASKED]')
    .replace(/\b\d{10,12}\b/g, '[NUMBER_MASKED]')
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL_MASKED]')
    .replace(/tms_[A-Za-z0-9]{12,}/g, '[TMS_KEY_MASKED]')
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [TOKEN_MASKED]');
}

export function hashPhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '').slice(-10);
  return crypto.createHash('sha256').update(`dlv_phone:${digits}`).digest('hex');
}

export function hashKey(secret) {
  if (!secret) return null;
  return crypto.createHash('sha256').update(String(secret)).digest('hex').slice(0, 24);
}
