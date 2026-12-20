import { Router } from 'express';
import { getDailyAccounts, getReports, saveDailyAccount } from '../controllers/reportController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requirePermission('reports'), getReports);
router.get('/daily-accounts', requireAuth, requirePermission('reports'), getDailyAccounts);
router.put('/daily-accounts/:date', requireAuth, requirePermission('reports'), saveDailyAccount);

export default router;
