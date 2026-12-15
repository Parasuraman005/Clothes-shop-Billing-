import { Router } from 'express';
import {
  addSalesRep,
  editSalesRep,
  getAuthorizedSalesReps,
  getManagedSalesReps,
  getSalesRep,
  removeSalesRep,
} from '../controllers/salesRepController.ts';
import { requireAnyPermission, requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['billing', 'users', 'invoices']), getAuthorizedSalesReps);
router.get('/manage', requireAuth, requirePermission('users'), getManagedSalesReps);
router.get('/:id', requireAuth, requirePermission('users'), getSalesRep);
router.post('/', requireAuth, requirePermission('users', 'addSalesReps'), addSalesRep);
router.put('/:id', requireAuth, requirePermission('users', 'editSalesReps'), editSalesRep);
router.delete('/:id', requireAuth, requirePermission('users', 'deleteSalesReps'), removeSalesRep);

export default router;
