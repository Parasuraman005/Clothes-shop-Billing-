import { Router } from 'express';
import { addCategory, getCategories } from '../controllers/categoryController.ts';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['inventory', 'billing', 'invoices', 'barcodes']), getCategories);
router.post('/', requireAuth, requirePermission('inventory'), requireAnyPermission(['addProducts', 'editProducts']), addCategory);

export default router;
