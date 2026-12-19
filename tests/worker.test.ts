import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import worker from '../backend/worker.ts';
import type { CloudflareEnv, WorkerExecutionContext } from '../backend/src/types/env.ts';
import { MockD1Database } from './helpers/mockD1.ts';
import { MockKVNamespace } from './helpers/mockKV.ts';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');

function loadSql(relPath: string): string {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function createHarness(envOverrides: Partial<CloudflareEnv> = {}) {
  const db = new MockD1Database(':memory:');
  const cacheKv = new MockKVNamespace();
  const rateLimitKv = new MockKVNamespace();
  const backgroundTasks: Array<Promise<unknown>> = [];

  // Apply real D1 migrations & idempotent seeds
  db.sqlite.exec(loadSql('database/migrations/0001_initial_schema.sql'));
  db.sqlite.exec(loadSql('database/migrations/0002_cloudflare_enhancements.sql'));
  db.sqlite.exec(loadSql('database/seed/0001_seed_defaults.sql'));
  db.sqlite.exec(loadSql('database/seed/0002_seed_sample_products.sql'));

  const env: CloudflareEnv = {
    DB: db,
    CACHE_KV: cacheKv,
    RATE_LIMIT_KV: rateLimitKv,
    ENVIRONMENT: 'production',
    APP_URL: 'https://pos.example.com',
    ALLOWED_ORIGINS: 'https://pos.example.com',
    SESSION_SECRET: 'test-session-secret-0123456789abcdef',
    TEMP_API_KEY_TTL_MINUTES: '15',
    API_TIMEOUT_MS: '10000',
    ...envOverrides,
  };

  const ctx: WorkerExecutionContext = {
    waitUntil(promise: Promise<unknown>) {
      backgroundTasks.push(promise);
    },
    passThroughOnException() {
      // no-op in tests
    },
  };

  async function req(
    urlPath: string,
    options: {
      method?: string;
      body?: unknown;
      token?: string;
      apiKey?: string;
      headers?: Record<string, string>;
      rawBody?: string;
      cfIp?: string;
      origin?: string;
    } = {}
  ): Promise<{ res: Response; data: Record<string, any> }> {
    const headers = new Headers(options.headers);
    if (!headers.has('Content-Type') && (options.body !== undefined || options.rawBody !== undefined)) {
      headers.set('Content-Type', 'application/json');
    }
    if (options.token) headers.set('Authorization', `Bearer ${options.token}`);
    if (options.apiKey) headers.set('X-API-Key', options.apiKey);
    if (options.cfIp) headers.set('CF-Connecting-IP', options.cfIp);
    if (options.origin) headers.set('Origin', options.origin);

    const request = new Request(`https://api.example.com${urlPath}`, {
      method: options.method || 'GET',
      headers,
      body:
        options.rawBody !== undefined
          ? options.rawBody
          : options.body !== undefined
            ? JSON.stringify(options.body)
            : undefined,
    });

    const res = await worker.fetch(request, env, ctx);
    await Promise.allSettled(backgroundTasks.splice(0, backgroundTasks.length));
    const data = (await res.json().catch(() => ({}))) as Record<string, any>;
    return { res, data };
  }

  async function flushWaitUntil() {
    await Promise.allSettled(backgroundTasks.splice(0, backgroundTasks.length));
  }

  return { db, cacheKv, rateLimitKv, env, ctx, req, flushWaitUntil };
}

describe('ThreadLine POS Cloudflare Worker API', () => {
  let harness: ReturnType<typeof createHarness>;

  beforeEach(() => {
    harness = createHarness();
  });

  afterEach(() => {
    harness.db.close();
  });

  it('applies migrations and idempotent seeds cleanly and reports healthy status', async () => {
    const { res, data } = await harness.req('/api/health');
    assert.equal(res.status, 200);
    assert.equal(data.ok, true);
    assert.equal(data.runtime, 'cloudflare-workers');
    assert.ok(res.headers.get('X-Request-Id'));
    assert.equal(res.headers.get('X-Content-Type-Options'), 'nosniff');

    const status = await harness.req('/api/auth/status');
    assert.equal(status.res.status, 200);
    assert.equal(status.data.needsAdminSetup, true);
    assert.ok(status.data.shopName);

    // Re-running seeds is safely idempotent
    harness.db.sqlite.exec(loadSql('database/seed/0001_seed_defaults.sql'));
    harness.db.sqlite.exec(loadSql('database/seed/0002_seed_sample_products.sql'));
    const prodCount = harness.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM products').get() as { cnt: number };
    assert.equal(prodCount.cnt, 12);
  });

  it('handles admin setup, login, temp key rotation, revocation on logout, and RBAC', async () => {
    const setup = await harness.req('/api/auth/setup-admin', {
      method: 'POST',
      body: { fullName: 'Owner Admin', username: 'owner', password: 'StrongPassword!1', seedSampleCatalog: false },
    });
    assert.equal(setup.res.status, 201);
    assert.ok(setup.data.token);
    assert.ok(setup.data.tempApiKey);

    // Second setup attempt must be locked (403)
    const setupAgain = await harness.req('/api/auth/setup-admin', {
      method: 'POST',
      body: { fullName: 'Hacker', username: 'hacker', password: 'password123' },
    });
    assert.equal(setupAgain.res.status, 403);

    // Bad login fails closed (401)
    const badLogin = await harness.req('/api/auth/login', {
      method: 'POST',
      body: { username: 'owner', password: 'wrong' },
    });
    assert.equal(badLogin.res.status, 401);

    // Valid login succeeds
    const login = await harness.req('/api/auth/login', {
      method: 'POST',
      body: { username: 'owner', password: 'StrongPassword!1' },
    });
    assert.equal(login.res.status, 200);
    const adminToken = login.data.token as string;
    const oldTempKey = login.data.tempApiKey as string;

    // Unauthenticated access rejected (401)
    const unauth = await harness.req('/api/products');
    assert.equal(unauth.res.status, 401);

    // Temp API key works standalone
    const viaKey = await harness.req('/api/auth/me', { apiKey: oldTempKey });
    assert.equal(viaKey.res.status, 200);
    assert.equal(viaKey.data.user.username, 'owner');

    // Rotate temp key revokes previous key
    const rotated = await harness.req('/api/auth/temp-key', {
      method: 'POST',
      token: adminToken,
      apiKey: oldTempKey,
    });
    assert.equal(rotated.res.status, 200);
    const newTempKey = rotated.data.tempApiKey as string;
    assert.notEqual(newTempKey, oldTempKey);

    const oldKeyRejected = await harness.req('/api/auth/me', { apiKey: oldTempKey });
    assert.equal(oldKeyRejected.res.status, 401);

    // Create a restricted sales_rep user and verify RBAC (403 on admin routes)
    const createdUser = await harness.req('/api/users', {
      method: 'POST',
      token: adminToken,
      apiKey: newTempKey,
      body: {
        fullName: 'Clerk One',
        username: 'clerk1',
        password: 'clerkPassword1',
        role: 'sales_rep',
        salesRepName: 'Clerk One',
        salesPassword: '1234',
        isActive: true,
      },
    });
    assert.equal(createdUser.res.status, 201);

    const clerkLogin = await harness.req('/api/auth/login', {
      method: 'POST',
      body: { username: 'clerk1', password: 'clerkPassword1' },
    });
    assert.equal(clerkLogin.res.status, 200);

    const forbiddenUsers = await harness.req('/api/users', { token: clerkLogin.data.token });
    assert.equal(forbiddenUsers.res.status, 403);

    const forbiddenReports = await harness.req('/api/reports', { token: clerkLogin.data.token });
    assert.equal(forbiddenReports.res.status, 403);

    // Logout revokes active temp API key
    const logout = await harness.req('/api/auth/logout', {
      method: 'POST',
      token: adminToken,
      apiKey: newTempKey,
    });
    assert.equal(logout.res.status, 200);

    const afterLogout = await harness.req('/api/auth/me', { apiKey: newTempKey });
    assert.equal(afterLogout.res.status, 401);
  });

  it('executes atomic billing, idempotency, oversell rollback, returns, cash refund, and invoices', async () => {
    const setup = await harness.req('/api/auth/setup-admin', {
      method: 'POST',
      body: { fullName: 'Owner', username: 'admin', password: 'AdminPassword1' },
    });
    const token = setup.data.token as string;

    // Create sales rep for authorization
    const repRes = await harness.req('/api/sales-reps', {
      method: 'POST',
      token,
      body: { fullName: 'Riya Sharma', repName: 'Riya', password: '4321' },
    });
    assert.equal(repRes.res.status, 201);
    const salesRepKey = `rep:${repRes.data.salesRep.id}`;

    // Verify products listing & pagination
    const prods = await harness.req('/api/products?page=1&limit=5', { token });
    assert.equal(prods.res.status, 200);
    assert.equal(prods.data.products.length, 5);
    assert.equal(prods.data.pagination.total, 12);

    // Pick product with stock 3 (PRD-011 Heavyweight Fleece Hoodie)
    const allProds = await harness.req('/api/products', { token });
    const hoodie = allProds.data.products.find((p: any) => p.productCode === 'PRD-011');
    assert.ok(hoodie);
    assert.equal(hoodie.availableQty, 3);

    // Atomic bill checkout with idempotency key
    const billPayload = {
      customerName: 'Ananya Rao',
      customerPhone: '9876543210',
      customerAddress: 'Bengaluru',
      paymentMode: 'UPI',
      discountAmount: 100,
      salesRepKey,
      salesRepPassword: '4321',
      items: [{ productId: hoodie.id, quantity: 2 }],
    };
    const bill1 = await harness.req('/api/bills', {
      method: 'POST',
      token,
      headers: { 'X-Idempotency-Key': 'idem-bill-001' },
      body: billPayload,
    });
    assert.equal(bill1.res.status, 201);
    assert.equal(bill1.data.bill.items[0].quantity, 2);

    // Replay same idempotency key returns same bill and does NOT double-deduct stock
    const bill1Replay = await harness.req('/api/bills', {
      method: 'POST',
      token,
      headers: { 'X-Idempotency-Key': 'idem-bill-001' },
      body: billPayload,
    });
    assert.equal(bill1Replay.res.status, 201);
    assert.equal(bill1Replay.data.bill.billNumber, bill1.data.bill.billNumber);

    const afterBillProd = await harness.req(`/api/products/${hoodie.id}`, { token });
    assert.equal(afterBillProd.data.product.availableQty, 1);

    // Oversell attempt fails atomically & leaves stock at 1
    const oversell = await harness.req('/api/bills', {
      method: 'POST',
      token,
      body: { ...billPayload, items: [{ productId: hoodie.id, quantity: 2 }] },
    });
    assert.equal(oversell.res.status, 400);
    const afterOversellProd = await harness.req(`/api/products/${hoodie.id}`, { token });
    assert.equal(afterOversellProd.data.product.availableQty, 1);

    // Return eligible search finds sold bill item
    const eligible = await harness.req(`/api/returns/eligible-items?search=${hoodie.barcode}`, { token });
    assert.equal(eligible.res.status, 200);
    assert.equal(eligible.data.items.length, 1);
    const billItemId = eligible.data.items[0].billItemId as number;

    // Scenario A: return 1 unit & adjust original bill
    const retA = await harness.req('/api/returns', {
      method: 'POST',
      token,
      body: {
        returnType: 'product_return',
        adjustOriginalBill: true,
        refundMode: 'UPI',
        reason: 'Size mismatch',
        salesRepKey,
        salesRepPassword: '4321',
        items: [{ originalBillItemId: billItemId, quantity: 1 }],
      },
    });
    assert.equal(retA.res.status, 201);
    assert.equal(retA.data.returnBill.adjustOriginalBill, true);

    const prodAfterRetA = await harness.req(`/api/products/${hoodie.id}`, { token });
    assert.equal(prodAfterRetA.data.product.availableQty, 2);

    const billAfterRetA = await harness.req(`/api/bills/${bill1.data.bill.id}`, { token });
    assert.ok(billAfterRetA.data.bill.returnedAmount > 0);
    const returnedBeforeB = billAfterRetA.data.bill.returnedAmount as number;

    // Scenario B: return remaining 1 unit as separate return (do NOT adjust original bill)
    const retB = await harness.req('/api/returns', {
      method: 'POST',
      token,
      body: {
        returnType: 'product_return',
        adjustOriginalBill: false,
        refundMode: 'Cash',
        reason: 'Separate credit',
        salesRepKey,
        salesRepPassword: '4321',
        items: [{ originalBillItemId: billItemId, quantity: 1 }],
      },
    });
    assert.equal(retB.res.status, 201);
    const billAfterRetB = await harness.req(`/api/bills/${bill1.data.bill.id}`, { token });
    assert.equal(billAfterRetB.data.bill.returnedAmount, returnedBeforeB);

    // Double-return beyond billed qty rejected
    const doubleRet = await harness.req('/api/returns', {
      method: 'POST',
      token,
      body: {
        returnType: 'product_return',
        adjustOriginalBill: true,
        refundMode: 'Cash',
        reason: 'Duplicate attempt',
        salesRepKey,
        salesRepPassword: '4321',
        items: [{ originalBillItemId: billItemId, quantity: 1 }],
      },
    });
    assert.equal(doubleRet.res.status, 400);

    // Direct cash refund without product return
    const cashRefund = await harness.req('/api/returns', {
      method: 'POST',
      token,
      body: {
        returnType: 'cash_refund',
        manualRefundAmount: 250,
        originalBillNumber: bill1.data.bill.billNumber,
        reason: 'Goodwill price adjustment',
        salesRepKey,
        salesRepPassword: '4321',
        items: [],
      },
    });
    assert.equal(cashRefund.res.status, 201);
    assert.equal(cashRefund.data.returnBill.refundMode, 'Cash');
    assert.equal(cashRefund.data.returnBill.totalReturnAmount, 250);

    // Supplier invoice mismatch rejected
    const badInv = await harness.req('/api/invoices', {
      method: 'POST',
      token,
      body: {
        invoiceNumber: 'INV-BAD-01',
        invoiceDate: '2026-12-19',
        supplierName: 'Textile Hub',
        enteredTotalValue: 9999,
        paymentStatus: 'pending',
        updateStock: true,
        salesRepKey,
        salesRepPassword: '4321',
        items: [{ productId: hoodie.id, barcode: hoodie.barcode, productName: hoodie.name, quantity: 5, unitCost: 800, gstRate: '5' }],
      },
    });
    assert.equal(badInv.res.status, 400);

    // Valid supplier invoice updates stock & generates GRN
    const goodInv = await harness.req('/api/invoices', {
      method: 'POST',
      token,
      body: {
        invoiceNumber: 'INV-CF-001',
        invoiceDate: '2026-12-19',
        supplierName: 'Textile Hub',
        supplierPhone: '9000000000',
        enteredTotalValue: 4200, // 5 * 800 * 1.05
        paymentStatus: 'partial',
        paidAmount: 1000,
        updateStock: true,
        salesRepKey,
        salesRepPassword: '4321',
        items: [{ productId: hoodie.id, barcode: hoodie.barcode, productName: hoodie.name, quantity: 5, unitCost: 800, sellingRate: 1850, gstRate: '5' }],
      },
    });
    assert.equal(goodInv.res.status, 201);
    assert.ok(String(goodInv.data.invoice.grnNumber).startsWith('GRN-'));

    // Pay remaining invoice balance
    const paidInv = await harness.req(`/api/invoices/${goodInv.data.invoice.id}/pay`, {
      method: 'POST',
      token,
      body: { amount: 3200 },
    });
    assert.equal(paidInv.res.status, 200);
    assert.equal(paidInv.data.invoice.paymentStatus, 'paid');

    // Reports, daily accounts & audit logs
    const report = await harness.req('/api/reports', { token });
    assert.equal(report.res.status, 200);
    assert.equal(report.data.report.totalBills, 1);

    const savedDaily = await harness.req('/api/reports/daily-accounts/2026-12-19', {
      method: 'PUT',
      token,
      body: { openingBalance: 1000, expenses: 150, denoms: { 500: '2' } },
    });
    assert.equal(savedDaily.res.status, 200);
    assert.equal(savedDaily.data.account.openingBalance, 1000);

    const audits = await harness.req('/api/audit-logs?page=1&limit=20', { token });
    assert.equal(audits.res.status, 200);
    assert.ok(audits.data.logs.length >= 4);

    // Hardware printer endpoint returns explicit 501 local-bridge notice
    const printerRes = await harness.req('/api/printers/discover', { token });
    assert.equal(printerRes.res.status, 501);
    assert.equal(printerRes.data.bridgeRequired, true);
  });

  it('enforces distributed rate limiting with 429, Retry-After, temp block, and spoof protection', async () => {
    // 10 auth requests allowed per IP per 15 min
    for (let i = 0; i < 10; i += 1) {
      const r = await harness.req('/api/auth/login', {
        method: 'POST',
        cfIp: '203.0.113.10',
        headers: { 'X-Forwarded-For': `198.51.100.${i}` }, // Must be ignored in production
        body: { username: 'nobody', password: 'bad' },
      });
      assert.equal(r.res.status, 401);
      assert.equal(r.res.headers.get('X-RateLimit-Limit'), '10');
    }

    // 11th request triggers 429 + Retry-After
    const rl1 = await harness.req('/api/auth/login', {
      method: 'POST',
      cfIp: '203.0.113.10',
      headers: { 'X-Forwarded-For': '198.51.100.99' },
      body: { username: 'nobody', password: 'bad' },
    });
    assert.equal(rl1.res.status, 429);
    assert.ok(Number(rl1.res.headers.get('Retry-After')) > 0);

    // 12th request crosses violationThreshold (2) -> temporary block + D1 violation audit
    const rl2 = await harness.req('/api/auth/login', {
      method: 'POST',
      cfIp: '203.0.113.10',
      body: { username: 'nobody', password: 'bad' },
    });
    assert.equal(rl2.res.status, 429);
    assert.ok(rl2.data.blockedUntil);

    const violations = harness.db.sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM rate_limit_violations WHERE tier = ?')
      .get('auth') as { cnt: number };
    assert.ok(violations.cnt >= 2);

    // Different CF-Connecting-IP is isolated and NOT blocked
    const otherIp = await harness.req('/api/auth/login', {
      method: 'POST',
      cfIp: '203.0.113.55',
      body: { username: 'nobody', password: 'bad' },
    });
    assert.equal(otherIp.res.status, 401);
  });

  it('enforces strict CORS, 404/405/413 responses, and scheduled security record purge', async () => {
    const badCors = await harness.req('/api/health', { origin: 'https://evil.example' });
    assert.equal(badCors.res.status, 403);

    const goodPreflight = await harness.req('/api/health', {
      method: 'OPTIONS',
      origin: 'https://pos.example.com',
    });
    assert.equal(goodPreflight.res.status, 204);
    assert.equal(goodPreflight.res.headers.get('Access-Control-Allow-Origin'), 'https://pos.example.com');

    const notFound = await harness.req('/api/does-not-exist');
    assert.equal(notFound.res.status, 404);

    const wrongMethod = await harness.req('/api/health', { method: 'DELETE' });
    assert.equal(wrongMethod.res.status, 405);

    const tooLarge = await harness.req('/api/auth/login', {
      method: 'POST',
      rawBody: JSON.stringify({ pad: 'x'.repeat(2_200_000) }),
    });
    assert.equal(tooLarge.res.status, 413);

    // Seed expired temp key and old violation row, run scheduled purge
    harness.db.sqlite
      .prepare(
        `INSERT INTO temp_api_keys (key_hash, user_id, username, role, expires_at, revoked, created_at)
         VALUES ('expiredhash', 0, 'admin', 'admin', '2020-01-01T00:00:00.000Z', 0, '2019-12-31T00:00:00.000Z')`
      )
      .run();
    harness.db.sqlite
      .prepare(
        `INSERT INTO rate_limit_violations (tier, client_key, ip_address, path, method, blocked_until, hit_count, created_at)
         VALUES ('auth', 'k', '1.1.1.1', '/api/auth/login', 'POST', '2020-01-01T00:00:00.000Z', 12, '2020-01-01T00:00:00.000Z')`
      )
      .run();

    await worker.scheduled({ cron: '0 3 * * *', scheduledTime: Date.now() }, harness.env, harness.ctx);
    await harness.flushWaitUntil();

    const oldKeys = harness.db.sqlite.prepare('SELECT COUNT(*) AS cnt FROM temp_api_keys').get() as { cnt: number };
    const oldViolations = harness.db.sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM rate_limit_violations')
      .get() as { cnt: number };
    assert.equal(oldKeys.cnt, 0);
    assert.equal(oldViolations.cnt, 0);
  });
});
