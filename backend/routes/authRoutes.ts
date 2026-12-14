import { Router } from 'express';
import { getAuthStatus, getCurrentUser, login, setupAdmin } from '../controllers/authController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/status', getAuthStatus);
router.post('/setup-admin', setupAdmin);
router.post('/login', login);
router.get('/me', requireAuth, getCurrentUser);

export default router;
