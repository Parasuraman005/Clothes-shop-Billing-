import { applySecurityHeaders, handleCors, resolveTrustedClientIp } from './src/middleware/security.ts';
import { registerApiRoutes } from './src/routes/registerRoutes.ts';
import { purgeExpiredSecurityRecordsD1 } from './src/services/d1AuthService.ts';
import type {
  ApiContext,
  CloudflareEnv,
  ScheduledController,
  WorkerExecutionContext,
} from './src/types/env.ts';
import {
  DEFAULT_MAX_BODY_BYTES,
  errorResponse,
  HttpError,
  isD1CheckError,
  isD1ForeignKeyError,
  isD1UniqueError,
  readJsonBodyWithLimit,
} from './src/utils/http.ts';
import { WorkerRouter } from './src/utils/router.ts';

const router = new WorkerRouter();
registerApiRoutes(router);

function getRequestTimeoutMs(env: CloudflareEnv): number {
  const configured = Number(env.API_TIMEOUT_MS);
  if (Number.isFinite(configured) && configured >= 2_000 && configured <= 60_000) {
    return Math.round(configured);
  }
  return 25_000;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new HttpError(504, 'Request timed out while processing. Please retry.')),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export default {
  async fetch(
    request: Request,
    env: CloudflareEnv,
    ctx: WorkerExecutionContext
  ): Promise<Response> {
    const requestId = request.headers.get('cf-ray') || crypto.randomUUID();
    const url = new URL(request.url);
    const responseHeaders = new Headers();
    const isApi = url.pathname.startsWith('/api');

    applySecurityHeaders(responseHeaders, requestId, isApi);

    let cachedBodyPromise: Promise<unknown> | null = null;
    const context: ApiContext = {
      request,
      env,
      ctx,
      url,
      params: {},
      requestId,
      clientIp: resolveTrustedClientIp(request, env),
      responseHeaders,
      jsonBody<T = Record<string, unknown>>(maxBytes = DEFAULT_MAX_BODY_BYTES): Promise<T> {
        if (!cachedBodyPromise) {
          cachedBodyPromise = readJsonBodyWithLimit<T>(request, maxBytes);
        }
        return cachedBodyPromise as Promise<T>;
      },
    };

    try {
      const corsResponse = handleCors(context);
      if (corsResponse) return corsResponse;

      if (!isApi) {
        return errorResponse(
          404,
          'Not found. API endpoints are mounted under /api/*.',
          responseHeaders
        );
      }

      if (!env.DB) {
        return errorResponse(
          503,
          'Database binding (DB) is not configured for this Worker.',
          responseHeaders
        );
      }

      const timeoutMs = getRequestTimeoutMs(env);
      return await withTimeout(router.dispatch(context), timeoutMs);
    } catch (err) {
      if (err instanceof HttpError) {
        return errorResponse(err.status, err.message, responseHeaders, err.extra);
      }
      if (isD1UniqueError(err)) {
        return errorResponse(409, 'A record with this unique value already exists.', responseHeaders);
      }
      if (isD1ForeignKeyError(err)) {
        return errorResponse(
          409,
          'This record is linked to existing transactions and cannot be modified or deleted.',
          responseHeaders
        );
      }
      if (isD1CheckError(err)) {
        return errorResponse(400, 'Transaction violates a data integrity constraint.', responseHeaders);
      }

      console.error(
        JSON.stringify({
          level: 'error',
          requestId,
          method: request.method,
          path: url.pathname,
          message: err instanceof Error ? err.message : 'Unhandled Worker error',
        })
      );
      return errorResponse(
        500,
        'An unexpected server error occurred. Please try again.',
        responseHeaders
      );
    }
  },

  async scheduled(
    _controller: ScheduledController,
    env: CloudflareEnv,
    ctx: WorkerExecutionContext
  ): Promise<void> {
    if (!env.DB) return;
    ctx.waitUntil(purgeExpiredSecurityRecordsD1(env.DB));
  },
};
