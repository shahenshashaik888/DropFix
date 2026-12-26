import { maskPiiInText } from '../utils/pii.js';

function sanitize(value) {
  if (value == null) return value;
  if (typeof value === 'string') return maskPiiInText(value);
  if (Array.isArray(value)) return value.map(sanitize);
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (/phone|password|secret|api_?key|authorization|token|address/i.test(k)) {
        out[k] = typeof v === 'string' && v.length > 0 ? '[REDACTED]' : v;
      } else {
        out[k] = sanitize(v);
      }
    }
    return out;
  }
  return value;
}

function log(level, message, meta) {
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: maskPiiInText(message),
    ...(meta ? { meta: sanitize(meta) } : {}),
  };
  const line = JSON.stringify(entry);
  if (level === 'error') console.error(line);
  else if (level === 'warn') console.warn(line);
  else console.log(line);
}

export const logger = {
  info: (msg, meta) => log('info', msg, meta),
  warn: (msg, meta) => log('warn', msg, meta),
  error: (msg, meta) => log('error', msg, meta),
  debug: (msg, meta) => {
    if (process.env.LOG_LEVEL === 'debug') log('debug', msg, meta);
  },
};
