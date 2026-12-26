import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Sliding-window per-API-key rate limiter (default 30 RPM per Dellivery TMS contract).
 */
class SlidingWindowRateLimiter {
  constructor(maxRequests = 30, windowMs = 60_000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  async acquire(key) {
    const bucketKey = key || 'default';
    while (true) {
      const now = Date.now();
      const timestamps = (this.buckets.get(bucketKey) || []).filter((t) => now - t < this.windowMs);
      if (timestamps.length < this.maxRequests) {
        timestamps.push(now);
        this.buckets.set(bucketKey, timestamps);
        return;
      }
      const oldest = timestamps[0];
      const waitMs = Math.max(50, this.windowMs - (now - oldest) + 25);
      await sleep(waitMs);
    }
  }
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class TmsError extends Error {
  constructor(message, { status = 0, code = 'TMS_ERROR', ambiguous = false, retryAfterMs = 0, body = null } = {}) {
    super(message);
    this.name = 'TmsError';
    this.status = status;
    this.code = code;
    this.ambiguous = ambiguous;
    this.retryAfterMs = retryAfterMs;
    this.body = body;
  }
}

export class TmsClient {
  constructor({
    baseUrl = env.TMS_BASE_URL,
    apiKey = env.TMS_API_KEY,
    rateLimitRpm = env.TMS_RATE_LIMIT_RPM,
    timeoutMs = env.TMS_TIMEOUT_MS,
    maxRetries = 4,
    fetchImpl = globalThis.fetch,
    limiter = null,
    baseBackoffMs = 350,
  } = {}) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.apiKey = apiKey;
    this.timeoutMs = timeoutMs;
    this.maxRetries = maxRetries;
    this.fetchImpl = fetchImpl;
    this.baseBackoffMs = baseBackoffMs;
    this.limiter = limiter || sharedRateLimiter;
    if (rateLimitRpm && rateLimitRpm !== sharedRateLimiter.maxRequests && !limiter) {
      this.limiter = new SlidingWindowRateLimiter(rateLimitRpm, 60_000);
    }
  }

  withApiKey(apiKey) {
    if (!apiKey || apiKey === this.apiKey) return this;
    return new TmsClient({
      baseUrl: this.baseUrl,
      apiKey,
      timeoutMs: this.timeoutMs,
      maxRetries: this.maxRetries,
      fetchImpl: this.fetchImpl,
      limiter: this.limiter,
      baseBackoffMs: this.baseBackoffMs,
    });
  }

  async request(method, pathname, { body = undefined, headers = {}, retryOnAmbiguous = false } = {}) {
    const url = `${this.baseUrl}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
    const isWrite = method.toUpperCase() !== 'GET';
    let lastError = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      await this.limiter.acquire(this.apiKey);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const reqHeaders = {
          Accept: 'application/json',
          ...(this.apiKey ? { Authorization: `Bearer ${this.apiKey}` } : {}),
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        };

        const res = await this.fetchImpl(url, {
          method,
          headers: reqHeaders,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
        });

        clearTimeout(timer);
        const text = await res.text();
        let data = null;
        try {
          data = text ? JSON.parse(text) : null;
        } catch {
          data = { raw: text };
        }

        if (res.ok) {
          return { status: res.status, data, attempt };
        }

        // Rate limited — honor Retry-After
        if (res.status === 429) {
          const retryAfterSec = Number(res.headers.get?.('retry-after') || 2);
          const waitMs = Math.min(60_000, Math.max(250, retryAfterSec * 1000));
          logger.warn('TMS rate limited (429), waiting before retry', { method, pathname, attempt, waitMs });
          lastError = new TmsError('TMS rate limit exceeded', {
            status: 429,
            code: 'TMS_RATE_LIMITED',
            retryAfterMs: waitMs,
            body: data,
          });
          if (attempt < this.maxRetries) {
            await sleep(waitMs);
            continue;
          }
          throw lastError;
        }

        // Transient 5xx — exponential backoff retry
        if (res.status >= 500) {
          // NOTE: For writes with an Idempotency-Key, 502/504 can be ambiguous; mark accordingly if final failure
          const isGatewayAmbiguous = isWrite && (res.status === 502 || res.status === 504);
          const backoffMs = this.baseBackoffMs * 2 ** (attempt - 1) + Math.floor(Math.random() * 120);
          logger.warn('TMS 5xx error, retrying', { method, pathname, status: res.status, attempt, backoffMs });
          lastError = new TmsError(data?.error?.message || `TMS HTTP ${res.status}`, {
            status: res.status,
            code: data?.error?.code || 'TMS_SERVER_ERROR',
            ambiguous: isGatewayAmbiguous,
            body: data,
          });
          if (isGatewayAmbiguous && !retryOnAmbiguous) {
            throw lastError;
          }
          if (attempt < this.maxRetries) {
            await sleep(backoffMs);
            continue;
          }
          throw lastError;
        }

        // 4xx client errors — do not retry
        throw new TmsError(data?.error?.message || `TMS HTTP ${res.status}`, {
          status: res.status,
          code: data?.error?.code || 'TMS_CLIENT_ERROR',
          ambiguous: false,
          body: data,
        });
      } catch (err) {
        clearTimeout(timer);
        if (err instanceof TmsError) {
          throw err;
        }

        // Network abort / timeout / socket reset — ambiguous for writes!
        const isAbort = err?.name === 'AbortError' || /abort|timeout|ECONNRESET|socket|fetch failed/i.test(err?.message || '');
        const tmsErr = new TmsError(
          isAbort ? `TMS request timed out or connection dropped on ${method} ${pathname}` : err?.message || 'Network error',
          {
            status: 0,
            code: isAbort ? 'TMS_TIMEOUT_AMBIGUOUS' : 'TMS_NETWORK_ERROR',
            ambiguous: isWrite && isAbort,
          }
        );

        // CRITICAL: Never blindly retry ambiguous writes! Surface immediately so caller reconciles TMS state.
        if (isWrite && isAbort && !retryOnAmbiguous) {
          logger.warn('Ambiguous TMS write timeout; deferring to reconciliation', { method, pathname, attempt });
          throw tmsErr;
        }

        lastError = tmsErr;
        if (attempt < this.maxRetries) {
          const backoffMs = this.baseBackoffMs * 2 ** (attempt - 1);
          await sleep(backoffMs);
          continue;
        }
        throw lastError;
      }
    }

    throw lastError || new TmsError('TMS request failed after retries');
  }

  async getNdrEvents({ status = 'open', page = 1, perPage = 50, awb = null } = {}) {
    const params = new URLSearchParams();
    if (awb) {
      params.set('awb', awb);
    } else {
      if (status) params.set('status', status);
      params.set('page', String(page));
      params.set('per_page', String(Math.min(50, Math.max(1, perPage))));
    }
    return this.request('GET', `/v1/ndr?${params.toString()}`);
  }

  async getAllNdrEvents({ status = 'open', maxPages = 40, perPage = 50 } = {}) {
    const all = [];
    let page = 1;
    let total = null;
    while (page <= maxPages) {
      const { data } = await this.getNdrEvents({ status, page, perPage });
      const items = Array.isArray(data?.data) ? data.data : [];
      all.push(...items);
      total = data?.total ?? all.length;
      if (!data?.next_page || items.length === 0) break;
      page = data.next_page;
    }
    return { items: all, total: total ?? all.length, pagesFetched: page };
  }

  async getShipment(awb) {
    return this.request('GET', `/v1/shipments/${encodeURIComponent(awb)}`);
  }

  async checkPincode(pincode) {
    return this.request('GET', `/v1/pincodes/${encodeURIComponent(pincode)}`);
  }

  async scheduleReattempt(awb, { date, slot, note = 'Confirmed via AI assistant' }, idempotencyKey) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/reattempt`, {
      body: { date, slot, note },
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    });
  }

  async updateAddress(awb, { line1, landmark = '', city, pincode }, idempotencyKey) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/address`, {
      body: { line1, landmark, city, pincode },
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    });
  }

  async switchPaymentMode(awb, mode = 'prepaid', idempotencyKey) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/payment-mode`, {
      body: { mode },
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    });
  }

  async markRto(awb, reason, idempotencyKey) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/rto`, {
      body: { reason: reason || 'Customer declined delivery' },
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    });
  }

  async markOptOut(awb, idempotencyKey) {
    return this.request('POST', `/v1/shipments/${encodeURIComponent(awb)}/opt-out`, {
      body: {},
      headers: idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {},
    });
  }

  async registerWebhook(url) {
    return this.request('POST', '/v1/webhooks', { body: { url } });
  }

  async createSandboxNdr({ reason_code, language, customer_name }) {
    return this.request('POST', '/v1/sandbox/ndr', {
      body: { reason_code, language, customer_name },
    });
  }

  async createSandboxTenant(name) {
    return this.request('POST', '/v1/sandbox/tenants', { body: { name } });
  }
}

const sharedRateLimiter = new SlidingWindowRateLimiter(env.TMS_RATE_LIMIT_RPM, 60_000);
export const defaultTmsClient = new TmsClient();
