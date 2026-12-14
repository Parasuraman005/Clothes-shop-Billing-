import { Router } from 'express';
import { getReports } from '../controllers/reportController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requirePermission('reports'), getReports);

export default router;
