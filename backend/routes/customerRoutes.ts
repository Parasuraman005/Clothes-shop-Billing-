import { Router } from 'express';
import { getCustomers } from '../controllers/customerController.ts';
import { requireAnyPermission, requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['billing', 'sales']), getCustomers);

export default router;
