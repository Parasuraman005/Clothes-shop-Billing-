import { Router } from 'express';
import { addProduct, editProduct, getProducts, removeProduct } from '../controllers/productController.ts';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['billing', 'inventory', 'invoices', 'barcodes']), getProducts);
router.post('/', requireAuth, requirePermission('inventory', 'addProducts'), addProduct);
router.put('/:id', requireAuth, requirePermission('inventory', 'editProducts'), editProduct);
router.delete('/:id', requireAuth, requirePermission('inventory', 'deleteProducts'), removeProduct);

export default router;
