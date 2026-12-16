import express from 'express';
import {
    createSalesOrder, getSalesOrders, getSalesOrderById,
    updateSalesOrder, changeSalesOrderStatus, deleteSalesOrder,
    processPosReturn,
} from '../controllers/salesOrderController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';
import { validate } from '../middleware/validateMiddleware.js';
import { createSalesOrderSchema, updateSalesOrderSchema } from '../validators/salesOrderValidator.js';

const router = express.Router();
router.use(protect);

router.post(
    '/pos-return',
    authorize('admin', 'manager', 'sales_manager', 'sales_rep'),
    processPosReturn
);

router
    .route('/')
    .get(getSalesOrders)
    .post(
        authorize('admin', 'manager', 'sales_manager', 'sales_rep'),
        validate(createSalesOrderSchema),
        createSalesOrder
    );

router
    .route('/:id')
    .get(getSalesOrderById)
    .put(
        authorize('admin', 'manager', 'sales_manager', 'sales_rep'),
        validate(updateSalesOrderSchema),
        updateSalesOrder
    )
    .delete(authorize('admin', 'manager', 'sales_manager'), deleteSalesOrder);

router.patch(
    '/:id/status',
    authorize('admin', 'manager', 'sales_manager', 'accountant', 'warehouse_staff'),
    changeSalesOrderStatus
);

export default router;