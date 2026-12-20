import { Router } from 'express';
import {
  createReturn,
  getReturn,
  getReturns,
  searchEligibleItems,
} from '../controllers/returnController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get(
  '/eligible-items',
  requireAuth,
  requirePermission('billing', 'processReturns'),
  searchEligibleItems
);
router.get('/', requireAuth, requirePermission('sales'), getReturns);
router.get('/:id', requireAuth, requirePermission('sales'), getReturn);
router.post('/', requireAuth, requirePermission('billing', 'processReturns'), createReturn);

export default router;
