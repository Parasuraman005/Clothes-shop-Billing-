import { Router } from 'express';
import { fetchSettings, saveSettings } from '../controllers/settingsController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, fetchSettings);
router.put('/', requireAuth, requirePermission('settings', 'modifySettings'), saveSettings);

export default router;
