import type { ApiContext, MiddlewareFn, RouteHandler } from '../types/env.ts';
import { errorResponse } from './http.ts';

interface CompiledRoute {
  method: string;
  pattern: string;
  regex: RegExp;
  paramNames: string[];
  middlewares: MiddlewareFn[];
  handler: RouteHandler;
}

export class WorkerRouter {
  private routes: CompiledRoute[] = [];

  private compile(pattern: string): { regex: RegExp; paramNames: string[] } {
    const paramNames: string[] = [];
    const escaped = pattern
      .replace(/\/+$/, '')
      .split('/')
      .map((segment) => {
        if (segment.startsWith(':')) {
          paramNames.push(segment.slice(1));
          return '([^/]+)';
        }
        return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    const finalPattern = escaped === '' ? '^/?$' : `^${escaped}/?$`;
    return { regex: new RegExp(finalPattern), paramNames };
  }

  add(method: string, pattern: string, ...fns: [...MiddlewareFn[], RouteHandler]): void {
    if (fns.length === 0) {
      throw new Error(`Route ${method} ${pattern} requires a handler.`);
    }
    const handler = fns[fns.length - 1] as RouteHandler;
    const middlewares = fns.slice(0, -1) as MiddlewareFn[];
    const { regex, paramNames } = this.compile(pattern);
    this.routes.push({ method: method.toUpperCase(), pattern, regex, paramNames, middlewares, handler });
  }

  get(pattern: string, ...fns: [...MiddlewareFn[], RouteHandler]): void {
    this.add('GET', pattern, ...fns);
  }

  post(pattern: string, ...fns: [...MiddlewareFn[], RouteHandler]): void {
    this.add('POST', pattern, ...fns);
  }

  put(pattern: string, ...fns: [...MiddlewareFn[], RouteHandler]): void {
    this.add('PUT', pattern, ...fns);
  }

  patch(pattern: string, ...fns: [...MiddlewareFn[], RouteHandler]): void {
    this.add('PATCH', pattern, ...fns);
  }

  delete(pattern: string, ...fns: [...MiddlewareFn[], RouteHandler]): void {
    this.add('DELETE', pattern, ...fns);
  }

  async dispatch(c: ApiContext): Promise<Response> {
    const method = c.request.method.toUpperCase();
    const pathname = c.url.pathname;
    let matchedDifferentMethod = false;

    for (const route of this.routes) {
      const match = pathname.match(route.regex);
      if (!match) continue;
      if (route.method !== method) {
        matchedDifferentMethod = true;
        continue;
      }

      const params: Record<string, string> = {};
      route.paramNames.forEach((name, idx) => {
        params[name] = decodeURIComponent(match[idx + 1] || '');
      });
      c.params = params;

      let idx = -1;
      const runChain = async (i: number): Promise<Response> => {
        if (i <= idx) {
          throw new Error('Middleware next() called multiple times.');
        }
        idx = i;
        if (i < route.middlewares.length) {
          return route.middlewares[i](c, () => runChain(i + 1));
        }
        return route.handler(c);
      };
      return runChain(0);
    }

    if (matchedDifferentMethod) {
      return errorResponse(405, `Method ${method} not allowed for ${pathname}`, c.responseHeaders);
    }
    return errorResponse(404, `API endpoint not found: ${method} ${pathname}`, c.responseHeaders);
  }
}
