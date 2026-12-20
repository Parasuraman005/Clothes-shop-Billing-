import { Router } from 'express';
import { getAuditLogs } from '../controllers/auditController.ts';
import { requireAnyPermission, requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requireAnyPermission(['users', 'settings', 'reports']), getAuditLogs);

export default router;
