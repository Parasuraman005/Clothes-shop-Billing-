import { Router } from 'express';
import { discoverPrinters, printRawJob, testPrinterConnection } from '../controllers/printerController.ts';
import { requireAnyPermission, requireAuth } from '../middleware/authMiddleware.ts';

const router = Router();

router.use(requireAuth);

router.get(
  '/discover',
  requireAnyPermission(['settings', 'billing', 'barcodes', 'inventory', 'sales']),
  discoverPrinters
);
router.post(
  '/test',
  requireAnyPermission(['settings', 'billing', 'barcodes']),
  testPrinterConnection
);
router.post(
  '/print',
  requireAnyPermission(['settings', 'billing', 'barcodes', 'inventory', 'sales']),
  printRawJob
);

export default router;
