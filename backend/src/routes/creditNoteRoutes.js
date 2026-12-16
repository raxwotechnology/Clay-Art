import express from 'express';
import {
    createCreditNote, getCreditNotes, getCreditNoteById, applyCreditNote,
    getCreditSales, recordCreditSalePayment,
} from '../controllers/creditNoteController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();
router.use(protect);

router.route('/')
    .get(getCreditNotes)
    .post(authorize('admin', 'manager', 'accountant'), createCreditNote);

// Credit Sales (Naya Potha) routes - MUST come before /:id
router.get('/credit-sales', getCreditSales);
router.post('/credit-sales/:invoiceId/payment', authorize('admin', 'manager', 'accountant'), recordCreditSalePayment);

router.route('/:id').get(getCreditNoteById);
router.post('/:id/apply', authorize('admin', 'manager', 'accountant'), applyCreditNote);

export default router;