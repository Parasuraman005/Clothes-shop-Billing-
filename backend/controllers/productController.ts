import type { Request, Response } from 'express';
import type { GstRateOption } from '../../shared/types.ts';
import {
  countProducts,
  createProduct,
  deleteProduct,
  getNextProductCode,
  getProductById,
  listProducts,
  updateProduct,
} from '../../database/index.ts';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.ts';
import { invalidateAnalyticsCaches, invalidateCacheKeys } from '../services/cacheService.ts';
import { parsePaginationQuery, parsePositiveIntId } from '../utils/httpError.ts';

export function getNextCode(_req: Request, res: Response): void {
  res.json({ nextProductCode: getNextProductCode() });
}

export function getProducts(req: Request, res: Response): void {
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const category = typeof req.query.category === 'string' ? req.query.category : undefined;
  const { paginated, page, limit, offset } = parsePaginationQuery(req);

  const products = listProducts(search, { category, limit, offset });
  if (paginated && limit !== undefined) {
    const total = countProducts(search, category);
    res.json({
      products,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
    return;
  }

  res.json({ products });
}

export function getProduct(req: Request, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'product');
  const product = getProductById(id);
  if (!product) {
    res.status(404).json({ error: 'Product not found.' });
    return;
  }
  res.json({ product });
}

export function addProduct(req: AuthenticatedRequest, res: Response): void {
  const b = req.body ?? {};
  if (!b.barcode || !b.name || !b.category || !b.size || !b.colour) {
    res.status(400).json({ error: 'Barcode, product name, category, size, and colour are required.' });
    return;
  }
  const offerRaw = b.offerRate !== null && b.offerRate !== undefined && b.offerRate !== '' ? Number(b.offerRate) : null;
  if (offerRaw !== null && (!Number.isFinite(offerRaw) || offerRaw < 0)) {
    res.status(400).json({ error: 'Offer rate must be a valid non-negative number.' });
    return;
  }
  try {
    const product = createProduct(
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
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateCacheKeys(['categories:all']);
    invalidateAnalyticsCaches();
    res.status(201).json({ product });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'A product with this barcode already exists.'
        : err instanceof Error
          ? err.message
          : 'Failed to add product.';
    res.status(400).json({ error: msg });
  }
}

export function editProduct(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'product');
  const b = req.body ?? {};
  if (!b.barcode || !b.name || !b.category || !b.size || !b.colour) {
    res.status(400).json({ error: 'Barcode, product name, category, size, and colour are required.' });
    return;
  }
  const offerRaw = b.offerRate !== null && b.offerRate !== undefined && b.offerRate !== '' ? Number(b.offerRate) : null;
  if (offerRaw !== null && (!Number.isFinite(offerRaw) || offerRaw < 0)) {
    res.status(400).json({ error: 'Offer rate must be a valid non-negative number.' });
    return;
  }
  try {
    const product = updateProduct(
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
      req.authUser!.id,
      req.authUser!.username
    );
    invalidateCacheKeys(['categories:all']);
    invalidateAnalyticsCaches();
    res.json({ product });
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('UNIQUE')
        ? 'Another product already uses this barcode.'
        : err instanceof Error
          ? err.message
          : 'Failed to update product.';
    const status = err instanceof Error && err.message.includes('not found') ? 404 : 400;
    res.status(status).json({ error: msg });
  }
}

export function removeProduct(req: AuthenticatedRequest, res: Response): void {
  const id = parsePositiveIntId(req.params.id, 'product');
  try {
    deleteProduct(id, req.authUser!.id, req.authUser!.username);
    invalidateAnalyticsCaches();
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Product not found.' });
  }
}
