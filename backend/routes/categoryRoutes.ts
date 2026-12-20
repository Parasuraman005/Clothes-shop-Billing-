import { Router } from 'express';
import { addCategory, editCategory, getCategories, removeCategory } from '../controllers/categoryController.ts';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['inventory', 'billing', 'invoices', 'barcodes']), getCategories);
router.post('/', requireAuth, requirePermission('inventory'), requireAnyPermission(['addProducts', 'editProducts']), addCategory);
router.put('/:id', requireAuth, requirePermission('inventory', 'editProducts'), editCategory);
router.delete('/:id', requireAuth, requirePermission('inventory', 'deleteProducts'), removeCategory);

export default router;
