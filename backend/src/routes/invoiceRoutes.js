import express from 'express';
import {
    createInvoice, createFromSalesOrder, getInvoices, getInvoiceById,
    getAgingSummary, changeInvoiceStatus, deleteInvoice, getInvoicePrintJson,
    getPublicInvoiceReceipt, sendInvoiceSmsHandler, getCustomerOutstandingDebts,
} from '../controllers/invoiceController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validateMiddleware.js';
import {
    createInvoiceSchema, updateInvoiceSchema, createFromSalesOrderSchema,
} from '../validators/invoiceValidator.js';

const router = express.Router();

// Public endpoints (SMS digital bill view & external Bluetooth Print Android app)
router.get('/public/:id', getPublicInvoiceReceipt);
router.get('/:id/print-json', getInvoicePrintJson);

router.use(protect);

router.get('/customer/:customerId/outstanding', getCustomerOutstandingDebts);

router.post('/:id/send-sms', sendInvoiceSmsHandler);

router.get('/aging/summary', getAgingSummary);

router
    .route('/')
    .get(getInvoices)
    .post(
        authorize('admin', 'manager', 'accountant', 'sales_manager'),
        validate(createInvoiceSchema),
        createInvoice
    );

router.post(
    '/from-sales-order',
    authorize('admin', 'manager', 'accountant', 'sales_manager'),
    validate(createFromSalesOrderSchema),
    createFromSalesOrder
);

router.get('/:id', getInvoiceById);
router.delete('/:id', authorize('admin', 'manager', 'accountant'), deleteInvoice);

router.patch(
    '/:id/status',
    authorize('admin', 'manager', 'accountant', 'sales_manager'),
    changeInvoiceStatus
);

export default router;