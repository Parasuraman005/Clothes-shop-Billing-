const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');
const TEMP_KEY_ROTATION_WINDOW_MS = 90_000;

// Short-lived temporary API key held strictly in JS memory (never localStorage/sessionStorage)
let activeTempApiKey: string | null = null;
let activeTempApiKeyExpiresAt = 0;
let rotationPromise: Promise<void> | null = null;

export function setTempApiKey(key: string | null, expiresAt?: string): void {
  activeTempApiKey = key && key.trim() ? key.trim() : null;
  const parsedExpiry = expiresAt ? Date.parse(expiresAt) : NaN;
  activeTempApiKeyExpiresAt = Number.isFinite(parsedExpiry) ? parsedExpiry : 0;
}

export function clearTempApiKey(): void {
  activeTempApiKey = null;
  activeTempApiKeyExpiresAt = 0;
  rotationPromise = null;
}

export function getActiveTempApiKeySnapshot(): string | null {
  return activeTempApiKey;
}

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

export class ApiError extends Error {
  status: number;
  retryAfterSeconds?: number;
  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

const DEFAULT_REQUEST_TIMEOUT_MS = 20_000;

function parseRetryAfterSeconds(res: Response, data: Record<string, unknown>): number | undefined {
  const header = res.headers.get('Retry-After');
  if (header) {
    const asNumber = Number(header);
    if (Number.isFinite(asNumber) && asNumber > 0) return Math.ceil(asNumber);
  }
  if (typeof data.retryAfter === 'number' && Number.isFinite(data.retryAfter) && data.retryAfter > 0) {
    return Math.ceil(data.retryAfter);
  }
  return undefined;
}

async function ensureFreshTempApiKey(token: string): Promise<void> {
  if (!activeTempApiKey || activeTempApiKeyExpiresAt <= 0) {
    return;
  }
  if (Date.now() < activeTempApiKeyExpiresAt - TEMP_KEY_ROTATION_WINDOW_MS) {
    return;
  }
  if (rotationPromise) {
    await rotationPromise;
    return;
  }

  rotationPromise = (async () => {
    try {
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      };
      if (activeTempApiKey && Date.now() < activeTempApiKeyExpiresAt) {
        headers['X-API-Key'] = activeTempApiKey;
      }
      const targetUrl = `${API_BASE_URL}/api/auth/temp-key`;
      let res = await fetch(targetUrl, { method: 'POST', headers });
      if (res.status === 401 && headers['X-API-Key']) {
        delete headers['X-API-Key'];
        res = await fetch(targetUrl, { method: 'POST', headers });
      }
      if (!res.ok) {
        clearTempApiKey();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as {
        tempApiKey?: string;
        expiresAt?: string;
      };
      if (typeof data.tempApiKey === 'string' && data.tempApiKey) {
        setTempApiKey(data.tempApiKey, data.expiresAt);
      }
    } catch {
      // Keep current session resilient on transient network errors
    } finally {
      rotationPromise = null;
    }
  })();

  await rotationPromise;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    token?: string | null;
    idempotencyKey?: string;
    explicitTempApiKey?: string | null;
    skipAutoRotate?: boolean;
    timeoutMs?: number;
  } = {}
): Promise<T> {
  if (
    options.token &&
    !options.skipAutoRotate &&
    path !== '/api/auth/temp-key' &&
    path !== '/api/auth/logout'
  ) {
    await ensureFreshTempApiKey(options.token);
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const keyToSend =
    options.explicitTempApiKey !== undefined ? options.explicitTempApiKey : activeTempApiKey;
  if (keyToSend) {
    headers['X-API-Key'] = keyToSend;
  }
  if (options.idempotencyKey) {
    headers['X-Idempotency-Key'] = options.idempotencyKey;
  }

  const targetUrl = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const controller = new AbortController();
  const timeoutMs =
    typeof options.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_REQUEST_TIMEOUT_MS;
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(targetUrl, {
      method: options.method || 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Request timed out. Please check your connection and try again.', 504);
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    if (res.status === 401) {
      clearTempApiKey();
    }
    const retryAfterSeconds = res.status === 429 ? parseRetryAfterSeconds(res, data) : undefined;
    const baseMessage =
      typeof data.error === 'string' ? data.error : `Request failed (${res.status})`;
    const message =
      res.status === 429 && retryAfterSeconds && !baseMessage.toLowerCase().includes('second')
        ? `${baseMessage} Try again in ${retryAfterSeconds}s.`
        : baseMessage;
    throw new ApiError(message, res.status, retryAfterSeconds);
  }
  return data as T;
}

export function generateIdempotencyKey(prefix = 'req'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
