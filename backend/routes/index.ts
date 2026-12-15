import { Router } from 'express';
import authRoutes from './authRoutes.ts';
import billRoutes from './billRoutes.ts';
import categoryRoutes from './categoryRoutes.ts';
import customerRoutes from './customerRoutes.ts';
import dashboardRoutes from './dashboardRoutes.ts';
import invoiceRoutes from './invoiceRoutes.ts';
import productRoutes from './productRoutes.ts';
import reportRoutes from './reportRoutes.ts';
import salesRepRoutes from './salesRepRoutes.ts';
import settingsRoutes from './settingsRoutes.ts';
import userRoutes from './userRoutes.ts';

const apiRouter = Router();

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true });
});

apiRouter.use('/auth', authRoutes);
apiRouter.use('/customers', customerRoutes);
apiRouter.use('/categories', categoryRoutes);
apiRouter.use('/dashboard', dashboardRoutes);
apiRouter.use('/settings', settingsRoutes);
apiRouter.use('/products', productRoutes);
apiRouter.use('/sales-reps', salesRepRoutes);
apiRouter.use('/bills', billRoutes);
apiRouter.use('/invoices', invoiceRoutes);
apiRouter.use('/users', userRoutes);
apiRouter.use('/reports', reportRoutes);

export default apiRouter;
