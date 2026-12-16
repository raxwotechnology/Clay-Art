import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
    Search, Plus, Minus, Trash2, ShoppingCart, Save, X,
    Package, AlertCircle, UserPlus, PackagePlus, CreditCard,
    CheckCircle, ArrowLeft, LayoutGrid, Landmark, Banknote, FileText,
    Printer, MessageSquare, Phone, RotateCcw, Wallet
} from 'lucide-react';
import toast from 'react-hot-toast';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Select from '../components/ui/Select';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import { customersApi } from '../features/customers/customersApi';
import { productsApi } from '../features/products/productsApi';
import { stockApi } from '../features/stock/stockApi';
import { useWarehouses } from '../features/warehouses/useWarehouses';
import { useCategories } from '../features/products/useProducts';
import { useCreateSalesOrder } from '../features/salesOrders/useSalesOrders';
import { salesOrdersApi } from '../features/salesOrders/salesOrdersApi';
import { useCreateCustomer } from '../features/customers/useCustomers';
import QuickCreateCustomerModal from '../features/customers/QuickCreateCustomerModal';
import { posSessionsApi } from '../features/posSessions/posSessionsApi';
import PosSessionModal from '../features/posSessions/PosSessionModal';
import CloseRegisterModal from '../features/posSessions/CloseRegisterModal';
import ThermalReceipt from '../components/print/ThermalReceipt';
import api from '../api/axios';
import { useCompanySettings } from '../features/settings/useSettings';
import { settingsApi } from '../features/settings/settingsApi';
import { invoicesApi } from '../features/invoices/invoicesApi';
import { paymentsApi } from '../features/payments/paymentsApi';

import { useAuthStore } from '../store/authStore';
import { useMobile } from '../hooks/useMobile';

export default function PosPage() {
    const { user } = useAuthStore();
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const createOrder = useCreateSalesOrder();
    const isMobile = useMobile();
    const [showCartOnMobile, setShowCartOnMobile] = useState(false);

    // Pre-fetch settings for receipt
    useCompanySettings();

    // Cart & Return state
    const [posMode, setPosMode] = useState('sale'); // 'sale' | 'return'
    const [customerId, setCustomerId] = useState('');
    const [sourceWarehouseId, setSourceWarehouseId] = useState('');
    const [cart, setCart] = useState([]); // [{ productId, name, code, price, qty, discountPercent, available, taxRate, taxable }]
    const [returnItems, setReturnItems] = useState([]); // [{ productId, name, code, unitPrice, qty, condition, unitOfMeasure }]
    const [returnRefundMethod, setReturnRefundMethod] = useState('cash'); // 'cash' | 'credit_note'
    const [isProcessingReturn, setIsProcessingReturn] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [activeCategory, setActiveCategory] = useState('all');
    const [customerSearch, setCustomerSearch] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [phoneSearch, setPhoneSearch] = useState('');
    const [orderDiscountPercent, setOrderDiscountPercent] = useState(0);
    const [orderDiscountAmount, setOrderDiscountAmount] = useState(0);
    const [otherChargeLabel, setOtherChargeLabel] = useState('Other / Transport');
    const [otherChargeAmount, setOtherChargeAmount] = useState('');
    const createCustomer = useCreateCustomer();

    // Modals
    const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
    const [isSessionModalOpen, setIsSessionModalOpen] = useState(false);
    const [isCloseRegisterModalOpen, setIsCloseRegisterModalOpen] = useState(false);
    const [isCalculatorModalOpen, setIsCalculatorModalOpen] = useState(false);
    const [calculatorCashReceived, setCalculatorCashReceived] = useState('');
    const [calculatorChangeReturned, setCalculatorChangeReturned] = useState(0);
    const [posPaymentMethod, setPosPaymentMethod] = useState('cash'); // 'cash' | 'card' | 'bank_transfer' | 'cheque' | 'credit_payment'
    const [posBankAccountId, setPosBankAccountId] = useState('');
    const [posTransactionRef, setPosTransactionRef] = useState('');
    const [posBankName, setPosBankName] = useState('');
    const [posChequeNumber, setPosChequeNumber] = useState('');
    const [posChequeDate, setPosChequeDate] = useState(new Date().toISOString().split('T')[0]);
    const [receiptDelivery, setReceiptDelivery] = useState('print'); // 'print' | 'sms' | 'both'
    const [checkoutSmsPhone, setCheckoutSmsPhone] = useState('');

    // Outstanding Debt Modals
    const [isOutstandingDebtsModalOpen, setIsOutstandingDebtsModalOpen] = useState(false);
    const [isDebtPaymentModalOpen, setIsDebtPaymentModalOpen] = useState(false);
    const [debtPaymentAmount, setDebtPaymentAmount] = useState('');
    const [debtPaymentMethod, setDebtPaymentMethod] = useState('cash');
    const [debtBankAccountId, setDebtBankAccountId] = useState('');
    const [debtTransactionRef, setDebtTransactionRef] = useState('');
    const [debtBankName, setDebtBankName] = useState('');
    const [debtChequeNumber, setDebtChequeNumber] = useState('');
    const [debtChequeDate, setDebtChequeDate] = useState(new Date().toISOString().split('T')[0]);

    // Checkout Debt Settlement Options
    const [settleDebtOption, setSettleDebtOption] = useState('none'); // 'none' | 'full' | 'partial'
    const [checkoutDebtAmount, setCheckoutDebtAmount] = useState('');
    const [debtPaymentFromCheckout, setDebtPaymentFromCheckout] = useState(false);

    const isValidSmsPhone = (raw) => {
        if (!raw) return false;
        const cleaned = String(raw).trim().replace(/[\s\-().]/g, '');
        return /^(\+94\d{9}|0094\d{9}|94\d{9}|0\d{9}|7\d{8}|\+\d{10,15})$/.test(cleaned);
    };

    // Direct Printing
    const [recentInvoice, setRecentInvoice] = useState(null);
    const [paymentForPrint, setPaymentForPrint] = useState([]);

    // Data
    const { data: activeSessionData, isLoading: isLoadingSession } = useQuery({
        queryKey: ['pos-sessions', 'active'],
        queryFn: posSessionsApi.getActive,
        retry: false
    });
    const activeSession = activeSessionData?.data;
    const { data: bankAccountsData } = useQuery({
        queryKey: ['bank-accounts'],
        queryFn: async () => (await api.get('/bank-accounts')).data
    });
    const bankAccounts = bankAccountsData?.data || [];

    // Fetch customer outstanding debts when customer is selected
    const { data: outstandingDebtsData, refetch: refetchOutstandingDebts, isLoading: isLoadingDebts, error: debtsError } = useQuery({
        queryKey: ['customer-outstanding-debts', customerId],
        queryFn: () => invoicesApi.getCustomerOutstandingDebts(customerId),
        enabled: !!customerId,
        retry: false,
    });
    const outstandingDebts = outstandingDebtsData?.data;

    const { data: warehousesData } = useWarehouses({ isActive: true });
    const { data: customersData } = useQuery({
        queryKey: ['customers', 'active'],
        queryFn: () => customersApi.list({ status: 'active', limit: 500 }),
    });
    const { data: productsData } = useQuery({
        queryKey: ['products', 'active', 'pos'],
        queryFn: () => productsApi.list({ status: 'active', limit: 2000 }),
        staleTime: 0,
        refetchOnMount: 'always',
    });
    const { data: categoriesData } = useCategories({ isActive: 'true' });
    const { data: stockData } = useQuery({
        queryKey: ['stock', 'pos', sourceWarehouseId],
        queryFn: () => stockApi.list({ warehouseId: sourceWarehouseId, limit: 2000 }),
        enabled: !!sourceWarehouseId,
        staleTime: 0,
        refetchOnMount: 'always',
    });

    const warehouses = warehousesData?.data || [];
    const customers = customersData?.data || [];
    const products = productsData?.data || [];
    const categories = categoriesData?.data || [];
    const stockItems = stockData?.data || [];

    // Set default warehouse
    useEffect(() => {
        if (!sourceWarehouseId && warehouses.length > 0) {
            const assignedVan = warehouses.find((w) => w.assignedRep === user?._id || w.assignedRep?._id === user?._id);
            const def = assignedVan || warehouses.find((w) => w.isDefault) || warehouses[0];
            if (def) setSourceWarehouseId(def._id);
        }
    }, [warehouses, sourceWarehouseId, user]);

    // Removed auto-select walk-in logic per user request

    // Build stock map
    const stockMap = useMemo(() => {
        const map = new Map();
        stockItems.forEach((s) => {
            const pid = s.productId?._id || s.productId;
            const existing = map.get(pid) || { onHand: 0, reserved: 0 };
            existing.onHand += s.quantities?.onHand || 0;
            existing.reserved += s.quantities?.reserved || 0;
            map.set(pid, existing);
        });
        return map;
    }, [stockItems]);

    // Filter products
    const filteredProducts = useMemo(() => {
        let result = products;
        if (activeCategory !== 'all') {
            result = result.filter((p) => (p.categoryId?._id || p.categoryId) === activeCategory);
        }
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            result = result.filter((p) =>
                p.name?.toLowerCase().includes(q)
                || p.productCode?.toLowerCase().includes(q)
                || p.barcode?.toLowerCase().includes(q)
            );
        }
        return result;
    }, [products, activeCategory, searchQuery]);

    const customerSuggestions = useMemo(() => {
        if ((!customerSearch && !phoneSearch) || customerId) return [];
        const q = customerSearch.toLowerCase();
        const ph = phoneSearch.toLowerCase();
        return customers.filter(c => {
            if (customerSearch) return (
                c.displayName?.toLowerCase().includes(q) ||
                c.primaryContact?.phone?.includes(q) ||
                c.customerCode?.toLowerCase().includes(q)
            );
            if (phoneSearch) return c.primaryContact?.phone?.includes(ph);
            return false;
        }).slice(0, 5);
    }, [customerSearch, phoneSearch, customers, customerId]);

    const phoneSuggestions = useMemo(() => {
        if (!phoneSearch || customerId) return [];
        const ph = phoneSearch.toLowerCase();
        return customers.filter(c => c.primaryContact?.phone?.includes(ph)).slice(0, 5);
    }, [phoneSearch, customers, customerId]);

    // Helper: get tier price for product at given quantity
    const getTierPrice = (product, qty) => {
        if (!product.tierPricing || product.tierPricing.length === 0) return product.basePrice;
        const tiers = [...product.tierPricing].sort((a, b) => (b.minQuantity || 0) - (a.minQuantity || 0));
        for (const tier of tiers) {
            if (qty >= (tier.minQuantity || 0)) {
                const maxOk = !tier.maxQuantity || qty <= tier.maxQuantity;
                if (maxOk && tier.price > 0) return tier.price;
            }
        }
        return product.basePrice;
    };

    const selectedCustomer = customers.find((c) => c._id === customerId);
    const customerOptions = customers.map((c) => ({
        value: c._id,
        label: `${c.displayName} (${c.customerCode})`,
    }));

    // Cart actions
    const addToCart = (product) => {
        const stock = stockMap.get(product._id);
        const available = stock ? Math.max(0, stock.onHand - stock.reserved) : 0;

        if (available <= 0) {
            toast.error(`${product.name} is out of stock at this warehouse`);
            return;
        }

        setCart((prev) => {
            const existing = prev.find((i) => i.productId === product._id);
            if (existing) {
                if (existing.qty >= available) {
                    toast.error(`Only ${available} available`);
                    return prev;
                }
                const newQty = existing.qty + 1;
                const tierPrice = getTierPrice(product, newQty);
                let price = tierPrice;
                if (selectedCustomer?.defaultDiscountPercent) {
                    price = price * (1 - selectedCustomer.defaultDiscountPercent / 100);
                }
                return prev.map((i) => i.productId === product._id
                    ? { ...i, qty: newQty, price: +price.toFixed(2), tierPricing: product.tierPricing } : i);
            }

            const tierPrice = getTierPrice(product, 1);
            let price = tierPrice;
            if (selectedCustomer?.defaultDiscountPercent) {
                price = price * (1 - selectedCustomer.defaultDiscountPercent / 100);
            }

            return [...prev, {
                productId: product._id,
                name: product.name,
                code: product.productCode,
                price: +price.toFixed(2),
                qty: 1,
                discountPercent: 0,
                available,
                unitOfMeasure: product.unitOfMeasure,
                tierPricing: product.tierPricing || [],
                basePrice: product.basePrice,
            }];
        });
    };

    const addToReturnCart = (product) => {
        setReturnItems((prev) => {
            const existing = prev.find((i) => i.productId === product._id);
            if (existing) {
                return prev.map((i) =>
                    i.productId === product._id ? { ...i, qty: i.qty + 1 } : i
                );
            }
            return [
                ...prev,
                {
                    productId: product._id,
                    name: product.name,
                    code: product.productCode,
                    unitPrice: +(product.basePrice || 0).toFixed(2),
                    qty: 1,
                    condition: 'resellable',
                    unitOfMeasure: product.unitOfMeasure,
                },
            ];
        });
    };

    const updateItemDiscount = (productId, discountPct) => {
        const pct = Math.min(100, Math.max(0, parseFloat(discountPct) || 0));
        setCart((prev) =>
            prev.map((i) => (i.productId === productId ? { ...i, discountPercent: pct } : i))
        );
    };

    const updateReturnQty = (productId, delta) => {
        setReturnItems((prev) =>
            prev
                .map((i) => (i.productId === productId ? { ...i, qty: Math.max(0, i.qty + delta) } : i))
                .filter((i) => i.qty > 0)
        );
    };

    const updateReturnField = (productId, field, value) => {
        setReturnItems((prev) =>
            prev.map((i) => (i.productId === productId ? { ...i, [field]: value } : i))
        );
    };

    const removeFromReturnCart = (productId) => {
        setReturnItems((prev) => prev.filter((i) => i.productId !== productId));
    };

    const updateQty = (productId, delta) => {
        setCart((prev) => prev.map((i) => {
            if (i.productId !== productId) return i;
            const newQty = i.qty + delta;
            if (newQty <= 0) return null;
            if (newQty > i.available) {
                toast.error(`Only ${i.available} available`);
                return i;
            }
            // Recalculate tier price on qty change
            const newPrice = getTierPrice({ basePrice: i.basePrice || i.price, tierPricing: i.tierPricing || [] }, newQty);
            let finalPrice = newPrice;
            if (selectedCustomer?.defaultDiscountPercent) {
                finalPrice = finalPrice * (1 - selectedCustomer.defaultDiscountPercent / 100);
            }
            return { ...i, qty: newQty, price: +finalPrice.toFixed(2) };
        }).filter(Boolean));
    };

    const setQty = (productId, qty) => {
        setCart((prev) => prev.map((i) => {
            if (i.productId !== productId) return i;
            const newQty = Math.max(0, +qty || 0);
            if (newQty > i.available) {
                toast.error(`Only ${i.available} available`);
                return i;
            }
            // Recalculate tier price on qty change
            const newPrice = getTierPrice({ basePrice: i.basePrice || i.price, tierPricing: i.tierPricing || [] }, newQty);
            let finalPrice = newPrice;
            if (selectedCustomer?.defaultDiscountPercent) {
                finalPrice = finalPrice * (1 - selectedCustomer.defaultDiscountPercent / 100);
            }
            return { ...i, qty: newQty, price: +finalPrice.toFixed(2) };
        }).filter((i) => i.qty > 0));
    };

    const removeFromCart = (productId) => {
        setCart((prev) => prev.filter((i) => i.productId !== productId));
    };

    const clearCart = () => {
        if (cart.length === 0 && returnItems.length === 0) return;
        if (window.confirm('Clear all items?')) {
            setCart([]);
            setReturnItems([]);
        }
    };

    // Totals (with per-item discounts, order discounts, extra charges, and return credit)
    const totals = useMemo(() => {
        let subtotal = 0;
        let itemDiscountTotal = 0;
        cart.forEach((item) => {
            const lineGross = item.qty * item.price;
            const lineDisc = lineGross * ((+item.discountPercent || 0) / 100);
            subtotal += lineGross - lineDisc;
            itemDiscountTotal += lineDisc;
        });
        const orderDiscPercentAmount = subtotal * (+orderDiscountPercent || 0) / 100;
        const orderDiscFixed = +orderDiscountAmount || 0;
        const totalDiscount = orderDiscPercentAmount + orderDiscFixed;
        const otherCharges = Math.max(0, +otherChargeAmount || 0);
        const grandTotal = Math.max(0, subtotal - totalDiscount + otherCharges);

        const returnTotal = returnItems.reduce(
            (s, r) => s + (+r.qty || 0) * (+r.unitPrice || 0),
            0
        );
        const creditApplied = Math.min(grandTotal, returnTotal);
        const netPayable = Math.max(0, grandTotal - creditApplied);
        const netRefund = Math.max(0, returnTotal - grandTotal);

        return {
            subtotal: +subtotal.toFixed(2),
            itemDiscountTotal: +itemDiscountTotal.toFixed(2),
            orderDiscount: +totalDiscount.toFixed(2),
            otherCharges: +otherCharges.toFixed(2),
            grandTotal: +grandTotal.toFixed(2),
            returnTotal: +returnTotal.toFixed(2),
            creditApplied: +creditApplied.toFixed(2),
            netPayable: +netPayable.toFixed(2),
            netRefund: +netRefund.toFixed(2),
            itemCount: cart.reduce((s, i) => s + i.qty, 0),
            returnCount: returnItems.reduce((s, i) => s + i.qty, 0),
        };
    }, [cart, returnItems, orderDiscountPercent, orderDiscountAmount, otherChargeAmount]);

    const fmt = (n) => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 2 }).format(n || 0);

    // Update cash received when debt settlement option changes
    useEffect(() => {
        if (posPaymentMethod === 'cash') {
            const debtAmount = settleDebtOption === 'full'
                ? (outstandingDebts?.summary?.totalOutstanding || 0)
                : (settleDebtOption === 'partial' ? (parseFloat(checkoutDebtAmount) || 0) : 0);
            const totalPayable = totals.netPayable + debtAmount;
            setCalculatorCashReceived(totalPayable.toString());
            setCalculatorChangeReturned(0);
        }
    }, [settleDebtOption, checkoutDebtAmount, outstandingDebts?.summary?.totalOutstanding, totals.netPayable, posPaymentMethod]);

    const resolveOrCreateCustomer = async (enteredPhone) => {
        let finalCustomerId = customerId;
        if (!finalCustomerId && (customerSearch.trim() || enteredPhone)) {
            const matchedByPhone =
                !customerSearch.trim() && enteredPhone
                    ? customers.find(
                          (c) =>
                              c.primaryContact?.phone &&
                              c.primaryContact.phone.replace(/[\s\-()]/g, '') ===
                                  enteredPhone.replace(/[\s\-()]/g, '')
                      )
                    : null;

            if (matchedByPhone) {
                finalCustomerId = matchedByPhone._id;
            } else {
                const autoName = customerSearch.trim() || `Customer (${enteredPhone})`;
                const newCust = await createCustomer.mutateAsync({
                    displayName: autoName,
                    primaryContact: {
                        name: autoName,
                        phone: enteredPhone || undefined,
                    },
                    customerType: 'individual',
                    status: 'active',
                });
                finalCustomerId = newCust.data._id;
            }
        }
        return finalCustomerId;
    };

    const handleProcessStandaloneReturn = async () => {
        if (returnItems.length === 0) return;
        const enteredPhone = (customerPhone || '').trim();
        let finalCustomerId;
        try {
            finalCustomerId = await resolveOrCreateCustomer(enteredPhone);
        } catch (err) {
            toast.error(err.response?.data?.message || err.message || 'Failed to create customer');
            return;
        }
        if (!finalCustomerId) { toast.error('Select or enter a customer'); return; }
        if (!sourceWarehouseId) { toast.error('Select a warehouse'); return; }

        setIsProcessingReturn(true);
        try {
            const res = await salesOrdersApi.posReturn({
                customerId: finalCustomerId,
                warehouseId: sourceWarehouseId,
                refundMethod: returnRefundMethod,
                returnItems: returnItems.map((r) => ({
                    productId: r.productId,
                    quantityReturned: r.qty,
                    unitPrice: r.unitPrice,
                    condition: r.condition,
                })),
            });
            toast.success(res.message || 'Return processed & stock updated');
            queryClient.invalidateQueries({ queryKey: ['stock'] });
            queryClient.invalidateQueries({ queryKey: ['customerReturns'] });
            queryClient.invalidateQueries({ queryKey: ['creditNotes'] });
            setIsCalculatorModalOpen(false);
            setReturnItems([]);
            setCustomerId('');
            setCustomerSearch('');
            setCustomerPhone('');
            setPhoneSearch('');
        } catch (err) {
            toast.error(err.response?.data?.message || err.message || 'Return failed');
        } finally {
            setIsProcessingReturn(false);
        }
    };

    const handleCheckout = async (saveAsDraft = false, paymentInfo = null) => {
        const enteredPhone = (paymentInfo?.smsPhone || customerPhone || '').trim();

        // Pure Return Flow
        if (!saveAsDraft && cart.length === 0 && returnItems.length > 0 && paymentInfo === null) {
            if (!sourceWarehouseId) { toast.error('Select a warehouse'); return; }
            if (!activeSession) { toast.error('You must open the cash register first'); setIsSessionModalOpen(true); return; }
            setIsCalculatorModalOpen(true);
            return;
        }

        // When opening Checkout Modal, validate prerequisites before auto-creating a customer
        if (!saveAsDraft && paymentInfo === null) {
            if (!sourceWarehouseId) { toast.error('Select a warehouse'); return; }
            if (cart.length === 0) { toast.error('Cart is empty'); return; }
            if (!activeSession) { toast.error('You must open the cash register first'); setIsSessionModalOpen(true); return; }

            setSettleDebtOption('none');
            setCheckoutDebtAmount('');
            setCalculatorCashReceived(totals.netPayable.toString());
            setCalculatorChangeReturned(0);
            const defaultPhone = (customerPhone || selectedCustomer?.primaryContact?.phone || '').trim();
            setCheckoutSmsPhone(defaultPhone);
            setIsCalculatorModalOpen(true);
            return;
        }

        let finalCustomerId;
        try {
            finalCustomerId = await resolveOrCreateCustomer(enteredPhone);
        } catch (err) {
            console.error('Auto-create customer error:', err);
            toast.error(err.response?.data?.message || err.message || 'Failed to auto-create customer');
            return;
        }

        if (!finalCustomerId) { toast.error('Select or type a customer'); return; }
        if (!sourceWarehouseId) { toast.error('Select a warehouse'); return; }
        if (cart.length === 0) { toast.error('Cart is empty'); return; }
        if (!activeSession) { toast.error('You must open the cash register first'); setIsSessionModalOpen(true); return; }

        // Process debt settlement first if selected
        let debtPaymentResult = null;
        if (settleDebtOption !== 'none' && !saveAsDraft) {
            const debtAmount = settleDebtOption === 'full'
                ? outstandingDebts?.summary?.totalOutstanding
                : parseFloat(checkoutDebtAmount);

            if (debtAmount && debtAmount > 0) {
                try {
                    debtPaymentResult = await paymentsApi.recordCustomerDebtPayment({
                        customerId: finalCustomerId,
                        amount: debtAmount,
                        method: paymentInfo?.method || 'cash',
                        bankAccountId: paymentInfo?.bankAccountId,
                        transactionReference: paymentInfo?.transactionReference,
                        bankName: paymentInfo?.bankName,
                        chequeNumber: paymentInfo?.chequeNumber,
                        chequeDate: paymentInfo?.chequeDate,
                    });
                    toast.success(`Debt payment of ${fmt(debtAmount)} recorded successfully`);
                    // Refresh outstanding debts after payment
                    refetchOutstandingDebts();
                } catch (error) {
                    toast.error(error.response?.data?.message || 'Failed to record debt payment');
                    return;
                }
            }
        }

        const isCash = !paymentInfo || paymentInfo.method === 'cash';
        const debtAmount = settleDebtOption === 'full'
            ? (outstandingDebts?.summary?.totalOutstanding || 0)
            : (settleDebtOption === 'partial' ? (parseFloat(checkoutDebtAmount) || 0) : 0);
        const totalPayable = totals.netPayable + (isCash ? debtAmount : 0);
        const cashAmt = isCash ? (paymentInfo?.cashReceived ?? totalPayable) : totals.netPayable;
        const changeAmt = isCash ? (paymentInfo?.changeReturned || 0) : 0;
        const deliveryMode = paymentInfo?.receiptDelivery || 'print';

        const payload = {
            customerId: finalCustomerId,
            sourceWarehouseId,
            source: 'pos',
            items: cart.map((i) => ({
                productId: i.productId,
                orderedQuantity: i.qty,
                unitPrice: i.price,
                discountPercent: +i.discountPercent || 0,
            })),
            returnItems: returnItems.length > 0
                ? returnItems.map((r) => ({
                      productId: r.productId,
                      quantityReturned: r.qty,
                      unitPrice: r.unitPrice,
                      condition: r.condition,
                  }))
                : undefined,
            returnRefundMethod: returnItems.length > 0 ? returnRefundMethod : undefined,
            orderDiscount: (orderDiscountPercent > 0 || orderDiscountAmount > 0)
                ? { type: 'fixed', value: totals.orderDiscount }
                : undefined,
            otherCharges: totals.otherCharges > 0 ? totals.otherCharges : undefined,
            otherChargeLabel: totals.otherCharges > 0 ? (otherChargeLabel.trim() || 'Other / Transport') : undefined,
            status: saveAsDraft ? 'draft' : 'approved',
            paymentMethod: saveAsDraft ? undefined : (paymentInfo?.method || 'cash'),
            cashReceived: saveAsDraft ? undefined : cashAmt,
            changeReturned: saveAsDraft ? undefined : changeAmt,
            transactionReference: saveAsDraft ? undefined : paymentInfo?.transactionReference,
            bankName: saveAsDraft ? undefined : paymentInfo?.bankName,
            chequeNumber: saveAsDraft ? undefined : paymentInfo?.chequeNumber,
            chequeDate: saveAsDraft ? undefined : paymentInfo?.chequeDate,
            bankAccountId: saveAsDraft ? undefined : paymentInfo?.bankAccountId,
            receiptDelivery: saveAsDraft ? undefined : deliveryMode,
            smsPhone: saveAsDraft ? undefined : (paymentInfo?.smsPhone || enteredPhone || undefined),
            frontendBaseUrl: saveAsDraft ? undefined : window.location.origin,
        };

        try {
            const result = await createOrder.mutateAsync(payload);
            if (saveAsDraft) {
                toast.success('Order saved as draft');
                navigate(`/sales-orders/${result.data._id}`);
            } else {
                let fetchedInvoiceId = result.invoiceId || result.data?.invoiceId || null;
                if (!fetchedInvoiceId) {
                    try {
                        const invoicesRes = await api.get('/invoices', { params: { salesOrderId: result.data._id } });
                        if (invoicesRes.data?.data?.length > 0) {
                            fetchedInvoiceId = invoicesRes.data.data[0]._id;
                        }
                    } catch (err) {
                        console.error('Could not fetch invoice as fallback', err);
                    }
                }

                if (['sms', 'both'].includes(deliveryMode)) {
                    if (result.smsResult?.success) {
                        toast.success(`SMS bill & link sent to ${result.smsResult.recipient}`);
                    } else if (result.smsResult && !result.smsResult.success) {
                        toast.error(`Sale saved, but SMS failed: ${result.smsResult.message}`, { duration: 6000 });
                    }
                } else {
                    toast.success('Sale complete! Invoice generated.');
                }

                setCart([]);
                setReturnItems([]);
                setCustomerId('');
                setCustomerSearch('');
                setCustomerPhone('');
                setPhoneSearch('');
                setCheckoutSmsPhone('');
                setOrderDiscountPercent(0);
                setOrderDiscountAmount(0);
                setOtherChargeAmount('');
                setPosMode('sale');
                setOtherChargeLabel('Other / Transport');
                setOtherChargeAmount('');

                // Navigate to receipt print page ONLY when Print or Both is chosen
                if (fetchedInvoiceId && ['print', 'both'].includes(deliveryMode)) {
                    navigate(`/receipt/${fetchedInvoiceId}`);
                }
            }
        } catch (err) {
            console.error('Checkout failed:', err);
            console.error('Error response:', err.response?.data);
            const errorMsg = err.response?.data?.message || err.response?.data?.error || err.message || 'Checkout failed';
            toast.error(errorMsg);
        }
    };

    return (
        <div className="h-screen flex flex-col bg-gray-50 -m-4 md:-m-6">
            {/* Top bar */}
            <div className="bg-white border-b px-4 py-3 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex items-center justify-between w-full md:w-auto">
                    <div className="flex items-center gap-2">
                        <Button variant="outline" size="sm" onClick={() => navigate('/sales-orders')}>
                            <ArrowLeft size={14} className="mr-1" /> Back
                        </Button>
                        <h1 className="font-bold text-lg flex items-center gap-2 md:hidden">
                            <ShoppingCart size={20} /> POS
                        </h1>
                    </div>
                    {/* Mobile Register Open/Close button */}
                    <div className="flex md:hidden gap-2">
                        {activeSession ? (
                            <Button variant="outline" size="sm" className="border-red-200 text-red-600 hover:bg-red-50 text-xs py-1.5 px-2.5 h-[36px]" onClick={() => setIsCloseRegisterModalOpen(true)}>
                                Close Reg
                            </Button>
                        ) : (
                            <Button variant="primary" size="sm" className="text-xs py-1.5 px-2.5 h-[36px]" onClick={() => setIsSessionModalOpen(true)}>
                                Open Reg
                            </Button>
                        )}
                    </div>
                </div>

                <div className="flex-1 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center w-full">
                    <div className="w-full lg:w-56">
                        <Select placeholder="Warehouse"
                            options={warehouses.map((w) => ({ value: w._id, label: w.name }))}
                            value={sourceWarehouseId} onChange={(e) => { setSourceWarehouseId(e.target.value); setCart([]); }} />
                    </div>

                    {selectedCustomer && (
                        <div className="text-xs text-gray-600 self-start lg:self-center shrink-0">
                            <p>Credit: <span className="font-semibold">{fmt(selectedCustomer.creditStatus?.availableCredit || 0)}</span></p>
                            {selectedCustomer.creditStatus?.onCreditHold && (
                                <Badge variant="danger">On Credit Hold</Badge>
                            )}
                        </div>
                    )}
                </div>

                <div className="hidden md:flex gap-2 shrink-0">
                    {activeSession ? (
                        <Button variant="outline" className="border-red-200 text-red-600 hover:bg-red-50" onClick={() => setIsCloseRegisterModalOpen(true)}>
                            Close Register
                        </Button>
                    ) : (
                        <Button variant="primary" onClick={() => setIsSessionModalOpen(true)}>
                            Open Register
                        </Button>
                    )}
                    <h1 className="font-bold text-lg items-center gap-2 flex ml-4">
                        <ShoppingCart size={20} /> POS
                    </h1>
                </div>
            </div>

            {/* Main 2-column layout */}
            <div className="flex-1 flex overflow-hidden relative">
                {/* Backdrop for mobile cart drawer */}
                {showCartOnMobile && (
                    <div 
                        className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-40 transition-opacity duration-300 lg:hidden"
                        onClick={() => setShowCartOnMobile(false)}
                    />
                )}

                {/* Left: Product catalog */}
                <div className="flex-1 flex flex-col bg-gray-50 p-4 overflow-hidden flex">
                    {/* Search */}
                    <div className="flex gap-2 mb-3">
                        <div className="relative flex-1">
                            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                            <input
                                type="text"
                                placeholder="Search products..."
                                className="w-full pl-9 pr-3 py-2.5 border rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none border-gray-200"
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                        </div>
                        {/* Sale / Return Mode Toggle */}
                        <div className="flex border border-gray-200 rounded-lg p-0.5 shrink-0 bg-white">
                            <button
                                type="button"
                                onClick={() => setPosMode('sale')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
                                    posMode === 'sale'
                                        ? 'bg-primary-600 text-white shadow-sm'
                                        : 'text-gray-600 hover:bg-gray-100'
                                }`}
                            >
                                <ShoppingCart size={14} /> Sale
                            </button>
                            <button
                                type="button"
                                onClick={() => setPosMode('return')}
                                className={`px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 transition ${
                                    posMode === 'return'
                                        ? 'bg-orange-600 text-white shadow-sm'
                                        : 'text-gray-600 hover:bg-gray-100'
                                }`}
                            >
                                <RotateCcw size={14} /> Return
                            </button>
                        </div>
                    </div>

                    {/* Category tabs */}
                    <div className="flex gap-1 mb-3 overflow-x-auto pb-1 no-scrollbar">
                        <button onClick={() => setActiveCategory('all')}
                            className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap ${activeCategory === 'all' ? 'bg-primary-600 text-white' : 'bg-white border hover:bg-gray-100'
                                }`}>
                            All
                        </button>
                        {categories.map((c) => (
                            <button key={c._id} onClick={() => setActiveCategory(c._id)}
                                className={`px-3 py-1.5 rounded-lg text-sm whitespace-nowrap ${activeCategory === c._id ? 'bg-primary-600 text-white' : 'bg-white border hover:bg-gray-100'
                                    }`}>
                                {c.name}
                            </button>
                        ))}
                    </div>

                    {/* Product Catalog */}
                    <div className="flex-1 overflow-y-auto">
                        {filteredProducts.length === 0 ? (
                            <div className="text-center py-16 text-gray-500">
                                <Package size={32} className="mx-auto mb-2 text-gray-300" />
                                <p>No products found</p>
                            </div>
                        ) : (
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                                {filteredProducts.map((p) => {
                                    const stock = stockMap.get(p._id);
                                    const available = stock ? Math.max(0, stock.onHand - stock.reserved) : 0;
                                    const inCart = cart.find((i) => i.productId === p._id)?.qty || 0;
                                    const inReturn = returnItems.find((i) => i.productId === p._id)?.qty || 0;
                                    const outOfStock = posMode === 'sale' && available <= 0;

                                    return (
                                        <button
                                            key={p._id}
                                            onClick={() => (posMode === 'return' ? addToReturnCart(p) : addToCart(p))}
                                            disabled={outOfStock}
                                            className={`relative text-left bg-white border rounded-xl p-3 flex flex-col justify-between transition-all min-h-[96px] ${outOfStock
                                                ? 'opacity-50 cursor-not-allowed'
                                                : posMode === 'return'
                                                ? 'hover:shadow-md active:scale-95 hover:border-orange-300'
                                                : 'hover:shadow-md active:scale-95 hover:border-primary-300'
                                                } ${inCart > 0 ? 'border-primary-500 bg-primary-50/50 ring-1 ring-primary-500' : ''} ${inReturn > 0 ? 'border-orange-500 bg-orange-50/50 ring-1 ring-orange-500' : ''}`}>
                                            <div>
                                                <p className="text-xs font-bold text-gray-800 line-clamp-2 mb-0.5 leading-snug">{p.name}</p>
                                                <p className="text-[10px] text-gray-400 font-mono">{p.productCode}</p>
                                            </div>
                                            <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100">
                                                <p className={`text-xs font-extrabold ${posMode === 'return' ? 'text-orange-600' : 'text-primary-600'}`}>{fmt(p.basePrice)}</p>
                                                <span className={`text-[10px] font-bold ${posMode === 'return' ? 'text-orange-600' : outOfStock ? 'text-red-500' : available <= 5 ? 'text-amber-500' : 'text-green-600'}`}>
                                                    {posMode === 'return' ? '+ Return' : outOfStock ? 'Out' : `${available} Left`}
                                                </span>
                                            </div>
                                            {inCart > 0 && (
                                                <div className="absolute top-1.5 right-1.5">
                                                    <span className="bg-primary-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-sm">
                                                        {inCart}
                                                    </span>
                                                </div>
                                            )}
                                            {inReturn > 0 && (
                                                <div className="absolute top-1.5 left-1.5">
                                                    <span className="bg-orange-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded-full shadow-sm">
                                                        ↩ {inReturn}
                                                    </span>
                                                </div>
                                            )}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                </div>

                {/* Right: Cart (Fixed width on desktop, sliding drawer on mobile/tablet when active) */}
                <div className={`
                    fixed inset-y-0 right-0 z-50 w-full sm:w-[420px] shadow-2xl flex flex-col bg-white border-l h-full transition-transform duration-300 ease-in-out
                    lg:static lg:w-96 lg:translate-x-0 lg:shadow-none lg:flex
                    ${showCartOnMobile ? 'translate-x-0' : 'translate-x-full lg:translate-x-0'}
                `}>
                    <div className="p-4 border-b flex items-center justify-between bg-white sticky top-0 z-10">
                        <div className="flex items-center gap-2">
                            <button onClick={() => setShowCartOnMobile(false)} className="p-2 -ml-2 text-gray-400 lg:hidden" aria-label="Close cart">
                                <ArrowLeft size={20} />
                            </button>
                            <h2 className="font-bold flex items-center gap-2">
                                <ShoppingCart size={18} /> Cart
                                {totals.itemCount > 0 && <Badge>{totals.itemCount}</Badge>}
                            </h2>
                        </div>
                        {(cart.length > 0 || returnItems.length > 0) && (
                            <button onClick={clearCart} className="text-xs text-red-600 font-semibold hover:underline">Clear all</button>
                        )}
                    </div>

                    <div className="flex-1 overflow-y-auto p-3 space-y-2">
                        {cart.length === 0 && returnItems.length === 0 ? (
                            <div className="text-center text-gray-500 py-12">
                                <ShoppingCart size={32} className="mx-auto mb-2 text-gray-300" />
                                <p className="text-sm">Cart is empty</p>
                                <p className="text-xs text-gray-400 mt-1">Switch to Return mode above to process returns or exchanges</p>
                                <button onClick={() => setShowCartOnMobile(false)} className="mt-4 text-primary-600 text-sm font-bold lg:hidden">Browse Products</button>
                            </div>
                        ) : (
                            <>
                                {cart.map((item) => {
                                    const lineGross = item.qty * item.price;
                                    const lineDisc = lineGross * ((+item.discountPercent || 0) / 100);
                                    const lineNet = lineGross - lineDisc;
                                    return (
                                        <div key={item.productId} className="border border-gray-100 rounded-xl p-3 bg-gray-50/30">
                                            <div className="flex items-start justify-between mb-2">
                                                <div className="flex-1 min-w-0 pr-2">
                                                    <p className="text-sm font-bold text-gray-900 break-words leading-tight">{item.name}</p>
                                                    <p className="text-[10px] text-gray-500 font-mono mt-0.5">{item.code}</p>
                                                </div>
                                                <button onClick={() => removeFromCart(item.productId)}
                                                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0">
                                                    <Trash2 size={14} />
                                                </button>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <div className="flex items-center gap-1 bg-white border border-gray-100 rounded-lg p-0.5 shadow-sm">
                                                    <button onClick={() => updateQty(item.productId, -1)}
                                                        className="w-8 h-8 flex items-center justify-center hover:bg-gray-50 text-gray-500 rounded-md transition-colors">
                                                        <Minus size={14} />
                                                    </button>
                                                    <input type="number" value={item.qty} min="1" max={item.available}
                                                        onChange={(e) => setQty(item.productId, e.target.value)}
                                                        className="w-10 text-center text-sm font-bold bg-transparent border-0 focus:ring-0 p-0" />
                                                    <button onClick={() => updateQty(item.productId, 1)}
                                                        className="w-8 h-8 flex items-center justify-center hover:bg-gray-50 text-gray-500 rounded-md transition-colors">
                                                        <Plus size={14} />
                                                    </button>
                                                </div>
                                                <div className="flex items-center gap-1 bg-white border border-gray-200 rounded-lg px-1.5 py-1">
                                                    <span className="text-[10px] text-gray-500 font-semibold">Disc%</span>
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        max="100"
                                                        step="0.5"
                                                        value={item.discountPercent || ''}
                                                        placeholder="0"
                                                        onChange={(e) => updateItemDiscount(item.productId, e.target.value)}
                                                        className="w-10 text-right text-xs font-bold bg-transparent border-0 focus:ring-0 p-0"
                                                    />
                                                </div>
                                                <p className="text-sm font-black text-gray-900">{fmt(lineNet)}</p>
                                            </div>
                                            <div className="flex justify-between items-center mt-2 text-[10px] text-gray-400 font-medium">
                                                <span>
                                                    {fmt(item.price)} {item.unitOfMeasure ? `/ ${item.unitOfMeasure}` : ''}
                                                    {item.discountPercent > 0 && (
                                                        <span className="ml-1.5 text-red-500 font-semibold">(-{item.discountPercent}%)</span>
                                                    )}
                                                </span>
                                                <span className="bg-gray-100 px-1.5 py-0.5 rounded-full">{item.available} in stock</span>
                                            </div>
                                        </div>
                                    );
                                })}

                                {returnItems.length > 0 && (
                                    <div className="pt-2 border-t border-orange-200 space-y-2">
                                        <div className="flex items-center justify-between px-1">
                                            <span className="text-[11px] font-bold uppercase tracking-wider text-orange-700 flex items-center gap-1">
                                                <RotateCcw size={12} /> Return Items ({totals.returnCount})
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => setReturnItems([])}
                                                className="text-[11px] text-orange-600 hover:underline font-semibold"
                                            >
                                                Clear returns
                                            </button>
                                        </div>
                                        {returnItems.map((ret) => (
                                            <div key={ret.productId} className="border border-orange-200 rounded-xl p-2.5 bg-orange-50/60">
                                                <div className="flex items-start justify-between mb-1.5">
                                                    <div className="min-w-0 pr-2">
                                                        <p className="text-xs font-bold text-gray-900 truncate">{ret.name}</p>
                                                        <p className="text-[10px] text-gray-500 font-mono">{ret.code}</p>
                                                    </div>
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFromReturnCart(ret.productId)}
                                                        className="p-1 text-gray-400 hover:text-red-600 rounded"
                                                    >
                                                        <Trash2 size={13} />
                                                    </button>
                                                </div>
                                                <div className="flex items-center justify-between gap-2">
                                                    <div className="flex items-center gap-1 bg-white border border-orange-200 rounded-lg p-0.5">
                                                        <button
                                                            type="button"
                                                            onClick={() => updateReturnQty(ret.productId, -1)}
                                                            className="w-7 h-7 flex items-center justify-center hover:bg-orange-50 text-gray-600 rounded"
                                                        >
                                                            <Minus size={12} />
                                                        </button>
                                                        <span className="w-7 text-center text-xs font-bold">{ret.qty}</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => updateReturnQty(ret.productId, 1)}
                                                            className="w-7 h-7 flex items-center justify-center hover:bg-orange-50 text-gray-600 rounded"
                                                        >
                                                            <Plus size={12} />
                                                        </button>
                                                    </div>
                                                    <select
                                                        value={ret.condition}
                                                        onChange={(e) => updateReturnField(ret.productId, 'condition', e.target.value)}
                                                        className="text-[11px] border border-orange-200 rounded-lg px-1.5 py-1 bg-white font-medium"
                                                    >
                                                        <option value="resellable">Restock</option>
                                                        <option value="damaged">Damaged</option>
                                                    </select>
                                                    <span className="text-xs font-extrabold text-orange-700">
                                                        -{fmt(ret.qty * ret.unitPrice)}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </>
                        )}
                    </div>

                    {/* Summary */}
                    <div className="border-t p-4 space-y-3 bg-gray-50 sticky bottom-0">
                        <div className="space-y-2">
                            <div className="flex justify-between text-xs text-gray-500 font-medium">
                                <span>Subtotal</span><span>{fmt(totals.subtotal)}</span>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <div className="flex justify-between items-center bg-white border border-gray-200 rounded-lg px-2 py-1 shadow-xs">
                                    <span className="text-[10px] text-gray-500 font-semibold uppercase">Disc %</span>
                                    <input type="number" min="0" max="100" step="0.01"
                                        value={orderDiscountPercent}
                                        onChange={(e) => setOrderDiscountPercent(e.target.value)}
                                        className="w-12 text-right font-bold focus:outline-none text-xs bg-transparent border-0 p-0 focus:ring-0" />
                                </div>
                                <div className="flex justify-between items-center bg-white border border-gray-200 rounded-lg px-2 py-1 shadow-xs">
                                    <span className="text-[10px] text-gray-500 font-semibold uppercase">Disc (Rs)</span>
                                    <input type="number" min="0" step="0.01"
                                        value={orderDiscountAmount}
                                        onChange={(e) => setOrderDiscountAmount(e.target.value)}
                                        className="w-16 text-right font-bold focus:outline-none text-xs bg-transparent border-0 p-0 focus:ring-0" />
                                </div>
                            </div>
                            {totals.orderDiscount > 0 && (
                                <div className="flex justify-between text-xs font-bold text-red-600">
                                    <span>Total Discount</span><span>-{fmt(totals.orderDiscount)}</span>
                                </div>
                            )}

                            <div className="grid grid-cols-12 gap-2">
                                <div className="col-span-7 flex items-center bg-white border border-gray-200 rounded-lg px-2 py-1 shadow-xs">
                                    <input
                                        type="text"
                                        placeholder="Other / Transport"
                                        value={otherChargeLabel}
                                        onChange={(e) => setOtherChargeLabel(e.target.value)}
                                        className="w-full text-[11px] font-semibold text-gray-700 focus:outline-none bg-transparent border-0 p-0 focus:ring-0"
                                    />
                                </div>
                                <div className="col-span-5 flex justify-between items-center bg-white border border-gray-200 rounded-lg px-2 py-1 shadow-xs">
                                    <span className="text-[10px] text-gray-500 font-semibold uppercase">Rs</span>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        placeholder="0"
                                        value={otherChargeAmount}
                                        onChange={(e) => setOtherChargeAmount(e.target.value)}
                                        className="w-16 text-right font-bold focus:outline-none text-xs bg-transparent border-0 p-0 focus:ring-0"
                                    />
                                </div>
                            </div>
                            {totals.otherCharges > 0 && (
                                <div className="flex justify-between text-xs font-semibold text-gray-700">
                                    <span>{otherChargeLabel.trim() || 'Other / Transport'}</span>
                                    <span>+{fmt(totals.otherCharges)}</span>
                                </div>
                            )}

                        </div>

                        {totals.returnTotal > 0 && (
                            <div className="flex justify-between text-xs font-bold text-orange-700 pt-1">
                                <span>Return Credit ({totals.returnCount} items)</span>
                                <span>-{fmt(totals.returnTotal)}</span>
                            </div>
                        )}

                        <div className="flex justify-between pt-3 border-t border-gray-200">
                            <span className="font-bold text-gray-900">
                                {totals.netRefund > 0 ? 'Refund Due' : totals.returnTotal > 0 ? 'Net Payable' : 'Total'}
                            </span>
                            <span className={`text-xl font-black leading-none ${totals.netRefund > 0 ? 'text-orange-600' : 'text-primary-600'}`}>
                                {fmt(totals.netRefund > 0 ? totals.netRefund : totals.netPayable)}
                            </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                            <Button variant="outline" onClick={() => handleCheckout(true)}
                                disabled={cart.length === 0} loading={createOrder.isPending}>
                                <Save size={14} className="mr-1" /> Draft
                            </Button>
                            <Button
                                variant="primary"
                                onClick={() => handleCheckout(false)}
                                disabled={cart.length === 0 && returnItems.length === 0}
                                loading={createOrder.isPending || isProcessingReturn}
                            >
                                {cart.length === 0 && returnItems.length > 0 ? (
                                    <><RotateCcw size={14} className="mr-1" /> Process Return</>
                                ) : returnItems.length > 0 ? (
                                    <><CreditCard size={14} className="mr-1" /> Exchange & Pay</>
                                ) : (
                                    <><CreditCard size={14} className="mr-1" /> Checkout</>
                                )}
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Mobile Cart Toggle Button */}
                {!showCartOnMobile && (
                    <button
                        onClick={() => setShowCartOnMobile(true)}
                        className="lg:hidden fixed bottom-6 right-6 w-14 h-14 bg-primary-600 text-white rounded-full shadow-2xl flex items-center justify-center z-40 active:scale-95 hover:scale-105 active:scale-90 transition-all duration-200"
                    >
                        <div className="relative">
                            <ShoppingCart size={24} />
                            {totals.itemCount > 0 && (
                                <span className="absolute -top-3 -right-3 bg-red-500 text-white text-[10px] font-bold w-5 h-5 rounded-full flex items-center justify-center border-2 border-white animate-pulse">
                                    {totals.itemCount}
                                </span>
                            )}
                        </div>
                    </button>
                )}
            </div>

            <QuickCreateCustomerModal
                isOpen={isCustomerModalOpen}
                onClose={() => setIsCustomerModalOpen(false)}
                onSuccess={(newCustomer) => {
                    setCustomerId(newCustomer._id);
                    setCustomerSearch('');
                    setPhoneSearch('');
                    setCustomerPhone(newCustomer.primaryContact?.phone || '');
                }}
                initialData={selectedCustomer || ((customerSearch || customerPhone) ? { displayName: customerSearch, primaryContact: { phone: customerPhone } } : null)}
                isPosMode={true}
            />

            <PosSessionModal isOpen={isSessionModalOpen} onClose={() => setIsSessionModalOpen(false)} />
            <CloseRegisterModal isOpen={isCloseRegisterModalOpen} onClose={() => setIsCloseRegisterModalOpen(false)} session={activeSession} />

            <Modal
                isOpen={isCalculatorModalOpen}
                onClose={() => setIsCalculatorModalOpen(false)}
                title="POS Payment & Checkout"
                size="md"
            >
                <div className="p-6 space-y-5">
                    {/* Grand Total Display */}
                    <div className={`rounded-xl p-4 border flex justify-between items-center ${
                        totals.netRefund > 0
                            ? 'bg-gradient-to-r from-orange-50 to-amber-50 border-orange-200'
                            : 'bg-gradient-to-r from-blue-50 to-indigo-50 border-blue-100'
                    }`}>
                        <div>
                            <p className={`text-xs font-semibold uppercase tracking-wider ${totals.netRefund > 0 ? 'text-orange-700' : 'text-blue-600'}`}>
                                {totals.netRefund > 0 ? 'Net Refund to Customer' : totals.creditApplied > 0 ? 'Net Payable (After Return Credit)' : 'Total Payable'}
                            </p>
                            <p className="text-2xl font-bold text-indigo-950 mt-0.5">
                                {fmt(totals.netRefund > 0 ? totals.netRefund : totals.netPayable)}
                            </p>
                            {totals.creditApplied > 0 && (
                                <p className="text-[11px] text-orange-700 font-medium mt-0.5">
                                    Purchase: {fmt(totals.grandTotal)} − Return Credit: {fmt(totals.creditApplied)}
                                </p>
                            )}
                        </div>
                        <div className={`${totals.netRefund > 0 ? 'bg-orange-600' : 'bg-indigo-600'} text-white rounded-xl p-2.5 shadow-sm`}>
                            {totals.netRefund > 0 ? <RotateCcw size={24} /> : <CreditCard size={24} />}
                        </div>
                    </div>

                    {/* Customer Details (Required) */}
                    <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 space-y-3">
                        <div className="flex items-center justify-between">
                            <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wider">
                                Customer Details <span className="text-red-500">*</span>
                            </label>
                            <Button variant="outline" size="sm" onClick={() => setIsCustomerModalOpen(true)} title={selectedCustomer ? "Edit Customer" : "Add Customer"} className="h-7 px-2 text-xs">
                                <UserPlus size={14} className={selectedCustomer ? "text-blue-600 mr-1" : "mr-1"} />
                                {selectedCustomer ? 'Edit' : 'New'}
                            </Button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <div className="relative">
                                <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                    Customer Name <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="text"
                                    required
                                    placeholder="Customer Name..."
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none border-gray-300"
                                    value={customerId ? (selectedCustomer?.displayName || '') : customerSearch}
                                    onChange={(e) => {
                                        setCustomerSearch(e.target.value);
                                        setCustomerId('');
                                    }}
                                />
                                {(customerId || customerSearch) && (
                                    <button
                                        type="button"
                                        onClick={() => { setCustomerId(''); setCustomerSearch(''); setCustomerPhone(''); setPhoneSearch(''); setCheckoutSmsPhone(''); }}
                                        className="absolute right-2 top-[30px] text-gray-400 hover:text-gray-600 p-0.5"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                                {customerSearch && !customerId && customerSuggestions.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-white border rounded-xl shadow-2xl overflow-hidden">
                                        {customerSuggestions.map(c => (
                                            <button
                                                type="button"
                                                key={c._id}
                                                className="w-full text-left px-3 py-2 text-xs hover:bg-primary-50 border-b last:border-0 flex flex-col"
                                                onClick={() => {
                                                    const ph = c.primaryContact?.phone || '';
                                                    setCustomerId(c._id);
                                                    setCustomerSearch('');
                                                    setPhoneSearch('');
                                                    setCustomerPhone(ph);
                                                    setCheckoutSmsPhone(ph);
                                                }}
                                            >
                                                <span className="font-bold text-gray-800">{c.displayName}</span>
                                                <span className="text-[10px] text-gray-500">{c.customerCode} • {c.primaryContact?.phone || 'No phone'}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="relative">
                                <label className="block text-[11px] font-medium text-gray-600 mb-1">
                                    Phone No <span className="text-red-500">*</span>
                                </label>
                                <input
                                    type="tel"
                                    required
                                    placeholder="Phone No..."
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white focus:ring-2 focus:ring-primary-500 outline-none border-gray-300"
                                    value={customerPhone}
                                    onChange={(e) => {
                                        const val = e.target.value;
                                        setCustomerPhone(val);
                                        setCheckoutSmsPhone(val);
                                        if (!customerId) {
                                            setPhoneSearch(val);
                                        }
                                    }}
                                />
                                {phoneSearch && !customerId && phoneSuggestions.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-white border rounded-xl shadow-2xl overflow-hidden">
                                        {phoneSuggestions.map(c => (
                                            <button
                                                type="button"
                                                key={c._id}
                                                className="w-full text-left px-3 py-2 text-xs hover:bg-primary-50 border-b last:border-0 flex flex-col"
                                                onClick={() => {
                                                    const ph = c.primaryContact?.phone || '';
                                                    setCustomerId(c._id);
                                                    setCustomerSearch('');
                                                    setPhoneSearch('');
                                                    setCustomerPhone(ph);
                                                    setCheckoutSmsPhone(ph);
                                                }}
                                            >
                                                <span className="font-bold text-gray-800">{c.displayName}</span>
                                                <span className="text-[10px] text-gray-500">{c.primaryContact?.phone} • {c.customerCode}</span>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Outstanding Debt Settlement Section */}
                    {customerId && (
                        <div>
                            {isLoadingDebts ? (
                                <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 text-center text-xs text-gray-500">
                                    Checking outstanding debt...
                                </div>
                            ) : debtsError ? (
                                <div className="bg-red-50 border border-red-200 rounded-xl p-3.5 text-center">
                                    <span className="text-xs font-semibold text-red-700">Error loading debt data</span>
                                </div>
                            ) : outstandingDebts?.summary?.totalOutstanding > 0 ? (
                                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-3">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2">
                                            <AlertCircle size={16} className="text-amber-600" />
                                            <span className="text-xs font-semibold text-amber-800">Previous Outstanding Debt</span>
                                        </div>
                                        <span className="text-sm font-bold text-amber-900">{fmt(outstandingDebts.summary.totalOutstanding)}</span>
                                    </div>
                                    <div className="text-[11px] text-amber-700">
                                        {outstandingDebts.summary.unpaidInvoiceCount} unpaid invoice(s) • Available Credit: {fmt(outstandingDebts.summary.availableCredit)}
                                    </div>

                                    {/* Debt Settlement Options */}
                                    <div className="pt-2 border-t border-amber-200">
                                        <label className="block text-xs font-semibold text-gray-700 mb-2">Settle Previous Debt (Optional)</label>
                                        <div className="grid grid-cols-3 gap-2">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSettleDebtOption('none');
                                                    setCheckoutDebtAmount('');
                                                }}
                                                className={`py-2 px-2 rounded-lg border text-xs font-semibold transition ${
                                                    settleDebtOption === 'none'
                                                        ? 'border-gray-400 bg-gray-100 text-gray-800'
                                                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                                                }`}
                                            >
                                                Skip
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSettleDebtOption('full');
                                                    setCheckoutDebtAmount(outstandingDebts.summary.totalOutstanding.toString());
                                                }}
                                                className={`py-2 px-2 rounded-lg border text-xs font-semibold transition ${
                                                    settleDebtOption === 'full'
                                                        ? 'border-green-500 bg-green-50 text-green-700'
                                                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                                                }`}
                                            >
                                                Pay Full
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setSettleDebtOption('partial');
                                                    setCheckoutDebtAmount('');
                                                }}
                                                className={`py-2 px-2 rounded-lg border text-xs font-semibold transition ${
                                                    settleDebtOption === 'partial'
                                                        ? 'border-blue-500 bg-blue-50 text-blue-700'
                                                        : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                                                }`}
                                            >
                                                Partial
                                            </button>
                                        </div>

                                        {settleDebtOption === 'partial' && (
                                            <div className="mt-2">
                                                <input
                                                    type="number"
                                                    className="w-full px-3 py-2 border rounded-lg text-sm"
                                                    placeholder="Enter partial amount..."
                                                    value={checkoutDebtAmount}
                                                    onChange={(e) => setCheckoutDebtAmount(e.target.value)}
                                                    max={outstandingDebts.summary.totalOutstanding}
                                                />
                                                <p className="text-[10px] text-gray-500 mt-1">Max: {fmt(outstandingDebts.summary.totalOutstanding)}</p>
                                            </div>
                                        )}

                                        {settleDebtOption !== 'none' && (
                                            <div className="mt-2 text-[11px] text-gray-600">
                                                <strong>Note:</strong> Previous debt payment will be processed as a separate transaction before the new sale.
                                            </div>
                                        )}
                                    </div>

                                    <button
                                        type="button"
                                        onClick={() => setIsOutstandingDebtsModalOpen(true)}
                                        className="text-amber-800 font-semibold hover:underline text-xs"
                                    >
                                        View Outstanding Debts Details
                                    </button>
                                </div>
                            ) : outstandingDebts?.summary?.totalOutstanding === 0 ? (
                                <div className="bg-green-50 border border-green-200 rounded-xl p-3.5 text-center">
                                    <span className="text-xs font-semibold text-green-700">No outstanding debt</span>
                                </div>
                            ) : null}
                        </div>
                    )}

                    {/* Payment Method Selector */}
                    <div>
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">
                            Select Payment Method
                        </label>
                        <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                            <button
                                type="button"
                                onClick={() => setPosPaymentMethod('cash')}
                                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    posPaymentMethod === 'cash'
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <Banknote size={16} />
                                <span>Cash</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setPosPaymentMethod('card')}
                                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    posPaymentMethod === 'card'
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <CreditCard size={16} />
                                <span>Card</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setPosPaymentMethod('bank_transfer')}
                                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    posPaymentMethod === 'bank_transfer'
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <Landmark size={16} />
                                <span>Bank Transfer</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setPosPaymentMethod('cheque')}
                                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    posPaymentMethod === 'cheque'
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <FileText size={16} />
                                <span>Cheque</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setPosPaymentMethod('credit_payment')}
                                className={`flex items-center justify-center gap-1.5 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    posPaymentMethod === 'credit_payment'
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <Wallet size={16} />
                                <span>Credit Payment</span>
                            </button>
                        </div>
                    </div>

                    {/* METHOD 1: CASH */}
                    {posPaymentMethod === 'cash' && (
                        <div className="space-y-4 pt-1">
                            {/* Cash Received Input */}
                            <div className="space-y-1.5">
                                <label className="block text-xs font-medium text-gray-700">
                                    Cash Received (LKR)
                                    {settleDebtOption !== 'none' && (
                                        <span className="text-amber-600 ml-2">
                                            (Includes debt payment: {fmt(settleDebtOption === 'full' ? outstandingDebts?.summary?.totalOutstanding : parseFloat(checkoutDebtAmount) || 0)})
                                        </span>
                                    )}
                                </label>
                                <div className="relative">
                                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 font-bold text-base">Rs.</span>
                                    <input
                                        type="number"
                                        step="any"
                                        autoFocus
                                        placeholder="0.00"
                                        value={calculatorCashReceived}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setCalculatorCashReceived(val);
                                            const parsed = parseFloat(val) || 0;
                                            const debtAmount = settleDebtOption === 'full'
                                                ? (outstandingDebts?.summary?.totalOutstanding || 0)
                                                : (settleDebtOption === 'partial' ? (parseFloat(checkoutDebtAmount) || 0) : 0);
                                            const totalPayable = totals.grandTotal + debtAmount;
                                            setCalculatorChangeReturned(Math.max(0, parsed - totalPayable));
                                        }}
                                        className="w-full bg-white border border-gray-300 rounded-xl py-2.5 pl-11 pr-4 text-xl font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition shadow-sm"
                                    />
                                </div>
                            </div>

                            {/* Quick Cash Buttons */}
                            <div className="space-y-1.5">
                                <span className="block text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Quick Cash Shortcuts</span>
                                <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCalculatorCashReceived(totals.grandTotal.toString());
                                            setCalculatorChangeReturned(0);
                                        }}
                                        className="py-1.5 px-2 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-medium rounded-lg transition border border-gray-200 active:scale-95"
                                    >
                                        Exact Cash
                                    </button>
                                    {[1000, 2000, 5000, 10000].map((denom) => (
                                        <button
                                            key={denom}
                                            type="button"
                                            onClick={() => {
                                                setCalculatorCashReceived(denom.toString());
                                                setCalculatorChangeReturned(Math.max(0, denom - totals.grandTotal));
                                            }}
                                            className="py-1.5 px-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-medium rounded-lg transition border border-indigo-100 active:scale-95"
                                        >
                                            {denom.toLocaleString('en-LK')}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Change Returned Display */}
                            <div className="bg-emerald-50 rounded-xl p-3.5 border border-emerald-100 flex justify-between items-center">
                                <div>
                                    <p className="text-[11px] font-semibold text-emerald-600 uppercase tracking-wider">Change to Return</p>
                                    <p className="text-xl font-bold text-emerald-950 mt-0.5">{fmt(calculatorChangeReturned)}</p>
                                </div>
                                <div className="bg-emerald-500 text-white rounded-lg p-2 shadow-sm shadow-emerald-200">
                                    <CheckCircle size={20} />
                                </div>
                            </div>

                            {calculatorCashReceived && (parseFloat(calculatorCashReceived) || 0) < totals.grandTotal && (
                                <div className="flex items-center gap-2 text-xs font-medium text-red-600 bg-red-50 border border-red-100 rounded-lg p-2.5">
                                    <AlertCircle size={16} />
                                    <span>Cash received is less than total payable!</span>
                                </div>
                            )}
                        </div>
                    )}

                    {/* METHOD 2: CARD */}
                    {posPaymentMethod === 'card' && (
                        <div className="space-y-3.5 pt-1">
                            <div className="p-3 bg-blue-50/70 border border-blue-100 rounded-xl flex items-center justify-between text-xs">
                                <span className="text-gray-600">Card Payment Amount:</span>
                                <span className="font-bold text-blue-900 text-sm">{fmt(totals.grandTotal)}</span>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Card / Terminal Reference / Approval Code</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Auth Code / Slip # 49201"
                                    value={posTransactionRef}
                                    onChange={(e) => setPosTransactionRef(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>

                            {bankAccounts.length > 0 && (
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Deposit To Bank Account</label>
                                    <select
                                        value={posBankAccountId}
                                        onChange={(e) => setPosBankAccountId(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                    >
                                        <option value="">Default POS Terminal Account</option>
                                        {bankAccounts.map(b => (
                                            <option key={b._id} value={b._id}>
                                                {b.accountName} - {b.bankName} ({b.accountNumber})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    )}

                    {/* METHOD 3: BANK TRANSFER */}
                    {posPaymentMethod === 'bank_transfer' && (
                        <div className="space-y-3.5 pt-1">
                            <div className="p-3 bg-purple-50/70 border border-purple-100 rounded-xl flex items-center justify-between text-xs">
                                <span className="text-gray-600">Transfer Amount:</span>
                                <span className="font-bold text-purple-900 text-sm">{fmt(totals.grandTotal)}</span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Customer Bank Name</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. Commercial / BOC / Sampath"
                                        value={posBankName}
                                        onChange={(e) => setPosBankName(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Transfer Ref / Slip No.</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. TXN9872145"
                                        value={posTransactionRef}
                                        onChange={(e) => setPosTransactionRef(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                            </div>

                            {bankAccounts.length > 0 && (
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Receiving Bank Account</label>
                                    <select
                                        value={posBankAccountId}
                                        onChange={(e) => setPosBankAccountId(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
                                    >
                                        <option value="">Default Business Account</option>
                                        {bankAccounts.map(b => (
                                            <option key={b._id} value={b._id}>
                                                {b.accountName} - {b.bankName} ({b.accountNumber})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>
                    )}

                    {/* METHOD 4: CHEQUE */}
                    {posPaymentMethod === 'cheque' && (
                        <div className="space-y-3.5 pt-1">
                            <div className="p-3 bg-amber-50/70 border border-amber-100 rounded-xl flex items-center justify-between text-xs">
                                <span className="text-gray-600">Cheque Amount:</span>
                                <span className="font-bold text-amber-900 text-sm">{fmt(totals.grandTotal)}</span>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Cheque Number *</label>
                                    <input
                                        type="text"
                                        placeholder="e.g. CHQ-482910"
                                        value={posChequeNumber}
                                        onChange={(e) => setPosChequeNumber(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-medium text-gray-700 mb-1">Cheque Date</label>
                                    <input
                                        type="date"
                                        value={posChequeDate}
                                        onChange={(e) => setPosChequeDate(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Bank & Branch Name</label>
                                <input
                                    type="text"
                                    placeholder="e.g. HNB - Kollupitiya"
                                    value={posBankName}
                                    onChange={(e) => setPosBankName(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                    )}

                    {returnItems.length > 0 && (
                        <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2">
                            <label className="block text-xs font-semibold text-orange-800 uppercase tracking-wider">
                                Return Refund / Excess Credit Method
                            </label>
                            <div className="grid grid-cols-2 gap-2">
                                <button
                                    type="button"
                                    onClick={() => setReturnRefundMethod('cash')}
                                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition ${
                                        returnRefundMethod === 'cash'
                                            ? 'border-orange-600 bg-white text-orange-700 shadow-sm'
                                            : 'border-orange-200 bg-orange-50/50 text-gray-700'
                                    }`}
                                >
                                    Cash Refund
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setReturnRefundMethod('credit_note')}
                                    className={`py-2 px-3 rounded-lg border text-xs font-semibold transition ${
                                        returnRefundMethod === 'credit_note'
                                            ? 'border-orange-600 bg-white text-orange-700 shadow-sm'
                                            : 'border-orange-200 bg-orange-50/50 text-gray-700'
                                    }`}
                                >
                                    Credit Note
                                </button>
                            </div>
                        </div>
                    )}

                    {/* METHOD 5: CREDIT PAYMENT */}
                    {posPaymentMethod === 'credit_payment' && (
                        <div className="space-y-3.5 pt-1">
                            <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl flex items-center justify-between text-xs">
                                <span className="text-gray-600">Charge to Credit:</span>
                                <span className="font-bold text-indigo-900 text-sm">{fmt(totals.netPayable)}</span>
                            </div>

                            <div className="bg-gray-50 border border-gray-200 rounded-xl p-3.5 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium text-gray-600">Customer Available Credit:</span>
                                    <span className="text-sm font-bold text-green-600">{fmt(selectedCustomer?.creditStatus?.availableCredit || 0)}</span>
                                </div>
                                <div className="flex items-center justify-between">
                                    <span className="text-xs font-medium text-gray-600">Amount to Charge:</span>
                                    <span className="text-sm font-bold text-indigo-600">{fmt(totals.netPayable)}</span>
                                </div>
                                <div className="flex items-center justify-between pt-2 border-t border-gray-200">
                                    <span className="text-xs font-semibold text-gray-700">Remaining Credit After:</span>
                                    <span className="text-sm font-bold text-gray-900">{fmt((selectedCustomer?.creditStatus?.availableCredit || 0) - totals.netPayable)}</span>
                                </div>
                            </div>

                            {(selectedCustomer?.creditStatus?.availableCredit || 0) < totals.netPayable && (
                                <div className="flex items-center gap-2 text-xs font-medium text-red-600 bg-red-50 border border-red-100 rounded-lg p-2.5">
                                    <AlertCircle size={16} />
                                    <span>Insufficient credit! Customer has only {fmt(selectedCustomer?.creditStatus?.availableCredit || 0)} available.</span>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Credit Payment Reference (Optional)</label>
                                <input
                                    type="text"
                                    placeholder="e.g. Reference # or Notes"
                                    value={posTransactionRef}
                                    onChange={(e) => setPosTransactionRef(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                    )}

                    {/* Bill Delivery Option: Print / SMS / Both */}
                    {cart.length > 0 && (
                    <div className="pt-2 border-t border-gray-100 space-y-3">
                        <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wider">
                            Bill Delivery Option
                        </label>
                        <div className="grid grid-cols-3 gap-2">
                            <button
                                type="button"
                                onClick={() => setReceiptDelivery('print')}
                                className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    receiptDelivery === 'print'
                                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-sm ring-1 ring-indigo-600'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <Printer size={16} />
                                <span>Print Bill</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setReceiptDelivery('sms')}
                                className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    receiptDelivery === 'sms'
                                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700 shadow-sm ring-1 ring-emerald-600'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <MessageSquare size={16} />
                                <span>Send SMS</span>
                            </button>

                            <button
                                type="button"
                                onClick={() => setReceiptDelivery('both')}
                                className={`flex flex-col items-center justify-center gap-1 py-2.5 px-2 rounded-xl border text-xs font-semibold transition ${
                                    receiptDelivery === 'both'
                                        ? 'border-purple-600 bg-purple-50 text-purple-700 shadow-sm ring-1 ring-purple-600'
                                        : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                                <div className="flex items-center gap-1">
                                    <Printer size={14} />
                                    <span>+</span>
                                    <MessageSquare size={14} />
                                </div>
                                <span>Print & SMS</span>
                            </button>
                        </div>

                        {['sms', 'both'].includes(receiptDelivery) && (
                            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1.5">
                                <label className="block text-xs font-semibold text-gray-700 flex items-center gap-1.5">
                                    <Phone size={13} className="text-emerald-600" />
                                    Customer Mobile Number (SMS Bill & Link) *
                                </label>
                                <input
                                    type="tel"
                                    placeholder="07X XXX XXXX or +947XXXXXXXX"
                                    value={checkoutSmsPhone}
                                    onChange={(e) => {
                                        setCheckoutSmsPhone(e.target.value);
                                        setCustomerPhone(e.target.value);
                                    }}
                                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-emerald-500 font-medium"
                                />
                                {!isValidSmsPhone(checkoutSmsPhone) ? (
                                    <p className="text-[11px] text-amber-700 font-medium flex items-center gap-1">
                                        <AlertCircle size={12} />
                                        Enter a valid mobile number (e.g. 0771234567) to send the bill link via SMS.
                                    </p>
                                ) : (
                                    <p className="text-[11px] text-emerald-700 font-medium">
                                        Bill summary & digital receipt link will be sent via SMSlenz.
                                    </p>
                                )}
                            </div>
                        )}
                    </div>
                    )}

                    {/* Transaction Summary */}
                    {settleDebtOption !== 'none' && (
                        <div className="bg-slate-100 border border-slate-300 rounded-xl p-4 space-y-2">
                            <h3 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2">Transaction Summary</h3>
                            <div className="space-y-1.5 text-xs">
                                <div className="flex justify-between items-center">
                                    <span className="text-slate-600">Previous Debt Payment</span>
                                    <span className="font-semibold text-emerald-600">
                                        {fmt(settleDebtOption === 'full' ? outstandingDebts?.summary?.totalOutstanding : parseFloat(checkoutDebtAmount) || 0)}
                                    </span>
                                </div>
                                <div className="flex justify-between items-center">
                                    <span className="text-slate-600">New Sale Amount</span>
                                    <span className="font-semibold text-indigo-600">{fmt(totals.grandTotal)}</span>
                                </div>
                                {posPaymentMethod === 'credit_payment' && (
                                    <div className="flex justify-between items-center">
                                        <span className="text-slate-600">New Credit Amount</span>
                                        <span className="font-semibold text-amber-600">{fmt(totals.grandTotal)}</span>
                                    </div>
                                )}
                                <div className="border-t border-slate-300 pt-2 mt-2">
                                    <div className="flex justify-between items-center">
                                        <span className="font-semibold text-slate-800">Total Payment Now</span>
                                        <span className="font-bold text-slate-900">
                                            {fmt(
                                                (settleDebtOption === 'full' ? outstandingDebts?.summary?.totalOutstanding : parseFloat(checkoutDebtAmount) || 0) +
                                                (posPaymentMethod === 'credit_payment' ? 0 : totals.grandTotal)
                                            )}
                                        </span>
                                    </div>
                                </div>
                                <div className="bg-white rounded-lg p-2 mt-2">
                                    <div className="flex justify-between items-center text-[11px]">
                                        <span className="text-slate-500">Updated Outstanding Balance</span>
                                        <span className="font-semibold text-slate-700">
                                            {fmt(
                                                (outstandingDebts?.summary?.totalOutstanding || 0) -
                                                (settleDebtOption === 'full' ? outstandingDebts?.summary?.totalOutstanding : parseFloat(checkoutDebtAmount) || 0) +
                                                (posPaymentMethod === 'credit_payment' ? totals.grandTotal : 0)
                                            )}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex gap-3 pt-3 border-t">
                        <Button
                            variant="outline"
                            className="flex-1 py-2.5"
                            onClick={() => setIsCalculatorModalOpen(false)}
                        >
                            Cancel
                        </Button>
                        {cart.length === 0 && returnItems.length > 0 ? (
                            <Button
                                variant="primary"
                                className="flex-1 py-2.5 bg-orange-600 hover:bg-orange-700 text-white"
                                disabled={(!customerId && !customerSearch.trim() && !customerPhone.trim()) || isProcessingReturn}
                                onClick={handleProcessStandaloneReturn}
                            >
                                {isProcessingReturn ? 'Processing Return...' : 'Confirm & Complete Return'}
                            </Button>
                        ) : (
                        <Button
                            variant="primary"
                            className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white"
                            disabled={
                                (!customerId && !customerSearch.trim() && !customerPhone.trim()) ||
                                (posPaymentMethod === 'cash' && totals.netPayable > 0 && (!calculatorCashReceived || (parseFloat(calculatorCashReceived) || 0) < totals.netPayable)) ||
                                (posPaymentMethod === 'cheque' && !posChequeNumber.trim()) ||
                                (['sms', 'both'].includes(receiptDelivery) && !isValidSmsPhone(checkoutSmsPhone)) ||
                                (settleDebtOption === 'partial' && (!checkoutDebtAmount || parseFloat(checkoutDebtAmount) <= 0)) ||
                                (settleDebtOption === 'partial' && parseFloat(checkoutDebtAmount) > (outstandingDebts?.summary?.totalOutstanding || 0)) ||
                                createOrder.isPending
                            }
                            onClick={async () => {
                                setIsCalculatorModalOpen(false);
                                await handleCheckout(false, {
                                    method: posPaymentMethod,
                                    cashReceived: posPaymentMethod === 'cash' ? (parseFloat(calculatorCashReceived) || 0) : totals.netPayable,
                                    changeReturned: posPaymentMethod === 'cash' ? Math.max(0, (parseFloat(calculatorCashReceived) || 0) - totals.netPayable) : 0,
                                    transactionReference: posTransactionRef || undefined,
                                    bankName: posBankName || undefined,
                                    chequeNumber: posChequeNumber || undefined,
                                    chequeDate: posChequeDate || undefined,
                                    bankAccountId: posBankAccountId || undefined,
                                    receiptDelivery,
                                    smsPhone: checkoutSmsPhone.trim() || undefined,
                                });
                            }}
                        >
                            {createOrder.isPending
                                ? 'Processing...'
                                : receiptDelivery === 'sms'
                                ? 'Complete & Send SMS'
                                : receiptDelivery === 'both'
                                ? 'Complete, Print & SMS'
                                : 'Complete & Print Bill'}
                        </Button>
                        )}
                    </div>
                </div>
            </Modal>

            {/* Outstanding Debts Modal */}
            <Modal
                isOpen={isOutstandingDebtsModalOpen}
                onClose={() => setIsOutstandingDebtsModalOpen(false)}
                title="Customer Outstanding Debts"
                size="lg"
            >
                {outstandingDebts ? (
                    <div className="p-6 space-y-4">
                        {/* Customer Info */}
                        <div className="bg-gray-50 rounded-lg p-3 flex items-center justify-between">
                            <div>
                                <p className="font-semibold text-gray-800">{outstandingDebts.customer.name}</p>
                                <p className="text-xs text-gray-500">{outstandingDebts.customer.code} • {outstandingDebts.customer.phone}</p>
                            </div>
                            <div className="text-right">
                                <p className="text-xs text-gray-500">Total Outstanding</p>
                                <p className="text-lg font-bold text-red-600">{fmt(outstandingDebts.summary.totalOutstanding)}</p>
                            </div>
                        </div>

                        {/* Invoice Table */}
                        <div className="border rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-gray-100">
                                    <tr>
                                        <th className="px-3 py-2 text-left text-xs font-semibold text-gray-600">Invoice</th>
                                        <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Original</th>
                                        <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Paid</th>
                                        <th className="px-3 py-2 text-right text-xs font-semibold text-gray-600">Balance</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {outstandingDebts.invoices.map((inv) => (
                                        <tr key={inv.id} className="border-t">
                                            <td className="px-3 py-2">
                                                <p className="font-medium text-gray-800">{inv.invoiceNumber}</p>
                                                <p className="text-[10px] text-gray-500">{new Date(inv.invoiceDate).toLocaleDateString()}</p>
                                            </td>
                                            <td className="px-3 py-2 text-right">{fmt(inv.grandTotal)}</td>
                                            <td className="px-3 py-2 text-right text-green-600">{fmt(inv.amountPaid)}</td>
                                            <td className="px-3 py-2 text-right font-semibold text-red-600">{fmt(inv.balanceDue)}</td>
                                        </tr>
                                    ))}
                                    <tr className="bg-gray-50 font-semibold">
                                        <td className="px-3 py-2">Total</td>
                                        <td className="px-3 py-2 text-right">{fmt(outstandingDebts.summary.totalOriginal)}</td>
                                        <td className="px-3 py-2 text-right text-green-600">{fmt(outstandingDebts.summary.totalPaid)}</td>
                                        <td className="px-3 py-2 text-right text-red-600">{fmt(outstandingDebts.summary.totalOutstanding)}</td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>

                        {/* Payment Options */}
                        <div className="grid grid-cols-2 gap-3">
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setIsOutstandingDebtsModalOpen(false);
                                    setIsDebtPaymentModalOpen(true);
                                    setDebtPaymentAmount(outstandingDebts.summary.totalOutstanding.toString());
                                }}
                            >
                                Make Full Payment
                            </Button>
                            <Button
                                variant="outline"
                                onClick={() => {
                                    setIsOutstandingDebtsModalOpen(false);
                                    setIsDebtPaymentModalOpen(true);
                                    setDebtPaymentAmount('');
                                }}
                            >
                                Make Partial Payment
                            </Button>
                        </div>

                        {/* Recent Payments */}
                        {outstandingDebts.recentPayments.length > 0 && (
                            <div>
                                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-2">Recent Payments</p>
                                <div className="space-y-2 max-h-32 overflow-y-auto">
                                    {outstandingDebts.recentPayments.map((pay) => (
                                        <div key={pay.id} className="bg-gray-50 rounded-lg p-2 flex items-center justify-between text-xs">
                                            <div>
                                                <p className="font-medium text-gray-800">{pay.paymentNumber}</p>
                                                <p className="text-[10px] text-gray-500">{new Date(pay.paymentDate).toLocaleDateString()} • {pay.method}</p>
                                            </div>
                                            <p className="font-semibold text-green-600">{fmt(pay.amount)}</p>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="p-6 text-center text-gray-500">Loading...</div>
                )}
            </Modal>

            {/* Debt Payment Modal */}
            <Modal
                isOpen={isDebtPaymentModalOpen}
                onClose={() => setIsDebtPaymentModalOpen(false)}
                title="Settle Outstanding Debt"
                size="md"
            >
                <div className="p-6 space-y-4">
                    {outstandingDebts && (
                        <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                            <p className="text-xs text-blue-600">Total Outstanding Balance</p>
                            <p className="text-xl font-bold text-blue-800">{fmt(outstandingDebts.summary.totalOutstanding)}</p>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Payment Amount</label>
                        <input
                            type="number"
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            value={debtPaymentAmount}
                            onChange={(e) => setDebtPaymentAmount(e.target.value)}
                            placeholder="Enter amount..."
                        />
                    </div>

                    <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-2">Payment Method</label>
                        <div className="grid grid-cols-3 gap-2">
                            {['cash', 'card', 'bank_transfer', 'cheque'].map((method) => (
                                <button
                                    key={method}
                                    type="button"
                                    onClick={() => setDebtPaymentMethod(method)}
                                    className={`py-2 px-2 rounded-lg border text-xs font-semibold capitalize ${
                                        debtPaymentMethod === method
                                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                                            : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                                    }`}
                                >
                                    {method.replace('_', ' ')}
                                </button>
                            ))}
                        </div>
                    </div>

                    {debtPaymentMethod === 'bank_transfer' && (
                        <div>
                            <label className="block text-xs font-semibold text-gray-600 mb-1">Bank Account</label>
                            <Select
                                value={debtBankAccountId}
                                onChange={(e) => setDebtBankAccountId(e.target.value)}
                                options={bankAccounts.map(acc => ({ value: acc._id, label: acc.accountName }))}
                                placeholder="Select bank account"
                            />
                        </div>
                    )}

                    {debtPaymentMethod === 'cheque' && (
                        <>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Cheque Number</label>
                                <input
                                    type="text"
                                    className="w-full px-3 py-2 border rounded-lg text-sm"
                                    value={debtChequeNumber}
                                    onChange={(e) => setDebtChequeNumber(e.target.value)}
                                    placeholder="Cheque number..."
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Cheque Date</label>
                                <input
                                    type="date"
                                    className="w-full px-3 py-2 border rounded-lg text-sm"
                                    value={debtChequeDate}
                                    onChange={(e) => setDebtChequeDate(e.target.value)}
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-semibold text-gray-600 mb-1">Bank Name</label>
                                <input
                                    type="text"
                                    className="w-full px-3 py-2 border rounded-lg text-sm"
                                    value={debtBankName}
                                    onChange={(e) => setDebtBankName(e.target.value)}
                                    placeholder="Bank name..."
                                />
                            </div>
                        </>
                    )}

                    <div>
                        <label className="block text-xs font-semibold text-gray-600 mb-1">Transaction Reference (Optional)</label>
                        <input
                            type="text"
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                            value={debtTransactionRef}
                            onChange={(e) => setDebtTransactionRef(e.target.value)}
                            placeholder="Reference number..."
                        />
                    </div>

                    <Button
                        className="w-full"
                        onClick={async () => {
                            if (!debtPaymentAmount || parseFloat(debtPaymentAmount) <= 0) {
                                toast.error('Please enter a valid amount');
                                return;
                            }
                            try {
                                await paymentsApi.recordCustomerDebtPayment({
                                    customerId,
                                    amount: parseFloat(debtPaymentAmount),
                                    method: debtPaymentMethod,
                                    bankAccountId: debtPaymentMethod === 'bank_transfer' ? debtBankAccountId : undefined,
                                    transactionReference: debtTransactionRef || undefined,
                                    bankName: debtPaymentMethod === 'cheque' ? debtBankName : undefined,
                                    chequeNumber: debtPaymentMethod === 'cheque' ? debtChequeNumber : undefined,
                                    chequeDate: debtPaymentMethod === 'cheque' ? debtChequeDate : undefined,
                                });
                                toast.success('Payment recorded successfully');
                                setIsDebtPaymentModalOpen(false);
                                refetchOutstandingDebts();
                                setDebtPaymentAmount('');
                                setDebtTransactionRef('');
                                setDebtBankName('');
                                setDebtChequeNumber('');
                            } catch (error) {
                                toast.error(error.response?.data?.message || 'Failed to record payment');
                            }
                        }}
                    >
                        Record Payment (FIFO Allocation)
                    </Button>
                </div>
            </Modal>


            <style dangerouslySetInnerHTML={{
                __html: `
                .no-scrollbar::-webkit-scrollbar { display: none; }
                .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
            `}} />
        </div>
    );
}