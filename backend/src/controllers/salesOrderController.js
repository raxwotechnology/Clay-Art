import asyncHandler from 'express-async-handler';
import SalesOrder from '../models/SalesOrder.js';
import Customer from '../models/Customer.js';
import Product from '../models/Product.js';
import Warehouse from '../models/Warehouse.js';
import {
    decreaseStock, increaseStock,
} from '../services/stockService.js';
import StockItem from '../models/StockItem.js';
import { generateInvoiceFromOrders, updateCustomerBalance } from './invoiceController.js';
import { sendInvoiceSms } from '../services/smsService.js';
import { runTransaction } from '../utils/runTransaction.js';

/**
 * Create Sales Order
 */
export const createSalesOrder = asyncHandler(async (req, res) => {
    const {
        customerId, items, shippingAddressLabel, creditOverride, creditOverrideReason,
        receiptDelivery, smsPhone, frontendBaseUrl,
        returnItems = [], returnRefundMethod = 'cash',
        ...rest
    } = req.body;

    // Fetch customer
    const customer = await Customer.findById(customerId).populate('customerGroupId');
    if (!customer) {
        res.status(404); throw new Error('Customer not found');
    }

    // const Warehouse = (await import('../models/Warehouse.js')).default;
    let warehouse = null;

    if (req.body.sourceWarehouseId) {
        warehouse = await Warehouse.findById(req.body.sourceWarehouseId);
        if (!warehouse) { res.status(404); throw new Error('Warehouse not found'); }
    } else if (req.user.role === 'sales_rep') {
        // If Sales Rep, find their assigned Van Warehouse
        warehouse = await Warehouse.findOne({ warehouseManager: req.user._id, isActive: true });
        if (!warehouse) {
            // Fall back to default if no specific van assigned
            warehouse = await Warehouse.findOne({ isDefault: true, isActive: true });
        }
    } else {
        // Fall back to default warehouse
        warehouse = await Warehouse.findOne({ isDefault: true, isActive: true });
    }

    // Block on credit hold
    if (customer.creditStatus?.onCreditHold && !creditOverride) {
        res.status(400);
        throw new Error(`Customer is on credit hold: ${customer.creditStatus.creditHoldReason || 'No reason provided'}`);
    }

    if (customer.status === 'blacklisted') {
        res.status(400);
        throw new Error('Cannot create order for blacklisted customer');
    }

    // Fetch and snapshot products
    const productIds = items.map((i) => i.productId);
    const products = await Product.find({ _id: { $in: productIds }, status: 'active' });
    const productMap = new Map(products.map((p) => [p._id.toString(), p]));

    // Build line items
    const enrichedItems = [];
    for (const item of items) {
        const product = productMap.get(item.productId);
        if (!product) {
            res.status(400);
            throw new Error(`Product ${item.productId} not found or inactive`);
        }

        enrichedItems.push({
            productId: product._id,
            productCode: product.productCode,
            productName: product.name,
            orderedQuantity: item.orderedQuantity,
            unitOfMeasure: product.unitOfMeasure,
            listPrice: product.basePrice,
            unitPrice: item.unitPrice ?? product.basePrice,
            discountPercent: item.discountPercent || 0,
            discountAmount: item.discountAmount || 0,
            taxRate: item.taxRate ?? (product.tax?.taxRate || 0),
            taxable: item.taxable ?? (product.tax?.taxable ?? true),
            notes: item.notes,
        });
    }

    // Snapshot addresses
    const billingAddress = customer.billingAddress?.toObject?.() || customer.billingAddress;
    let shippingAddress = billingAddress;
    if (shippingAddressLabel && customer.shippingAddresses?.length) {
        const match = customer.shippingAddresses.find((a) => a.label === shippingAddressLabel);
        if (match) shippingAddress = match.toObject?.() || match;
    } else if (customer.shippingAddresses?.length) {
        const def = customer.shippingAddresses.find((a) => a.isDefault) || customer.shippingAddresses[0];
        shippingAddress = def.toObject?.() || def;
    }

    // Build order
    const orderData = {
        ...rest,
        customerId: customer._id,
        sourceWarehouseId: warehouse?._id,
        sourceWarehouseSnapshot: warehouse ? {
            name: warehouse.name,
            warehouseCode: warehouse.warehouseCode,
        } : undefined,
        customerSnapshot: {
            name: customer.displayName,
            code: customer.customerCode,
            taxRegistrationNumber: customer.taxRegistrationNumber,
            contactName: customer.primaryContact?.name,
            phone: (smsPhone && smsPhone.trim()) || customer.primaryContact?.phone,
        },
        billingAddress,
        shippingAddress,
        shippingAddressLabel,
        salesRepId: customer.assignedSalesRep || req.user._id,
        items: enrichedItems,
        paymentTerms: {
            type: customer.paymentTerms?.type || 'cod',
            creditDays: customer.paymentTerms?.creditDays || 0,
        },
        createdBy: req.user._id,
    };

    const order = new SalesOrder(orderData);

    // Use transaction for stock and invoice
    let invoice;
    try {
        await runTransaction(async (session) => {
            const tempStatus = orderData.status || 'draft';
            order.status = 'draft';
            await order.save({ session });

            // Credit check for credit-term customers
            if (customer.paymentTerms?.type === 'credit') {
                const available = customer.creditStatus?.availableCredit || 0;
                const required = order.grandTotal;
                const passed = required <= available;

                order.creditCheck = {
                    performed: true, passed,
                    creditAvailable: available, creditRequired: required,
                    overridden: false,
                };

                if (!passed) {
                    if (creditOverride && ['admin', 'manager', 'accountant'].includes(req.user.role)) {
                        order.creditCheck.overridden = true;
                        order.creditCheck.overrideReason = creditOverrideReason;
                        order.creditCheck.overrideBy = req.user._id;
                        order.status = tempStatus;
                    } else {
                        order.status = 'pending_approval';
                        order.holdReason = `Exceeds credit limit. Required: ${required}, Available: ${available}`;
                        order.isOnHold = true;
                    }
                } else {
                    order.status = tempStatus;
                }
            } else {
                order.status = tempStatus;
            }

            // Deduct stock if approved (common for POS)
            if (order.status === 'approved') {
                for (const item of order.items) {
                    const stockItem = await StockItem.findOne({
                        productId: item.productId,
                        warehouseId: warehouse._id,
                        batchNumber: null,
                    }).session(session);

                    if (!stockItem || stockItem.quantities.onHand < item.orderedQuantity) {
                        throw new Error(`Insufficient stock for "${item.productName}"`);
                    }

                    await decreaseStock({
                        productId: item.productId, warehouseId: warehouse._id,
                        quantity: item.orderedQuantity, movementType: 'sale_dispatch',
                        sourceDocument: { type: 'sales_order', id: order._id, number: order.orderNumber },
                        reason: 'Order created as approved', userId: req.user._id, session,
                    });
                    item.dispatchedQuantity = item.orderedQuantity;
                    item.lineStatus = 'dispatched';
                }
                order.approvedBy = req.user._id;
                order.approvedAt = new Date();
            }

            await order.save({ session });

            // AUTO-INVOICE AND PAYMENT for POS
            if (order.source === 'pos' && order.status === 'approved') {
                invoice = await generateInvoiceFromOrders({
                    salesOrderIds: [order._id],
                    createdBy: req.user._id,
                    session,
                });
                // Fetch models dynamically to avoid circular dependencies
                const Payment = (await import('../models/Payment.js')).default;
                const PosSession = (await import('../models/PosSession.js')).default;
                const BankAccount = (await import('../models/BankAccount.js')).default;

                // Handle POS Return + Exchange if returnItems are included
                let returnCreditTotal = 0;
                if (Array.isArray(returnItems) && returnItems.length > 0) {
                    const CustomerReturn = (await import('../models/CustomerReturn.js')).default;
                    const DamageRecord = (await import('../models/DamageRecord.js')).default;
                    const CreditNote = (await import('../models/CreditNote.js')).default;

                    const retProdIds = returnItems.map((r) => r.productId);
                    const retProducts = await Product.find({ _id: { $in: retProdIds } }).session(session);
                    const retPMap = new Map(retProducts.map((p) => [p._id.toString(), p]));

                    const enrichedRetItems = returnItems.map((ri) => {
                        const p = retPMap.get(ri.productId.toString());
                        if (!p) throw new Error(`Return product ${ri.productId} not found`);
                        const qty = +ri.quantityReturned || 0;
                        const price = +ri.unitPrice ?? p.basePrice ?? 0;
                        const cond = ri.condition === 'damaged' ? 'damaged' : 'resellable';
                        return {
                            productId: p._id,
                            productCode: p.productCode,
                            productName: p.name,
                            unitOfMeasure: p.unitOfMeasure,
                            quantityReturned: qty,
                            unitPrice: price,
                            reason: ri.reason || 'other',
                            condition: cond,
                            disposition: cond === 'damaged' ? 'scrap' : 'restock',
                            refundable: true,
                            refundAmount: +(qty * price).toFixed(2),
                            invoiceId: invoice._id,
                            salesOrderId: order._id,
                        };
                    });

                    const retDoc = new CustomerReturn({
                        customerId: order.customerId,
                        customerSnapshot: {
                            name: customer.displayName,
                            code: customer.customerCode,
                            phone: order.customerSnapshot.phone,
                        },
                        salesOrderIds: [order._id],
                        invoiceIds: [invoice._id],
                        returnToWarehouseId: warehouse._id,
                        items: enrichedRetItems,
                        status: 'completed',
                        refundMethod: 'exchange',
                        approvedBy: req.user._id,
                        approvedAt: new Date(),
                        receivedBy: req.user._id,
                        receivedDate: new Date(),
                        completedDate: new Date(),
                        createdBy: req.user._id,
                    });
                    await retDoc.save({ session });

                    for (const item of retDoc.items) {
                        if (item.disposition === 'restock') {
                            const prod = retPMap.get(item.productId.toString());
                            const stRes = await increaseStock({
                                productId: item.productId,
                                warehouseId: warehouse._id,
                                quantity: item.quantityReturned,
                                costPerUnit: prod?.costs?.averageCost || prod?.costs?.lastPurchaseCost || item.unitPrice,
                                movementType: 'sale_return',
                                sourceDocument: { type: 'customer_return', id: retDoc._id, number: retDoc.rmaNumber },
                                reason: `POS Return/Exchange (${retDoc.rmaNumber})`,
                                userId: req.user._id,
                                session,
                            });
                            item.stockMovementId = stRes.movement._id;
                            item.restockedAt = new Date();
                            item.restockedToWarehouseId = warehouse._id;
                        } else if (item.disposition === 'scrap') {
                            const dmg = new DamageRecord({
                                productId: item.productId,
                                productCode: item.productCode,
                                productName: item.productName,
                                quantity: item.quantityReturned,
                                unitOfMeasure: item.unitOfMeasure,
                                costPerUnit: item.unitPrice,
                                warehouseId: warehouse._id,
                                source: 'customer_return',
                                damageType: 'physical_damage',
                                severity: 'moderate',
                                description: `POS Damaged Return (${retDoc.rmaNumber})`,
                                reportedBy: req.user._id,
                                status: 'approved',
                                approvedBy: req.user._id,
                                approvedAt: new Date(),
                            });
                            await dmg.save({ session });
                            item.damageRecordId = dmg._id;
                        }
                    }
                    await retDoc.save({ session });

                    returnCreditTotal = retDoc.netRefundAmount || enrichedRetItems.reduce((s, i) => s + i.refundAmount, 0);

                    if (returnCreditTotal > invoice.grandTotal) {
                        const excess = +(returnCreditTotal - invoice.grandTotal).toFixed(2);
                        if (returnRefundMethod === 'credit_note') {
                            const cn = new CreditNote({
                                customerId: order.customerId,
                                customerSnapshot: retDoc.customerSnapshot,
                                customerReturnId: retDoc._id,
                                invoiceId: invoice._id,
                                reason: 'return',
                                amount: excess,
                                status: 'issued',
                                issuedBy: req.user._id,
                                issuedAt: new Date(),
                                createdBy: req.user._id,
                            });
                            await cn.save({ session });
                        } else {
                            const refundPay = new Payment({
                                direction: 'paid',
                                customerId: order.customerId,
                                partyName: order.customerSnapshot.name,
                                amount: excess,
                                method: 'cash',
                                status: 'cleared',
                                notes: `POS Exchange excess refund (${retDoc.rmaNumber})`,
                                receivedBy: req.user._id,
                                createdBy: req.user._id,
                            });
                            await refundPay.save({ session });
                        }
                    }
                }

                const creditApplied = Math.min(invoice.grandTotal, returnCreditTotal);
                const netPayable = +(invoice.grandTotal - creditApplied).toFixed(2);
                const payMethod = order.paymentMethod || 'cash';

                // SPECIAL HANDLING FOR CREDIT PAYMENT (Customer buys on credit/loan)
                if (payMethod === 'credit_payment') {
                    invoice.returnCreditApplied = +creditApplied.toFixed(2);
                    invoice.paymentMethod = 'credit_payment';
                    invoice.paymentStatus = netPayable === 0 ? 'paid' : creditApplied > 0 ? 'partially_paid' : 'unpaid';
                    invoice.balanceDue = netPayable;
                    invoice.amountPaid = +creditApplied.toFixed(2);
                    await invoice.save({ session });

                    await updateCustomerBalance(order.customerId, session);

                    const activeSession = await PosSession.findOne({ userId: req.user._id, status: 'open' }).session(session);
                    if (activeSession && netPayable > 0) {
                        activeSession.creditSales = (activeSession.creditSales || 0) + netPayable;
                        await activeSession.save({ session });
                    }
                } else {
                    let receivingAccountId = order.bankAccountId;
                    if (!receivingAccountId) {
                        const defaultAcc = await BankAccount.findOne({ category: 'received', isActive: true }).session(session);
                        if (defaultAcc) receivingAccountId = defaultAcc._id;
                    }

                    if (netPayable > 0) {
                        if (receivingAccountId) {
                            const accDoc = await BankAccount.findById(receivingAccountId).session(session);
                            if (accDoc) {
                                accDoc.currentBalance = +(accDoc.currentBalance + netPayable).toFixed(2);
                                await accDoc.save({ session });
                            }
                        }

                        const payment = new Payment({
                            direction: 'received',
                            customerId: order.customerId,
                            partyName: order.customerSnapshot.name,
                            amount: netPayable,
                            method: payMethod,
                            bankAccountId: receivingAccountId,
                            transactionReference: order.transactionReference,
                            bankName: order.bankName,
                            chequeNumber: order.chequeNumber,
                            chequeDate: order.chequeDate,
                            allocations: [{
                                documentType: 'invoice',
                                documentId: invoice._id,
                                documentNumber: invoice.invoiceNumber,
                                amount: netPayable,
                            }],
                            status: 'cleared',
                            receivedBy: req.user._id,
                            createdBy: req.user._id,
                        });
                        await payment.save({ session });
                    }

                    // Update Invoice payment status & method details
                    invoice.returnCreditApplied = +creditApplied.toFixed(2);
                    invoice.amountPaid = invoice.grandTotal;
                    invoice.balanceDue = 0;
                    invoice.paymentStatus = 'paid';
                    invoice.fullyPaidAt = new Date();
                    invoice.paymentMethod = payMethod;
                    invoice.transactionReference = order.transactionReference;
                    invoice.bankName = order.bankName;
                    invoice.chequeNumber = order.chequeNumber;
                    invoice.chequeDate = order.chequeDate;
                    invoice.bankAccountId = receivingAccountId;
                    invoice.cashReceived = payMethod === 'cash' ? (order.cashReceived ?? netPayable) : netPayable;
                    invoice.changeReturned = payMethod === 'cash' ? (order.changeReturned || 0) : 0;
                    await invoice.save({ session });

                    // Recalculate customer credit balance to reflect payment
                    await updateCustomerBalance(order.customerId, session);

                    // Update PosSession totals with net cash/card/bank/cheque received
                    const activeSession = await PosSession.findOne({ userId: req.user._id, status: 'open' }).session(session);
                    if (activeSession && netPayable > 0) {
                        if (payMethod === 'cash') {
                            activeSession.cashSales = (activeSession.cashSales || 0) + netPayable;
                        } else if (payMethod === 'card') {
                            activeSession.cardSales = (activeSession.cardSales || 0) + netPayable;
                        } else if (payMethod === 'bank_transfer') {
                            activeSession.bankSales = (activeSession.bankSales || 0) + netPayable;
                        } else if (payMethod === 'cheque') {
                            activeSession.chequeSales = (activeSession.chequeSales || 0) + netPayable;
                        }
                        await activeSession.save({ session });
                    }
                }
            }
        });
    } catch (err) {
        res.status(400);
        throw new Error(err.message);
    }

    const populated = await SalesOrder.findById(order._id)
        .populate('customerId', 'displayName customerCode')
        .populate('salesRepId', 'firstName lastName')
        .populate('items.productId', 'name productCode');

    let smsResult;
    if (order.source === 'pos' && invoice && ['sms', 'both'].includes(receiptDelivery)) {
        const targetPhone = (smsPhone && smsPhone.trim()) || customer.primaryContact?.phone;
        smsResult = await sendInvoiceSms({
            invoice,
            phone: targetPhone,
            contactName: customer.displayName,
            frontendBaseUrl,
            req,
        });
    }

    res.status(201).json({ 
        success: true, 
        data: populated, 
        invoiceId: invoice ? (invoice._id || invoice.id) : undefined,
        smsResult,
    });
});

/**
 * List Sales Orders
 */
export const getSalesOrders = asyncHandler(async (req, res) => {
    const {
        search, customerId, status, salesRepId,
        startDate, endDate,
        page = 1, limit = 20,
        sortBy = 'orderDate', sortOrder = 'desc',
    } = req.query;

    const filter = {};

    if (search) {
        filter.$or = [
            { orderNumber: { $regex: search, $options: 'i' } },
            { 'customerSnapshot.name': { $regex: search, $options: 'i' } },
            { 'customerSnapshot.code': { $regex: search, $options: 'i' } },
        ];
    }
    if (customerId) filter.customerId = customerId;
    if (status) filter.status = status;
    if (salesRepId) filter.salesRepId = salesRepId;

    if (startDate || endDate) {
        filter.orderDate = {};
        if (startDate) filter.orderDate.$gte = new Date(startDate);
        if (endDate) filter.orderDate.$lte = new Date(endDate);
    }

    // Sales reps only see their own orders
    if (req.user.role === 'sales_rep') {
        filter.salesRepId = req.user._id;
    }

    const skip = (Number(page) - 1) * Number(limit);
    const sortObj = { [sortBy]: sortOrder === 'asc' ? 1 : -1 };

    const [orders, total] = await Promise.all([
        SalesOrder.find(filter)
            .populate('customerId', 'displayName customerCode customerGroupId')
            .populate('salesRepId', 'firstName lastName')
            .sort(sortObj)
            .skip(skip)
            .limit(Number(limit)),
        SalesOrder.countDocuments(filter),
    ]);

    res.json({
        success: true,
        count: orders.length,
        total,
        page: Number(page),
        totalPages: Math.ceil(total / Number(limit)),
        data: orders,
    });
});

/**
 * Get Single Sales Order
 */
export const getSalesOrderById = asyncHandler(async (req, res) => {
    const order = await SalesOrder.findById(req.params.id)
        .populate('customerId', 'displayName customerCode taxRegistrationNumber primaryContact')
        .populate('salesRepId', 'firstName lastName email phone')
        .populate('items.productId', 'name productCode sku basePrice')
        .populate('createdBy', 'firstName lastName')
        .populate('approvedBy', 'firstName lastName')
        .populate('cancelledBy', 'firstName lastName')
        .populate('creditCheck.overrideBy', 'firstName lastName');

    if (!order) {
        res.status(404); throw new Error('Sales order not found');
    }

    // Sales reps only see their own orders
    if (req.user.role === 'sales_rep' && order.salesRepId?._id.toString() !== req.user._id.toString()) {
        res.status(403); throw new Error('Not authorized to view this order');
    }

    res.json({ success: true, data: order });
});

/**
 * Update Sales Order (only if draft or pending)
 */
export const updateSalesOrder = asyncHandler(async (req, res) => {
    const order = await SalesOrder.findById(req.params.id);
    if (!order) { res.status(404); throw new Error('Sales order not found'); }

    if (!['draft', 'pending_approval'].includes(order.status)) {
        res.status(400);
        throw new Error(`Cannot edit order with status '${order.status}'`);
    }

    // If items changed, re-enrich from products
    if (req.body.items) {
        const productIds = req.body.items.map((i) => i.productId);
        const products = await Product.find({ _id: { $in: productIds } });
        const productMap = new Map(products.map((p) => [p._id.toString(), p]));

        req.body.items = req.body.items.map((item) => {
            const product = productMap.get(item.productId);
            return {
                ...item,
                productCode: product?.productCode,
                productName: product?.name,
                unitOfMeasure: product?.unitOfMeasure,
                listPrice: product?.basePrice,
                unitPrice: item.unitPrice ?? product?.basePrice,
                taxRate: item.taxRate ?? (product?.tax?.taxRate || 0),
                taxable: item.taxable ?? (product?.tax?.taxable ?? true),
            };
        });
    }

    Object.assign(order, req.body);
    order.updatedBy = req.user._id;
    await order.save();

    const populated = await SalesOrder.findById(order._id)
        .populate('customerId', 'displayName customerCode')
        .populate('salesRepId', 'firstName lastName')
        .populate('items.productId', 'name productCode');

    res.json({ success: true, data: populated });
});

/**
 * Change order status — with direct stock deduction on approval
 */
export const changeSalesOrderStatus = asyncHandler(async (req, res) => {
    const { status, reason } = req.body;
    const order = await SalesOrder.findById(req.params.id);
    if (!order) { res.status(404); throw new Error('Sales order not found'); }

    const allowedTransitions = {
        draft: ['approved', 'cancelled'],
        pending_approval: ['approved', 'cancelled'],
        approved: ['dispatched', 'cancelled', 'on_hold'],
        on_hold: ['approved', 'cancelled'],
        dispatched: ['delivered', 'cancelled'],
        delivered: ['completed'],
    };

    if (!allowedTransitions[order.status]?.includes(status)) {
        res.status(400);
        throw new Error(`Cannot change status from '${order.status}' to '${status}'`);
    }

    // Role checks
    if (status === 'approved' && !['admin', 'manager', 'sales_manager', 'accountant'].includes(req.user.role)) {
        res.status(403); throw new Error('Not authorized to approve orders');
    }

    // Use the order's source warehouse, fall back to default
    let warehouseId = order.sourceWarehouseId;
    if (!warehouseId) {
        const defaultWarehouse = await Warehouse.findOne({ isDefault: true, isActive: true });
        if (!defaultWarehouse && status === 'approved') {
            res.status(400);
            throw new Error('Order has no warehouse set and no default warehouse exists. Please set a warehouse before approving.');
        }
        warehouseId = defaultWarehouse?._id;
    }

    try {
        await runTransaction(async (session) => {
            // ─── APPROVE: deduct stock immediately from warehouse ───────────────
            if (status === 'approved' && order.status !== 'approved') {
                for (const item of order.items) {
                    // Check that stock exists and is sufficient
                    const stockItem = await StockItem.findOne({
                        productId: item.productId,
                        warehouseId,
                        batchNumber: null,
                    }).session(session);

                    if (!stockItem) {
                        throw new Error(
                            `No stock record found for "${item.productName}" in the selected warehouse. Please enter opening stock first.`
                        );
                    }

                    if (stockItem.quantities.onHand < item.orderedQuantity) {
                        throw new Error(
                            `Insufficient stock for "${item.productName}". On hand: ${stockItem.quantities.onHand}, ordered: ${item.orderedQuantity}`
                        );
                    }

                    // Directly deduct onHand — stock leaves warehouse on approval
                    await decreaseStock({
                        productId: item.productId,
                        warehouseId,
                        quantity: item.orderedQuantity,
                        movementType: 'sale_dispatch',
                        sourceDocument: {
                            type: 'sales_order',
                            id: order._id,
                            number: order.orderNumber,
                        },
                        reason: 'Sales order approved',
                        userId: req.user._id,
                        session,
                    });

                    item.dispatchedQuantity = item.orderedQuantity;
                    item.lineStatus = 'dispatched';
                }

                order.approvedBy = req.user._id;
                order.approvedAt = new Date();
                order.isOnHold = false;
                order.holdReason = null;
            }

            // ─── DISPATCHED: just mark items (stock already deducted on approve) ─
            if (status === 'dispatched' && order.status !== 'dispatched') {
                for (const item of order.items) {
                    if (item.lineStatus !== 'dispatched') {
                        item.dispatchedQuantity = item.orderedQuantity;
                        item.lineStatus = 'dispatched';
                    }
                }
            }

            // ─── DELIVERED ────────────────────────────────────────────────────────
            if (status === 'delivered' && order.status !== 'delivered') {
                for (const item of order.items) {
                    item.deliveredQuantity = item.dispatchedQuantity || item.orderedQuantity;
                    item.lineStatus = 'delivered';
                }
            }

            // ─── CANCELLED: restore stock only if order was already approved ─────
            if (status === 'cancelled' && ['approved', 'dispatched', 'on_hold'].includes(order.status)) {
                for (const item of order.items) {
                    try {
                        await increaseStock({
                            productId: item.productId,
                            warehouseId,
                            quantity: item.orderedQuantity,
                            costPerUnit: 0,
                            movementType: 'sale_return',
                            sourceDocument: {
                                type: 'sales_order',
                                id: order._id,
                                number: order.orderNumber,
                            },
                            reason: reason || 'Order cancelled — stock restored',
                            userId: req.user._id,
                            session,
                        });
                    } catch (stockErr) {
                        // Non-fatal: log but don't block cancellation
                        console.warn(`Stock restore failed for ${item.productName}:`, stockErr.message);
                    }
                }
            }

            order.status = status;
            order.updatedBy = req.user._id;

            if (status === 'cancelled') {
                order.cancelledBy = req.user._id;
                order.cancelledAt = new Date();
                order.cancellationReason = reason;
            }

            if (status === 'on_hold') {
                order.isOnHold = true;
                order.holdReason = reason;
            }

            await order.save({ session });
        });

        res.json({ success: true, message: `Order status changed to ${status}`, data: order });
    } catch (err) {
        res.status(400);
        throw new Error(err.message || 'Failed to change order status');
    }
});

/**
 * Delete (soft) Sales Order — only drafts
 */
export const deleteSalesOrder = asyncHandler(async (req, res) => {
    const order = await SalesOrder.findById(req.params.id);
    if (!order) { res.status(404); throw new Error('Sales order not found'); }

    if (order.status !== 'draft') {
        res.status(400); throw new Error('Only draft orders can be deleted. Cancel non-draft orders instead.');
    }

    order.deletedAt = new Date();
    await order.save();

    res.json({ success: true, message: 'Draft order deleted' });
});

/**
 * POST /api/sales-orders/pos-return
 * Standalone POS Return (no new purchase items) — restocks or logs damage & refunds/credits customer
 */
export const processPosReturn = asyncHandler(async (req, res) => {
    const {
        customerId,
        warehouseId,
        returnItems = [],
        refundMethod = 'cash',
        notes,
    } = req.body;

    if (!customerId) { res.status(400); throw new Error('Customer is required'); }
    if (!warehouseId) { res.status(400); throw new Error('Warehouse is required'); }
    if (!Array.isArray(returnItems) || returnItems.length === 0) {
        res.status(400);
        throw new Error('At least one return item is required');
    }

    const customer = await Customer.findById(customerId);
    if (!customer) { res.status(404); throw new Error('Customer not found'); }

    const warehouse = await Warehouse.findById(warehouseId);
    if (!warehouse) { res.status(404); throw new Error('Warehouse not found'); }

    let createdReturn;
    let createdCreditNote;

    try {
        await runTransaction(async (session) => {
            const CustomerReturn = (await import('../models/CustomerReturn.js')).default;
            const DamageRecord = (await import('../models/DamageRecord.js')).default;
            const CreditNote = (await import('../models/CreditNote.js')).default;
            const Payment = (await import('../models/Payment.js')).default;

            const prodIds = returnItems.map((i) => i.productId);
            const products = await Product.find({ _id: { $in: prodIds } }).session(session);
            const pMap = new Map(products.map((p) => [p._id.toString(), p]));

            const enrichedItems = returnItems.map((ri) => {
                const p = pMap.get(ri.productId.toString());
                if (!p) throw new Error(`Product ${ri.productId} not found`);
                const qty = +ri.quantityReturned || 0;
                const price = +ri.unitPrice ?? p.basePrice ?? 0;
                const cond = ri.condition === 'damaged' ? 'damaged' : 'resellable';
                return {
                    productId: p._id,
                    productCode: p.productCode,
                    productName: p.name,
                    unitOfMeasure: p.unitOfMeasure,
                    quantityReturned: qty,
                    unitPrice: price,
                    reason: ri.reason || 'other',
                    condition: cond,
                    disposition: cond === 'damaged' ? 'scrap' : 'restock',
                    refundable: true,
                    refundAmount: +(qty * price).toFixed(2),
                };
            });

            createdReturn = new CustomerReturn({
                customerId: customer._id,
                customerSnapshot: {
                    name: customer.displayName,
                    code: customer.customerCode,
                    phone: customer.primaryContact?.phone,
                },
                returnToWarehouseId: warehouse._id,
                items: enrichedItems,
                status: 'completed',
                refundMethod: refundMethod === 'credit_note' ? 'credit_note' : 'cash',
                notes,
                approvedBy: req.user._id,
                approvedAt: new Date(),
                receivedBy: req.user._id,
                receivedDate: new Date(),
                completedDate: new Date(),
                createdBy: req.user._id,
            });
            await createdReturn.save({ session });

            for (const item of createdReturn.items) {
                if (item.disposition === 'restock') {
                    const prod = pMap.get(item.productId.toString());
                    const stRes = await increaseStock({
                        productId: item.productId,
                        warehouseId: warehouse._id,
                        quantity: item.quantityReturned,
                        costPerUnit: prod?.costs?.averageCost || prod?.costs?.lastPurchaseCost || item.unitPrice,
                        movementType: 'sale_return',
                        sourceDocument: { type: 'customer_return', id: createdReturn._id, number: createdReturn.rmaNumber },
                        reason: `POS Return (${createdReturn.rmaNumber})`,
                        userId: req.user._id,
                        session,
                    });
                    item.stockMovementId = stRes.movement._id;
                    item.restockedAt = new Date();
                    item.restockedToWarehouseId = warehouse._id;
                } else if (item.disposition === 'scrap') {
                    const dmg = new DamageRecord({
                        productId: item.productId,
                        productCode: item.productCode,
                        productName: item.productName,
                        quantity: item.quantityReturned,
                        unitOfMeasure: item.unitOfMeasure,
                        costPerUnit: item.unitPrice,
                        warehouseId: warehouse._id,
                        source: 'customer_return',
                        damageType: 'physical_damage',
                        severity: 'moderate',
                        description: `POS Damaged Return (${createdReturn.rmaNumber})`,
                        reportedBy: req.user._id,
                        status: 'approved',
                        approvedBy: req.user._id,
                        approvedAt: new Date(),
                    });
                    await dmg.save({ session });
                    item.damageRecordId = dmg._id;
                }
            }

            const totalRefund = createdReturn.netRefundAmount || enrichedItems.reduce((s, i) => s + i.refundAmount, 0);

            if (totalRefund > 0) {
                if (refundMethod === 'credit_note') {
                    createdCreditNote = new CreditNote({
                        customerId: customer._id,
                        customerSnapshot: createdReturn.customerSnapshot,
                        customerReturnId: createdReturn._id,
                        reason: 'return',
                        amount: totalRefund,
                        status: 'issued',
                        issuedBy: req.user._id,
                        issuedAt: new Date(),
                        createdBy: req.user._id,
                    });
                    await createdCreditNote.save({ session });
                    createdReturn.creditNoteId = createdCreditNote._id;
                } else {
                    const refundPayment = new Payment({
                        direction: 'paid',
                        customerId: customer._id,
                        partyName: customer.displayName,
                        amount: totalRefund,
                        method: 'cash',
                        status: 'cleared',
                        notes: `POS Cash Refund (${createdReturn.rmaNumber})`,
                        receivedBy: req.user._id,
                        createdBy: req.user._id,
                    });
                    await refundPayment.save({ session });
                    createdReturn.refundPaymentId = refundPayment._id;
                }
            }

            await createdReturn.save({ session });
        });

        res.status(201).json({
            success: true,
            message: `POS Return ${createdReturn.rmaNumber} processed successfully`,
            data: createdReturn,
            creditNote: createdCreditNote,
        });
    } catch (err) {
        res.status(400);
        throw new Error(err.message || 'Failed to process POS return');
    }
});