import { Router } from 'express';
import { getDashboard } from '../controllers/dashboardController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, getDashboard);

export default router;
