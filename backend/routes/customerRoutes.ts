import { Router } from 'express';
import { addCustomer, editCustomer, getCustomer, getCustomers, removeCustomer } from '../controllers/customerController.ts';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['billing', 'sales']), getCustomers);
router.get('/:id', requireAuth, requireAnyPermission(['billing', 'sales']), getCustomer);
router.post('/', requireAuth, requireAnyPermission(['billing', 'sales']), addCustomer);
router.put('/:id', requireAuth, requireAnyPermission(['billing', 'sales']), editCustomer);
router.delete('/:id', requireAuth, requirePermission('sales', 'deleteBills'), removeCustomer);

export default router;
