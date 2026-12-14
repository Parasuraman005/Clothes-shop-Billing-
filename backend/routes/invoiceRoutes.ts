import { Router } from 'express';
import { createInvoice, getInvoices, payInvoice, removeInvoice } from '../controllers/invoiceController.ts';
import { requireAuth, requirePermission } from '../middleware/authMiddleware.ts';

const router = Router();

router.get('/', requireAuth, requirePermission('invoices'), getInvoices);
router.post('/', requireAuth, requirePermission('invoices', 'addInvoices'), createInvoice);
router.post('/:id/pay', requireAuth, requirePermission('invoices', 'editInvoices'), payInvoice);
router.delete('/:id', requireAuth, requirePermission('invoices', 'deleteInvoices'), removeInvoice);

export default router;
