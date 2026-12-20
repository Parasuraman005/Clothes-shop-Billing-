import { Router } from 'express';
import { checkDatabaseHealth } from '../../database/index.ts';
import { apiNotFoundHandler } from '../middleware/errorMiddleware.ts';
import { apiRateLimiter, writeRateLimiter } from '../middleware/rateLimitMiddleware.ts';
import auditRoutes from './auditRoutes.ts';
import authRoutes from './authRoutes.ts';
import billRoutes from './billRoutes.ts';
import categoryRoutes from './categoryRoutes.ts';
import customerRoutes from './customerRoutes.ts';
import dashboardRoutes from './dashboardRoutes.ts';
import invoiceRoutes from './invoiceRoutes.ts';
import printerRoutes from './printerRoutes.ts';
import productRoutes from './productRoutes.ts';
import reportRoutes from './reportRoutes.ts';
import returnRoutes from './returnRoutes.ts';
import salesRepRoutes from './salesRepRoutes.ts';
import settingsRoutes from './settingsRoutes.ts';
import userRoutes from './userRoutes.ts';

const apiRouter = Router();

apiRouter.use(apiRateLimiter);
apiRouter.use(writeRateLimiter);

apiRouter.get('/health', (_req, res) => {
  const dbHealthy = checkDatabaseHealth();
  if (!dbHealthy) {
    res.status(503).json({ ok: false, status: 'degraded' });
    return;
  }
  res.json({ ok: true, status: 'healthy', timestamp: new Date().toISOString() });
});

apiRouter.use('/auth', authRoutes);
apiRouter.use('/customers', customerRoutes);
apiRouter.use('/categories', categoryRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/settings', settingsRoutes);
apiRouter.use('/printers', printerRoutes);
apiRouter.use('/products', productRoutes);
apiRouter.use('/sales-reps', salesRepRoutes);
apiRouter.use('/bills', billRoutes);
apiRouter.use('/returns', returnRoutes);
apiRouter.use('/invoices', invoiceRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/reports', reportRoutes);
apiRouter.use('/audit-logs', auditRoutes);

apiRouter.use(apiNotFoundHandler);

export default apiRouter;
