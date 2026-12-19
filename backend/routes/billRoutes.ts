import { Router } from 'express';
import { createBill, editBill, getBill, getBills, removeBill } from '../controllers/billController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requirePermission('sales'), getBills);
router.get('/:id', requireAuth, requirePermission('sales'), getBill);
router.post('/', requireAuth, requirePermission('billing', 'createBills'), createBill);
router.put('/:id', requireAuth, requirePermission('sales', 'editBills'), editBill);
router.delete('/:id', requireAuth, requirePermission('sales', 'deleteBills'), removeBill);

export default router;
