import { Router } from 'express';
import {
  getAuthStatus,
  getCurrentUser,
  login,
  logout,
  rotateTempKey,
  setupAdmin,
} from '../controllers/authController.ts';
import { requireAuth } from '../middleware/authMiddleware.ts';
import { authRateLimiter } from '../middleware/rateLimitMiddleware.ts';

const router = Router();

router.get('/status', getAuthStatus);
router.post('/setup-admin', authRateLimiter, setupAdmin);
router.post('/login', authRateLimiter, login);
router.post('/temp-key', requireAuth, rotateTempKey);
router.post('/logout', requireAuth, logout);
router.get('/me', requireAuth, getCurrentUser);

export default router;
