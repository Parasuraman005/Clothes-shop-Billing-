import { getLocalTodayISO, shiftLocalDaysISO } from '../../../shared/dateUtils.ts';
import { defaultPermissionsForRole } from '../../../shared/permissions.ts';
import type {
  GstRateOption,
  InvoicePaymentStatus,
  PaymentMode,
  ReturnType,
  StoreSettings,
  UserRole,
} from '../../../shared/types.ts';
import {
  extractTempApiKey,
  getAdminPasscode,
  getTempApiKeyTtlMs,
  isAdminPasscodeSet,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { enforceRateLimit } from '../middleware/rateLimit.ts';
import {
  getKvCachedOrCompute,
  invalidateAnalyticsCaches,
  invalidateKvKeys,
} from '../services/cacheService.ts';
import { listAuditLogsD1, logAuditD1 } from '../services/d1AuditService.ts';
import {
  createSalesRepresentativeD1,
  createUserD1,
  deleteSalesRepresentativeD1,
  deleteUserD1,
  getActiveUserAuthRecordByUsernameD1,
  getAdminCountD1,
  getSalesRepresentativeByIdD1,
  getUserByIdD1,
  issueTemporaryApiKeyD1,
  listAuthorizedSalesRepsD1,
  listSalesRepresentativesD1,
  listUsersD1,
  revokeTemporaryApiKeyD1,
  revokeUserTempApiKeysD1,
  setupInitialAdminD1,
  updateSalesRepresentativeD1,
  updateUserD1,
} from '../services/d1AuthService.ts';
import {
  countBillsD1,
  deleteBillTransactionD1,
  getBillByIdD1,
  getReturnByIdD1,
  listBillsD1,
  listReturnsD1,
  processBillTransactionD1,
  processReturnTransactionD1,
  searchReturnEligibleItemsD1,
  updateBillDetailsD1,
} from '../services/d1BillingService.ts';
import {
  countProductsD1,
  createCategoryD1,
  createCustomerD1,
  createProductD1,
  deleteCategoryD1,
  deleteCustomerD1,
  deleteProductD1,
  getCustomerByIdD1,
  getNextProductCodeD1,
  getProductByIdD1,
  listCategoriesD1,
  listCustomersPaginatedD1,
  listProductsD1,
  searchCustomersD1,
  updateCategoryD1,
  updateCustomerD1,
  updateProductD1,
} from '../services/d1CatalogService.ts';
import {
  countInvoicesD1,
  createInvoiceTransactionD1,
  deleteInvoiceD1,
  getInvoiceByIdD1,
  listInvoicesD1,
  payInvoiceTransactionD1,
  updateInvoiceDetailsD1,
} from '../services/d1InvoiceService.ts';
import {
  getDashboardSummaryD1,
  getReportsDataD1,
  listDailyAccountsD1,
  upsertDailyAccountD1,
} from '../services/d1ReportService.ts';
import { getSettingsD1, updateSettingsD1 } from '../services/d1SettingsService.ts';
import { resolveSessionSecret } from '../middleware/auth.ts';
import {
  hashPassword,
  signAuthToken,
  timingSafeStringMatch,
  verifyPassword,
} from '../utils/crypto.ts';
import {
  errorResponse,
  getIdempotencyKey,
  HttpError,
  isD1UniqueError,
  isValidISODate,
  jsonResponse,
  parsePaginationQuery,
  parsePositiveIntId,
} from '../utils/http.ts';
import type { WorkerRouter } from '../utils/router.ts';
import {
  assertNonNegativeNumber,
  assertPaymentMode,
  parseOptionalOfferRate,
  VALID_INVOICE_STATUSES,
  VALID_PAYMENT_MODES,
  VALID_RETURN_TYPES,
  VALID_USER_ROLES,
} from '../validators/posValidators.ts';

const KV_CACHE_TTL_SECONDS = {
  settings: 300,
  categories: 300,
  dashboard: 60,
  reports: 90,
};

function mapServiceError(err: unknown, fallbackMessage: string, duplicateMessage?: string): never {
  if (err instanceof HttpError) throw err;
  const msg = err instanceof Error ? err.message : fallbackMessage;
  if (duplicateMessage && (isD1UniqueError(err) || msg.includes('UNIQUE constraint failed'))) {
    throw new HttpError(409, duplicateMessage);
  }
  if (msg.toLowerCase().includes('not found') || msg.toLowerCase().includes('no longer exists')) {
    throw new HttpError(404, msg);
  }
  if (msg.toLowerCase().includes('concurrent') || msg.toLowerCase().includes('already been initialized')) {
    throw new HttpError(409, msg);
  }
  throw new HttpError(400, msg || fallbackMessage);
}

/**
 * Registers all ThreadLine Retail POS REST API endpoints onto the WorkerRouter.
 * Mirrors the Express `/api/*` contract 1:1 while adding Cloudflare KV caching
 * and multi-tier distributed rate limiting.
 */
export function registerApiRoutes(router: WorkerRouter): void {
  // ---------------- Health ----------------
  router.get('/api/health', enforceRateLimit('read'), async (c) => {
    try {
      await c.env.DB.prepare('SELECT 1 AS ok').first<{ ok: number }>();
      return jsonResponse(
        {
          ok: true,
          status: 'healthy',
          runtime: 'cloudflare-workers',
          timestamp: new Date().toISOString(),
        },
        200,
        c.responseHeaders
      );
    } catch {
      return jsonResponse({ ok: false, status: 'degraded', runtime: 'cloudflare-workers' }, 503, c.responseHeaders);
    }
  });

  // ---------------- Auth ----------------
  router.get('/api/auth/status', enforceRateLimit('read'), async (c) => {
    const [adminCount, settings] = await Promise.all([
      getAdminCountD1(c.env.DB),
      getKvCachedOrCompute(c.env, 'settings:current', KV_CACHE_TTL_SECONDS.settings, () =>
        getSettingsD1(c.env.DB)
      ),
    ]);
    return jsonResponse(
      {
        needsAdminSetup: !isAdminPasscodeSet(c.env) && adminCount === 0,
        shopName: settings.shopName,
        logoDataUrl: settings.logoDataUrl,
        themeId: settings.themeId,
        fontId: settings.fontId,
      },
      200,
      c.responseHeaders
    );
  });

  router.post('/api/auth/setup-admin', enforceRateLimit('auth'), async (c) => {
    if (isAdminPasscodeSet(c.env) || (await getAdminCountD1(c.env.DB)) > 0) {
      return errorResponse(403, 'Administrator setup is already locked.', c.responseHeaders);
    }
    const body = await c.jsonBody();
    const { fullName, username, password, seedSampleCatalog } = body;
    if (
      typeof fullName !== 'string' ||
      fullName.trim().length < 2 ||
      typeof username !== 'string' ||
      username.trim().length < 3 ||
      typeof password !== 'string' ||
      password.length < 6
    ) {
      return errorResponse(
        400,
        'Provide full name (min 2 chars), username (min 3 chars), and password (min 6 chars).',
        c.responseHeaders
      );
    }

    try {
      const passwordHash = await hashPassword(password);
      const user = await setupInitialAdminD1(c.env.DB, {
        fullName,
        username,
        passwordHash,
        seedSampleCatalog: Boolean(seedSampleCatalog),
      });
      c.ctx.waitUntil(invalidateKvKeys(c.env, ['dashboard:summary', 'categories:all']));
      const token = await signAuthToken(
        { id: user.id, username: user.username, role: user.role },
        resolveSessionSecret(c.env)
      );
      const tempKey = await issueTemporaryApiKeyD1(
        c.env.DB,
        { id: user.id, username: user.username, role: user.role },
        getTempApiKeyTtlMs(c.env)
      );
      return jsonResponse(
        {
          token,
          user,
          tempApiKey: tempKey.tempApiKey,
          tempApiKeyExpiresAt: tempKey.expiresAt,
        },
        201,
        c.responseHeaders
      );
    } catch (err) {
      mapServiceError(err, 'Unable to create administrator.', 'Username is already taken.');
    }
  });

  router.post('/api/auth/login', enforceRateLimit('auth'), async (c) => {
    const body = await c.jsonBody();
    const { username, password } = body;
    if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
      return errorResponse(400, 'Username and password are required.', c.responseHeaders);
    }

    const envPasscode = getAdminPasscode(c.env);
    if (envPasscode.length > 0 && username.trim().toLowerCase() === 'admin') {
      if (timingSafeStringMatch(password, envPasscode)) {
        const token = await signAuthToken(
          { id: 0, username: 'admin', role: 'admin' },
          resolveSessionSecret(c.env)
        );
        const tempKey = await issueTemporaryApiKeyD1(
          c.env.DB,
          { id: 0, username: 'admin', role: 'admin' },
          getTempApiKeyTtlMs(c.env)
        );
        return jsonResponse(
          {
            token,
            tempApiKey: tempKey.tempApiKey,
            tempApiKeyExpiresAt: tempKey.expiresAt,
            user: {
              id: 0,
              fullName: 'Store Administrator',
              username: 'admin',
              role: 'admin',
              phone: '',
              email: '',
              salesRepName: 'Store Administrator',
              hasSalesPassword: false,
              isActive: true,
              permissions: defaultPermissionsForRole('admin'),
              createdAt: new Date().toISOString(),
            },
          },
          200,
          c.responseHeaders
        );
      }
    }

    const authRecord = await getActiveUserAuthRecordByUsernameD1(c.env.DB, username);
    if (!authRecord || !(await verifyPassword(password, authRecord.passwordHash))) {
      return errorResponse(
        401,
        'Invalid username or password, or account is deactivated.',
        c.responseHeaders
      );
    }

    const token = await signAuthToken(
      {
        id: authRecord.user.id,
        username: authRecord.user.username,
        role: authRecord.user.role,
      },
      resolveSessionSecret(c.env)
    );
    const tempKey = await issueTemporaryApiKeyD1(
      c.env.DB,
      {
        id: authRecord.user.id,
        username: authRecord.user.username,
        role: authRecord.user.role,
      },
      getTempApiKeyTtlMs(c.env)
    );
    return jsonResponse(
      {
        token,
        tempApiKey: tempKey.tempApiKey,
        tempApiKeyExpiresAt: tempKey.expiresAt,
        user: authRecord.user,
      },
      200,
      c.responseHeaders
    );
  });

  router.post('/api/auth/temp-key', requireAuth, enforceRateLimit('auth'), async (c) => {
    const user = c.authUser!;
    const currentKey = extractTempApiKey(c.request);
    if (currentKey) {
      await revokeTemporaryApiKeyD1(c.env.DB, currentKey);
    }
    const issued = await issueTemporaryApiKeyD1(
      c.env.DB,
      { id: user.id, username: user.username, role: user.role },
      getTempApiKeyTtlMs(c.env)
    );
    return jsonResponse(issued, 200, c.responseHeaders);
  });

  router.post('/api/auth/logout', requireAuth, enforceRateLimit('read'), async (c) => {
    const currentKey = extractTempApiKey(c.request);
    const revoked = await revokeTemporaryApiKeyD1(c.env.DB, currentKey);
    if (c.authUser) {
      c.ctx.waitUntil(
        logAuditD1(c.env.DB, 'USER_LOGOUT', 'user', String(c.authUser.id), c.authUser.id, c.authUser.username, {
          tempApiKeyRevoked: revoked,
        })
      );
    }
    return jsonResponse({ ok: true }, 200, c.responseHeaders);
  });

  router.get('/api/auth/me', requireAuth, enforceRateLimit('read'), async (c) => {
    return jsonResponse({ user: c.authUser }, 200, c.responseHeaders);
  });

  // ---------------- Dashboard ----------------
  router.get('/api/dashboard', requireAuth, enforceRateLimit('read'), async (c) => {
    const [summary, settings] = await Promise.all([
      getKvCachedOrCompute(c.env, 'dashboard:summary', KV_CACHE_TTL_SECONDS.dashboard, () =>
        getDashboardSummaryD1(c.env.DB)
      ),
      getKvCachedOrCompute(c.env, 'settings:current', KV_CACHE_TTL_SECONDS.settings, () =>
        getSettingsD1(c.env.DB)
      ),
    ]);
    return jsonResponse({ summary, settings }, 200, c.responseHeaders);
  });

  // ---------------- Settings ----------------
  router.get('/api/settings', requireAuth, enforceRateLimit('read'), async (c) => {
    const settings = await getKvCachedOrCompute(
      c.env,
      'settings:current',
      KV_CACHE_TTL_SECONDS.settings,
      () => getSettingsD1(c.env.DB)
    );
    return jsonResponse({ settings }, 200, c.responseHeaders);
  });

  router.put(
    '/api/settings',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('settings', 'modifySettings'),
    async (c) => {
      const body = await c.jsonBody<Partial<StoreSettings>>();
      if (typeof body.shopName !== 'string' || !body.shopName.trim()) {
        return errorResponse(400, 'Shop name is required.', c.responseHeaders);
      }
      if (typeof body.shopAddress !== 'string' || !body.shopAddress.trim()) {
        return errorResponse(400, 'Shop address is required.', c.responseHeaders);
      }
      try {
        const updated = await updateSettingsD1(c.env.DB, body, c.authUser!.id, c.authUser!.username);
        c.ctx.waitUntil(
          Promise.all([
            invalidateKvKeys(c.env, ['settings:current']),
            invalidateAnalyticsCaches(c.env),
          ])
        );
        return jsonResponse({ settings: updated }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update settings.');
      }
    }
  );

  // ---------------- Categories ----------------
  router.get(
    '/api/categories',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['inventory', 'billing', 'invoices', 'barcodes']),
    async (c) => {
      const categories = await getKvCachedOrCompute(
        c.env,
        'categories:all',
        KV_CACHE_TTL_SECONDS.categories,
        () => listCategoriesD1(c.env.DB)
      );
      return jsonResponse({ categories }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/categories',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('inventory'),
    requireAnyPermission(['addProducts', 'editProducts']),
    async (c) => {
      const b = await c.jsonBody();
      if (typeof b.name !== 'string' || !b.name.trim()) {
        return errorResponse(400, 'Category name is required.', c.responseHeaders);
      }
      try {
        const category = await createCategoryD1(
          c.env.DB,
          { name: b.name, description: typeof b.description === 'string' ? b.description : '' },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateKvKeys(c.env, ['categories:all']));
        return jsonResponse({ category }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to create category.', 'A category with this name already exists.');
      }
    }
  );

  router.put(
    '/api/categories/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('inventory', 'editProducts'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'category');
      const b = await c.jsonBody();
      if (typeof b.name !== 'string' || !b.name.trim()) {
        return errorResponse(400, 'Category name is required.', c.responseHeaders);
      }
      try {
        const category = await updateCategoryD1(
          c.env.DB,
          id,
          { name: b.name, description: typeof b.description === 'string' ? b.description : '' },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(
          Promise.all([invalidateKvKeys(c.env, ['categories:all']), invalidateAnalyticsCaches(c.env)])
        );
        return jsonResponse({ category }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update category.', 'Another category with this name already exists.');
      }
    }
  );

  router.delete(
    '/api/categories/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('inventory', 'deleteProducts'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'category');
      try {
        await deleteCategoryD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        c.ctx.waitUntil(invalidateKvKeys(c.env, ['categories:all']));
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to delete category.');
      }
    }
  );

  // ---------------- Products ----------------
  router.get(
    '/api/products/next-code',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('inventory'),
    async (c) => {
      const nextProductCode = await getNextProductCodeD1(c.env.DB);
      return jsonResponse({ nextProductCode }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/products',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['billing', 'inventory', 'invoices', 'barcodes']),
    async (c) => {
      const search = c.url.searchParams.get('search') ?? undefined;
      const category = c.url.searchParams.get('category') ?? undefined;
      const { paginated, page, limit, offset } = parsePaginationQuery(c.url);
      const products = await listProductsD1(c.env.DB, search, { category, limit, offset });
      if (paginated && limit !== undefined) {
        const total = await countProductsD1(c.env.DB, search, category);
        return jsonResponse(
          {
            products,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            },
          },
          200,
          c.responseHeaders
        );
      }
      return jsonResponse({ products }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/products/:id',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['billing', 'inventory', 'invoices', 'barcodes']),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'product');
      const product = await getProductByIdD1(c.env.DB, id);
      if (!product) return errorResponse(404, 'Product not found.', c.responseHeaders);
      return jsonResponse({ product }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/products',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('inventory', 'addProducts'),
    async (c) => {
      const b = await c.jsonBody();
      if (!b.barcode || !b.name || !b.category || !b.size || !b.colour) {
        return errorResponse(
          400,
          'Barcode, product name, category, size, and colour are required.',
          c.responseHeaders
        );
      }
      const offerRaw = parseOptionalOfferRate(b.offerRate);
      try {
        const product = await createProductD1(
          c.env.DB,
          {
            productCode: typeof b.productCode === 'string' ? b.productCode : undefined,
            barcode: String(b.barcode),
            name: String(b.name),
            category: String(b.category),
            size: String(b.size),
            colour: String(b.colour),
            brand: String(b.brand || ''),
            purchasePrice: Number(b.purchasePrice) || 0,
            sellingPrice: Number(b.sellingPrice) || 0,
            offerRate: offerRaw,
            gstRate: (b.gstRate || '5') as GstRateOption,
            gstInclusive: b.gstInclusive !== false,
            availableQty: Number(b.availableQty) || 0,
            minStockLevel: Number(b.minStockLevel) || 5,
          },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(
          Promise.all([invalidateKvKeys(c.env, ['categories:all']), invalidateAnalyticsCaches(c.env)])
        );
        return jsonResponse({ product }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to add product.', 'A product with this barcode already exists.');
      }
    }
  );

  router.put(
    '/api/products/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('inventory', 'editProducts'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'product');
      const b = await c.jsonBody();
      if (!b.barcode || !b.name || !b.category || !b.size || !b.colour) {
        return errorResponse(
          400,
          'Barcode, product name, category, size, and colour are required.',
          c.responseHeaders
        );
      }
      const offerRaw = parseOptionalOfferRate(b.offerRate);
      try {
        const product = await updateProductD1(
          c.env.DB,
          id,
          {
            productCode: typeof b.productCode === 'string' ? b.productCode : undefined,
            barcode: String(b.barcode),
            name: String(b.name),
            category: String(b.category),
            size: String(b.size),
            colour: String(b.colour),
            brand: String(b.brand || ''),
            purchasePrice: Number(b.purchasePrice) || 0,
            sellingPrice: Number(b.sellingPrice) || 0,
            offerRate: offerRaw,
            gstRate: (b.gstRate || '5') as GstRateOption,
            gstInclusive: b.gstInclusive !== false,
            availableQty: Number(b.availableQty) || 0,
            minStockLevel: Number(b.minStockLevel) || 5,
          },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(
          Promise.all([invalidateKvKeys(c.env, ['categories:all']), invalidateAnalyticsCaches(c.env)])
        );
        return jsonResponse({ product }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update product.', 'Another product already uses this barcode.');
      }
    }
  );

  router.delete(
    '/api/products/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('inventory', 'deleteProducts'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'product');
      try {
        await deleteProductD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Product not found.');
      }
    }
  );

  // ---------------- Customers ----------------
  router.get(
    '/api/customers',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['billing', 'sales']),
    async (c) => {
      const search = c.url.searchParams.get('search') ?? '';
      const { paginated, page, limit, offset } = parsePaginationQuery(c.url);
      if (paginated && limit !== undefined && offset !== undefined) {
        const result = await listCustomersPaginatedD1(c.env.DB, { search, limit, offset });
        return jsonResponse(
          {
            customers: result.customers,
            pagination: {
              page,
              limit,
              total: result.total,
              totalPages: Math.max(1, Math.ceil(result.total / limit)),
            },
          },
          200,
          c.responseHeaders
        );
      }
      const customers = await searchCustomersD1(c.env.DB, search, 10);
      return jsonResponse({ customers }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/customers/:id',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['billing', 'sales']),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'customer');
      const customer = await getCustomerByIdD1(c.env.DB, id);
      if (!customer) return errorResponse(404, 'Customer not found.', c.responseHeaders);
      return jsonResponse({ customer }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/customers',
    requireAuth,
    enforceRateLimit('inventory'),
    requireAnyPermission(['billing', 'sales']),
    async (c) => {
      const b = await c.jsonBody();
      if (typeof b.name !== 'string' || !b.name.trim()) {
        return errorResponse(400, 'Customer name is required.', c.responseHeaders);
      }
      try {
        const customer = await createCustomerD1(
          c.env.DB,
          {
            name: b.name,
            phone: typeof b.phone === 'string' ? b.phone : '',
            address: typeof b.address === 'string' ? b.address : '',
          },
          c.authUser!.id,
          c.authUser!.username
        );
        return jsonResponse({ customer }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to create customer.', 'A customer with this phone number already exists.');
      }
    }
  );

  router.put(
    '/api/customers/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requireAnyPermission(['billing', 'sales']),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'customer');
      const b = await c.jsonBody();
      if (typeof b.name !== 'string' || !b.name.trim()) {
        return errorResponse(400, 'Customer name is required.', c.responseHeaders);
      }
      try {
        const customer = await updateCustomerD1(
          c.env.DB,
          id,
          {
            name: b.name,
            phone: typeof b.phone === 'string' ? b.phone : '',
            address: typeof b.address === 'string' ? b.address : '',
          },
          c.authUser!.id,
          c.authUser!.username
        );
        return jsonResponse({ customer }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update customer.', 'Another customer already uses this phone number.');
      }
    }
  );

  router.delete(
    '/api/customers/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('sales', 'deleteBills'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'customer');
      try {
        await deleteCustomerD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Customer not found.');
      }
    }
  );

  // ---------------- Sales Representatives ----------------
  router.get(
    '/api/sales-reps',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['billing', 'users', 'invoices']),
    async (c) => {
      const salesReps = await listAuthorizedSalesRepsD1(c.env.DB);
      return jsonResponse({ salesReps }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/sales-reps/manage',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('users'),
    async (c) => {
      const salesReps = await listSalesRepresentativesD1(c.env.DB);
      return jsonResponse({ salesReps }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/sales-reps/:id',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('users'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'sales representative');
      const salesRep = await getSalesRepresentativeByIdD1(c.env.DB, id);
      if (!salesRep) return errorResponse(404, 'Sales representative not found.', c.responseHeaders);
      return jsonResponse({ salesRep }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/sales-reps',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('users', 'addSalesReps'),
    async (c) => {
      const b = await c.jsonBody();
      if (
        typeof b.fullName !== 'string' ||
        !b.fullName.trim() ||
        typeof b.repName !== 'string' ||
        !b.repName.trim() ||
        typeof b.password !== 'string' ||
        b.password.length < 4
      ) {
        return errorResponse(
          400,
          'Full name, sales representative name, and password (min 4 characters) are required.',
          c.responseHeaders
        );
      }
      try {
        const salesRep = await createSalesRepresentativeD1(
          c.env.DB,
          {
            fullName: b.fullName,
            repName: b.repName,
            passwordHash: await hashPassword(b.password),
            isActive: b.isActive !== false,
          },
          c.authUser!.id,
          c.authUser!.username
        );
        return jsonResponse({ salesRep }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(
          err,
          'Failed to create sales representative.',
          'Sales representative name is already in use.'
        );
      }
    }
  );

  router.put(
    '/api/sales-reps/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('users', 'editSalesReps'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'sales representative');
      const b = await c.jsonBody();
      if (
        typeof b.fullName !== 'string' ||
        !b.fullName.trim() ||
        typeof b.repName !== 'string' ||
        !b.repName.trim()
      ) {
        return errorResponse(
          400,
          'Full name and sales representative name are required.',
          c.responseHeaders
        );
      }
      if (typeof b.password === 'string' && b.password.length > 0 && b.password.length < 4) {
        return errorResponse(
          400,
          'New sales representative password must be at least 4 characters.',
          c.responseHeaders
        );
      }
      try {
        const passwordHash =
          typeof b.password === 'string' && b.password.trim().length > 0
            ? await hashPassword(b.password)
            : undefined;
        const salesRep = await updateSalesRepresentativeD1(
          c.env.DB,
          id,
          {
            fullName: b.fullName,
            repName: b.repName,
            passwordHash,
            isActive: b.isActive !== undefined ? Boolean(b.isActive) : undefined,
          },
          c.authUser!.id,
          c.authUser!.username
        );
        return jsonResponse({ salesRep }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(
          err,
          'Failed to update sales representative.',
          'Sales representative name is already in use.'
        );
      }
    }
  );

  router.delete(
    '/api/sales-reps/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('users', 'deleteSalesReps'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'sales representative');
      try {
        await deleteSalesRepresentativeD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Sales representative not found.');
      }
    }
  );

  // ---------------- Bills ----------------
  router.get(
    '/api/bills',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('sales'),
    async (c) => {
      const dateRaw = c.url.searchParams.get('date');
      const date = dateRaw && dateRaw.trim() ? dateRaw.trim() : undefined;
      if (date && !isValidISODate(date)) {
        return errorResponse(400, 'Date filter must use YYYY-MM-DD format.', c.responseHeaders);
      }
      const search = c.url.searchParams.get('search') ?? undefined;
      const { paginated, page, limit, offset } = parsePaginationQuery(c.url);
      const bills = await listBillsD1(c.env.DB, { date, search, limit, offset });
      if (paginated && limit !== undefined) {
        const total = await countBillsD1(c.env.DB, { date, search });
        return jsonResponse(
          {
            bills,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            },
          },
          200,
          c.responseHeaders
        );
      }
      return jsonResponse({ bills }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/bills/:id',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('sales'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'bill');
      const bill = await getBillByIdD1(c.env.DB, id);
      if (!bill) return errorResponse(404, 'Bill not found.', c.responseHeaders);
      return jsonResponse({ bill }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/bills',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('billing', 'createBills'),
    async (c) => {
      const b = await c.jsonBody();
      const paymentMode = assertPaymentMode(b.paymentMode);
      if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
        return errorResponse(400, 'Sales representative password is required.', c.responseHeaders);
      }
      const discountAmount = assertNonNegativeNumber(b.discountAmount ?? 0, 'Discount amount');
      if (discountAmount > 0 && c.authUser!.role !== 'admin' && !c.authUser!.permissions.applyDiscounts) {
        return errorResponse(403, 'You do not have permission to apply bill discounts.', c.responseHeaders);
      }
      const idempotencyKey = getIdempotencyKey(c, b);
      try {
        const bill = await processBillTransactionD1(c.env.DB, {
          customerId: b.customerId !== undefined && b.customerId !== null ? Number(b.customerId) : null,
          customerName: String(b.customerName || 'Walk-in Customer'),
          customerPhone: String(b.customerPhone || ''),
          customerAddress: String(b.customerAddress || ''),
          paymentMode,
          discountAmount,
          salesRepKey: typeof b.salesRepKey === 'string' ? b.salesRepKey : null,
          salesRepId: b.salesRepId !== undefined && b.salesRepId !== null ? Number(b.salesRepId) : null,
          salesRepPassword: b.salesRepPassword,
          items: Array.isArray(b.items) ? (b.items as Array<{ productId: number; quantity: number }>) : [],
          actorUsername: c.authUser!.username,
          idempotencyKey,
        });
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ bill }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Unable to process transaction.');
      }
    }
  );

  router.put(
    '/api/bills/:id',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('sales', 'editBills'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'bill');
      const b = await c.jsonBody();
      const paymentMode = assertPaymentMode(b.paymentMode);
      try {
        const bill = await updateBillDetailsD1(
          c.env.DB,
          id,
          {
            customerName: String(b.customerName || 'Walk-in Customer'),
            customerPhone: String(b.customerPhone || ''),
            customerAddress: String(b.customerAddress || ''),
            paymentMode,
          },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ bill }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update bill.');
      }
    }
  );

  router.delete(
    '/api/bills/:id',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('sales', 'deleteBills'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'bill');
      try {
        await deleteBillTransactionD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to delete bill.');
      }
    }
  );

  // ---------------- Returns & Cash Refunds ----------------
  router.get(
    '/api/returns/eligible-items',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('billing', 'processReturns'),
    async (c) => {
      const search = c.url.searchParams.get('search') ?? '';
      const items = await searchReturnEligibleItemsD1(c.env.DB, search);
      return jsonResponse({ items }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/returns',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('sales'),
    async (c) => {
      const dateRaw = c.url.searchParams.get('date');
      const date = dateRaw && dateRaw.trim() ? dateRaw.trim() : undefined;
      if (date && !isValidISODate(date)) {
        return errorResponse(400, 'Date filter must use YYYY-MM-DD format.', c.responseHeaders);
      }
      const search = c.url.searchParams.get('search') ?? undefined;
      const { limit, offset } = parsePaginationQuery(c.url);
      const returns = await listReturnsD1(c.env.DB, { date, search, limit, offset });
      return jsonResponse({ returns }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/returns/:id',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('sales'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'return');
      const returnBill = await getReturnByIdD1(c.env.DB, id);
      if (!returnBill) return errorResponse(404, 'Return bill not found.', c.responseHeaders);
      return jsonResponse({ returnBill }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/returns',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('billing', 'processReturns'),
    async (c) => {
      const b = await c.jsonBody();
      const returnType: ReturnType = VALID_RETURN_TYPES.includes(b.returnType as ReturnType)
        ? (b.returnType as ReturnType)
        : 'product_return';

      if (
        returnType === 'product_return' &&
        b.refundMode &&
        !VALID_PAYMENT_MODES.includes(b.refundMode as PaymentMode)
      ) {
        return errorResponse(400, 'Select a valid refund mode (Cash, UPI, or Card).', c.responseHeaders);
      }
      const refundMode: PaymentMode =
        returnType === 'cash_refund'
          ? 'Cash'
          : VALID_PAYMENT_MODES.includes(b.refundMode as PaymentMode)
            ? (b.refundMode as PaymentMode)
            : 'Cash';

      if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
        return errorResponse(
          400,
          'Sales representative password is required to authorize the return.',
          c.responseHeaders
        );
      }

      const idempotencyKey = getIdempotencyKey(c, b);
      try {
        const returnBill = await processReturnTransactionD1(c.env.DB, {
          returnType,
          adjustOriginalBill: returnType === 'product_return' ? b.adjustOriginalBill !== false : false,
          refundMode,
          reason: typeof b.reason === 'string' ? b.reason : '',
          manualRefundAmount:
            b.manualRefundAmount !== undefined && b.manualRefundAmount !== null
              ? Number(b.manualRefundAmount)
              : undefined,
          originalBillNumber: typeof b.originalBillNumber === 'string' ? b.originalBillNumber : '',
          customerName: typeof b.customerName === 'string' ? b.customerName : '',
          customerPhone: typeof b.customerPhone === 'string' ? b.customerPhone : '',
          customerAddress: typeof b.customerAddress === 'string' ? b.customerAddress : '',
          salesRepKey: typeof b.salesRepKey === 'string' ? b.salesRepKey : null,
          salesRepId: b.salesRepId !== undefined && b.salesRepId !== null ? Number(b.salesRepId) : null,
          salesRepPassword: b.salesRepPassword,
          items: Array.isArray(b.items)
            ? (b.items as Array<{ originalBillItemId: number; quantity: number }>)
            : [],
          actorUsername: c.authUser!.username,
          idempotencyKey,
        });
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ returnBill }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Unable to process return transaction.');
      }
    }
  );

  // ---------------- Invoices ----------------
  router.get(
    '/api/invoices',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('invoices'),
    async (c) => {
      const dateRaw = c.url.searchParams.get('date');
      const date = dateRaw && dateRaw.trim() ? dateRaw.trim() : undefined;
      if (date && !isValidISODate(date)) {
        return errorResponse(400, 'Date filter must use YYYY-MM-DD format.', c.responseHeaders);
      }
      const statusRaw = (c.url.searchParams.get('status') ?? '').trim();
      const status = VALID_INVOICE_STATUSES.includes(statusRaw as InvoicePaymentStatus)
        ? (statusRaw as InvoicePaymentStatus)
        : undefined;
      const { paginated, page, limit, offset } = parsePaginationQuery(c.url);
      const invoices = await listInvoicesD1(c.env.DB, { date, status, limit, offset });
      if (paginated && limit !== undefined) {
        const total = await countInvoicesD1(c.env.DB, { date, status });
        return jsonResponse(
          {
            invoices,
            pagination: {
              page,
              limit,
              total,
              totalPages: Math.max(1, Math.ceil(total / limit)),
            },
          },
          200,
          c.responseHeaders
        );
      }
      return jsonResponse({ invoices }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/invoices/:id',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('invoices'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'invoice');
      const invoice = await getInvoiceByIdD1(c.env.DB, id);
      if (!invoice) return errorResponse(404, 'Invoice not found.', c.responseHeaders);
      return jsonResponse({ invoice }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/invoices',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('invoices', 'addInvoices'),
    async (c) => {
      const b = await c.jsonBody();
      if (!b.invoiceNumber || !b.invoiceDate || !b.supplierName) {
        return errorResponse(
          400,
          'Invoice number, invoice date, and supplier name are required.',
          c.responseHeaders
        );
      }
      if (!isValidISODate(String(b.invoiceDate).trim())) {
        return errorResponse(400, 'Invoice date must use YYYY-MM-DD format.', c.responseHeaders);
      }
      if (typeof b.salesRepPassword !== 'string' || !b.salesRepPassword) {
        return errorResponse(
          400,
          'Sales representative password is required to authorize this invoice.',
          c.responseHeaders
        );
      }
      const idempotencyKey = getIdempotencyKey(c, b);
      const paymentStatus = VALID_INVOICE_STATUSES.includes(b.paymentStatus as InvoicePaymentStatus)
        ? (b.paymentStatus as InvoicePaymentStatus)
        : 'pending';
      try {
        const invoice = await createInvoiceTransactionD1(
          c.env.DB,
          {
            invoiceDate: String(b.invoiceDate),
            invoiceNumber: String(b.invoiceNumber),
            supplierName: String(b.supplierName),
            supplierPhone: String(b.supplierPhone || ''),
            enteredTotalValue:
              b.enteredTotalValue !== undefined && b.enteredTotalValue !== null
                ? Number(b.enteredTotalValue)
                : undefined,
            paymentStatus,
            paidAmount: Number(b.paidAmount) || 0,
            notes: String(b.notes || ''),
            updateStock: b.updateStock !== false,
            salesRepKey: typeof b.salesRepKey === 'string' ? b.salesRepKey : null,
            salesRepId: b.salesRepId !== undefined && b.salesRepId !== null ? Number(b.salesRepId) : null,
            salesRepPassword: b.salesRepPassword,
            idempotencyKey,
            items: Array.isArray(b.items) ? (b.items as never[]) : [],
          },
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ invoice }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to create invoice.', 'An invoice with this invoice number already exists.');
      }
    }
  );

  router.put(
    '/api/invoices/:id',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('invoices', 'editInvoices'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'invoice');
      const b = await c.jsonBody();
      if (typeof b.supplierName !== 'string' || !b.supplierName.trim()) {
        return errorResponse(400, 'Supplier name is required.', c.responseHeaders);
      }
      if (b.invoiceDate && !isValidISODate(String(b.invoiceDate).trim())) {
        return errorResponse(400, 'Invoice date must use YYYY-MM-DD format.', c.responseHeaders);
      }
      try {
        const invoice = await updateInvoiceDetailsD1(
          c.env.DB,
          id,
          {
            supplierName: b.supplierName,
            supplierPhone: typeof b.supplierPhone === 'string' ? b.supplierPhone : '',
            invoiceDate: typeof b.invoiceDate === 'string' ? b.invoiceDate : undefined,
            notes: typeof b.notes === 'string' ? b.notes : '',
          },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ invoice }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update invoice.');
      }
    }
  );

  router.post(
    '/api/invoices/:id/pay',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('invoices', 'editInvoices'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'invoice');
      const b = await c.jsonBody();
      const amount = Number(b.amount);
      try {
        const invoice = await payInvoiceTransactionD1(
          c.env.DB,
          id,
          amount,
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ invoice }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to record payment.');
      }
    }
  );

  router.delete(
    '/api/invoices/:id',
    requireAuth,
    enforceRateLimit('billing'),
    requirePermission('invoices', 'deleteInvoices'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'invoice');
      try {
        await deleteInvoiceD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        c.ctx.waitUntil(invalidateAnalyticsCaches(c.env));
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Invoice not found.');
      }
    }
  );

  // ---------------- Users ----------------
  router.get(
    '/api/users',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('users'),
    async (c) => {
      const users = await listUsersD1(c.env.DB);
      return jsonResponse({ users }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/users/:id',
    requireAuth,
    enforceRateLimit('read'),
    requirePermission('users'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'user');
      const user = await getUserByIdD1(c.env.DB, id);
      if (!user) return errorResponse(404, 'User not found.', c.responseHeaders);
      return jsonResponse({ user }, 200, c.responseHeaders);
    }
  );

  router.post(
    '/api/users',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('users', 'addUsers'),
    async (c) => {
      const b = await c.jsonBody();
      const role: UserRole = VALID_USER_ROLES.includes(b.role as UserRole)
        ? (b.role as UserRole)
        : 'sales_rep';
      if (!b.fullName || !b.username || !b.password) {
        return errorResponse(
          400,
          'Full name, username, and login password are required.',
          c.responseHeaders
        );
      }
      if (String(b.password).length < 4) {
        return errorResponse(400, 'Login password must be at least 4 characters.', c.responseHeaders);
      }
      if (typeof b.salesPassword === 'string' && b.salesPassword.length > 0 && b.salesPassword.length < 4) {
        return errorResponse(
          400,
          'Sales password must be at least 4 characters when provided.',
          c.responseHeaders
        );
      }
      try {
        const user = await createUserD1(
          c.env.DB,
          {
            fullName: String(b.fullName),
            username: String(b.username),
            passwordHash: await hashPassword(String(b.password)),
            role,
            phone: String(b.phone || ''),
            email: String(b.email || ''),
            salesRepName: String(b.salesRepName || ''),
            salesPasswordHash:
              typeof b.salesPassword === 'string' && b.salesPassword.trim().length > 0
                ? await hashPassword(b.salesPassword)
                : '',
            isActive: b.isActive !== false,
            permissions: (b.permissions as never) ?? undefined,
          },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateKvKeys(c.env, ['dashboard:summary']));
        return jsonResponse({ user }, 201, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to create user.', 'Username is already taken.');
      }
    }
  );

  router.put(
    '/api/users/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('users', 'editUsers'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'user');
      const b = await c.jsonBody();
      const role: UserRole = VALID_USER_ROLES.includes(b.role as UserRole)
        ? (b.role as UserRole)
        : 'sales_rep';
      if (!b.fullName || !b.username) {
        return errorResponse(400, 'Full name and username are required.', c.responseHeaders);
      }
      if (typeof b.password === 'string' && b.password.length > 0 && b.password.length < 4) {
        return errorResponse(400, 'New login password must be at least 4 characters.', c.responseHeaders);
      }
      if (typeof b.salesPassword === 'string' && b.salesPassword.length > 0 && b.salesPassword.length < 4) {
        return errorResponse(400, 'New sales password must be at least 4 characters.', c.responseHeaders);
      }
      try {
        const user = await updateUserD1(
          c.env.DB,
          id,
          {
            fullName: String(b.fullName),
            username: String(b.username),
            passwordHash:
              typeof b.password === 'string' && b.password.trim().length > 0
                ? await hashPassword(b.password)
                : undefined,
            role,
            phone: String(b.phone || ''),
            email: String(b.email || ''),
            salesRepName: typeof b.salesRepName === 'string' ? b.salesRepName : undefined,
            salesPasswordHash:
              typeof b.salesPassword === 'string' && b.salesPassword.trim().length > 0
                ? await hashPassword(b.salesPassword)
                : undefined,
            isActive: Boolean(b.isActive),
            permissions: (b.permissions as never) ?? defaultPermissionsForRole(role),
          },
          c.authUser!.id,
          c.authUser!.username
        );
        c.ctx.waitUntil(invalidateKvKeys(c.env, ['dashboard:summary']));
        if (!user.isActive) {
          await revokeUserTempApiKeysD1(c.env.DB, user.id);
        }
        return jsonResponse({ user }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Failed to update user.', 'Username is already taken.');
      }
    }
  );

  router.delete(
    '/api/users/:id',
    requireAuth,
    enforceRateLimit('inventory'),
    requirePermission('users', 'deleteUsers'),
    async (c) => {
      const id = parsePositiveIntId(c.params.id, 'user');
      try {
        await deleteUserD1(c.env.DB, id, c.authUser!.id, c.authUser!.username);
        await revokeUserTempApiKeysD1(c.env.DB, id);
        c.ctx.waitUntil(invalidateKvKeys(c.env, ['dashboard:summary']));
        return jsonResponse({ ok: true }, 200, c.responseHeaders);
      } catch (err) {
        mapServiceError(err, 'Unable to delete user.');
      }
    }
  );

  // ---------------- Reports & Daily Accounts ----------------
  router.get(
    '/api/reports',
    requireAuth,
    enforceRateLimit('reports'),
    requirePermission('reports'),
    async (c) => {
      const today = getLocalTodayISO();
      const thirtyDaysAgo = shiftLocalDaysISO(-29, today);
      const rawFrom = (c.url.searchParams.get('dateFrom') || '').trim() || thirtyDaysAgo;
      const rawTo = (c.url.searchParams.get('dateTo') || '').trim() || today;
      if (!isValidISODate(rawFrom) || !isValidISODate(rawTo)) {
        return errorResponse(400, 'dateFrom and dateTo must be valid YYYY-MM-DD dates.', c.responseHeaders);
      }
      const dateFrom = rawFrom <= rawTo ? rawFrom : rawTo;
      const dateTo = rawFrom <= rawTo ? rawTo : rawFrom;

      const report = await getKvCachedOrCompute(
        c.env,
        `reports:${dateFrom}:${dateTo}`,
        KV_CACHE_TTL_SECONDS.reports,
        () => getReportsDataD1(c.env.DB, dateFrom, dateTo)
      );
      return jsonResponse({ report }, 200, c.responseHeaders);
    }
  );

  router.get(
    '/api/reports/daily-accounts',
    requireAuth,
    enforceRateLimit('reports'),
    requirePermission('reports'),
    async (c) => {
      const today = getLocalTodayISO();
      const thirtyDaysAgo = shiftLocalDaysISO(-29, today);
      const rawFrom = (c.url.searchParams.get('dateFrom') || '').trim() || thirtyDaysAgo;
      const rawTo = (c.url.searchParams.get('dateTo') || '').trim() || today;
      if (!isValidISODate(rawFrom) || !isValidISODate(rawTo)) {
        return errorResponse(400, 'dateFrom and dateTo must be valid YYYY-MM-DD dates.', c.responseHeaders);
      }
      const dateFrom = rawFrom <= rawTo ? rawFrom : rawTo;
      const dateTo = rawFrom <= rawTo ? rawTo : rawFrom;
      const accounts = await listDailyAccountsD1(c.env.DB, dateFrom, dateTo);
      return jsonResponse({ accounts }, 200, c.responseHeaders);
    }
  );

  router.put(
    '/api/reports/daily-accounts/:date',
    requireAuth,
    enforceRateLimit('reports'),
    requirePermission('reports'),
    async (c) => {
      const date = (c.params.date || '').trim();
      if (!isValidISODate(date)) {
        return errorResponse(400, 'Date must use YYYY-MM-DD format.', c.responseHeaders);
      }
      const b = await c.jsonBody();
      const openingBalance = assertNonNegativeNumber(b.openingBalance ?? 0, 'Opening balance');
      const expenses = assertNonNegativeNumber(b.expenses ?? 0, 'Expenses');
      const rawDenoms =
        b.denoms && typeof b.denoms === 'object' ? (b.denoms as Record<number, string>) : {};
      const account = await upsertDailyAccountD1(c.env.DB, {
        date,
        openingBalance,
        expenses,
        denoms: rawDenoms,
        updatedBy: c.authUser?.username || 'system',
      });
      return jsonResponse({ account }, 200, c.responseHeaders);
    }
  );

  // ---------------- Audit Logs ----------------
  router.get(
    '/api/audit-logs',
    requireAuth,
    enforceRateLimit('reports'),
    requireAnyPermission(['users', 'settings', 'reports']),
    async (c) => {
      const entityType = c.url.searchParams.get('entityType') ?? undefined;
      const action = c.url.searchParams.get('action') ?? undefined;
      const { page, limit, offset } = parsePaginationQuery(c.url);
      const safeLimit = limit ?? 50;
      const safeOffset = offset ?? 0;

      const result = await listAuditLogsD1(c.env.DB, {
        entityType,
        action,
        limit: safeLimit,
        offset: safeOffset,
      });

      return jsonResponse(
        {
          logs: result.logs,
          pagination: {
            page,
            limit: safeLimit,
            total: result.total,
            totalPages: Math.max(1, Math.ceil(result.total / safeLimit)),
          },
        },
        200,
        c.responseHeaders
      );
    }
  );

  // ---------------- Printers (Edge Hardware Bridge Notice) ----------------
  const printerBridgeUnavailable = (c: { responseHeaders: Headers }) =>
    errorResponse(
      501,
      'Direct USB/CUPS/TCP-9100 printer sockets are unavailable on Cloudflare Workers. Use browser thermal printing or connect a local store print bridge.',
      c.responseHeaders,
      { bridgeRequired: true }
    );

  router.get(
    '/api/printers/discover',
    requireAuth,
    enforceRateLimit('read'),
    requireAnyPermission(['settings', 'billing', 'barcodes', 'inventory', 'sales']),
    async (c) => printerBridgeUnavailable(c)
  );
  router.post(
    '/api/printers/test',
    requireAuth,
    enforceRateLimit('inventory'),
    requireAnyPermission(['settings', 'billing', 'barcodes']),
    async (c) => printerBridgeUnavailable(c)
  );
  router.post(
    '/api/printers/print',
    requireAuth,
    enforceRateLimit('billing'),
    requireAnyPermission(['settings', 'billing', 'barcodes', 'inventory', 'sales']),
    async (c) => printerBridgeUnavailable(c)
  );
}
