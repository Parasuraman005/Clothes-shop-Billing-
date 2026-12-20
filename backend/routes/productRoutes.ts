import { Router } from 'express';
import {
  addProduct,
  editProduct,
  getNextCode,
  getProduct,
  getProducts,
  removeProduct,
} from '../controllers/productController.ts';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/next-code', requireAuth, requirePermission('inventory'), getNextCode);
router.get('/', requireAuth, requireAnyPermission(['billing', 'inventory', 'invoices', 'barcodes']), getProducts);
router.get('/:id', requireAuth, requireAnyPermission(['billing', 'inventory', 'invoices', 'barcodes']), getProduct);
router.post('/', requireAuth, requirePermission('inventory', 'addProducts'), addProduct);
router.put('/:id', requireAuth, requirePermission('inventory', 'editProducts'), editProduct);
router.delete('/:id', requireAuth, requirePermission('inventory', 'deleteProducts'), removeProduct);

export default router;
