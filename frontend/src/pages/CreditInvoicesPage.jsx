import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    Plus, Search, CreditCard, Printer, Receipt, History, Trash2,
    CheckCircle2, AlertCircle, Clock, DollarSign, UserPlus, X
} from 'lucide-react';
import toast from 'react-hot-toast';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import KpiCard from '../components/ui/KpiCard';
import { invoicesApi } from '../features/invoices/invoicesApi';
import { customersApi } from '../features/customers/customersApi';
import { productsApi } from '../features/products/productsApi';
import { paymentsApi } from '../features/payments/paymentsApi';
import api from '../api/axios';

const fmt = (n) =>
    new Intl.NumberFormat('en-LK', {
        style: 'currency',
        currency: 'LKR',
        minimumFractionDigits: 2,
    }).format(n || 0);

const fmtDate = (d) =>
    d ? new Date(d).toLocaleDateString('en-LK', { year: 'numeric', month: 'short', day: 'numeric' }) : '—';

const STATUS_BADGE = {
    unpaid: 'warning',
    partially_paid: 'info',
    overdue: 'danger',
    paid: 'success',
    cancelled: 'default',
};

export default function CreditInvoicesPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('all');

    // Create Credit Invoice modal
    const [isCreateOpen, setIsCreateOpen] = useState(false);
    const [customerId, setCustomerId] = useState('');
    const [customerNameInput, setCustomerNameInput] = useState('');
    const [customerPhoneInput, setCustomerPhoneInput] = useState('');
    const [creditDays, setCreditDays] = useState(30);
    const [notes, setNotes] = useState('');
    const [otherCharges, setOtherCharges] = useState('');
    const [initialPaid, setInitialPaid] = useState('');
    const [initialMethod, setInitialMethod] = useState('cash');
    const [items, setItems] = useState([
        { productId: '', productName: '', productCode: '', quantity: 1, unitPrice: 0, discountPercent: 0, unitOfMeasure: 'pc' },
    ]);

    // Partial Payment Modal
    const [payInvoice, setPayInvoice] = useState(null);
    const [payAmount, setPayAmount] = useState('');
    const [payMethod, setPayMethod] = useState('cash');
    const [payRef, setPayRef] = useState('');
    const [payBankName, setPayBankName] = useState('');
    const [payChequeNumber, setPayChequeNumber] = useState('');
    const [payChequeDate, setPayChequeDate] = useState(new Date().toISOString().split('T')[0]);
    const [payBankAccountId, setPayBankAccountId] = useState('');
    const [payNotes, setPayNotes] = useState('');

    // Payment History Modal
    const [historyInvoice, setHistoryInvoice] = useState(null);

    // Queries
    const { data: invoicesRes, isLoading } = useQuery({
        queryKey: ['credit-invoices'],
        queryFn: () => invoicesApi.list({ limit: 300, sortBy: 'invoiceDate', sortOrder: 'desc' }),
    });
    const { data: customersRes } = useQuery({
        queryKey: ['customers', 'active'],
        queryFn: () => customersApi.list({ status: 'active', limit: 500 }),
    });
    const { data: productsRes } = useQuery({
        queryKey: ['products', 'active'],
        queryFn: () => productsApi.list({ status: 'active', limit: 500 }),
    });
    const { data: bankAccountsRes } = useQuery({
        queryKey: ['bank-accounts'],
        queryFn: async () => (await api.get('/bank-accounts')).data,
    });
    const { data: historyPaymentsRes, isLoading: isLoadingHistory } = useQuery({
        queryKey: ['invoice-payments', historyInvoice?._id],
        queryFn: () => paymentsApi.list({ documentId: historyInvoice._id, limit: 100 }),
        enabled: !!historyInvoice?._id,
    });

    const customers = customersRes?.data || [];
    const products = productsRes?.data || [];
    const bankAccounts = bankAccountsRes?.data || [];

    // Filter to Credit Invoices (paymentTerms.type === 'credit' OR unpaid/partially_paid/overdue)
    const allCreditInvoices = useMemo(() => {
        const list = invoicesRes?.data || [];
        return list.filter(
            (inv) =>
                inv.paymentTerms?.type === 'credit' ||
                ['unpaid', 'partially_paid', 'overdue'].includes(inv.paymentStatus)
        );
    }, [invoicesRes]);

    const filteredInvoices = useMemo(() => {
        return allCreditInvoices.filter((inv) => {
            if (statusFilter !== 'all' && inv.paymentStatus !== statusFilter) return false;
            if (search.trim()) {
                const q = search.toLowerCase();
                const matchNum = inv.invoiceNumber?.toLowerCase().includes(q);
                const matchName =
                    inv.customerSnapshot?.name?.toLowerCase().includes(q) ||
                    inv.customerId?.displayName?.toLowerCase().includes(q);
                const matchPhone = inv.customerSnapshot?.phone?.includes(q);
                if (!matchNum && !matchName && !matchPhone) return false;
            }
            return true;
        });
    }, [allCreditInvoices, statusFilter, search]);

    const kpis = useMemo(() => {
        return allCreditInvoices.reduce(
            (acc, inv) => {
                acc.totalBilled += inv.grandTotal || 0;
                acc.totalCollected += inv.amountPaid || 0;
                acc.totalBalance += inv.balanceDue || 0;
                if (inv.paymentStatus === 'overdue') acc.overdue += inv.balanceDue || 0;
                return acc;
            },
            { totalBilled: 0, totalCollected: 0, totalBalance: 0, overdue: 0 }
        );
    }, [allCreditInvoices]);

    const customerSuggestions = useMemo(() => {
        if (!customerNameInput.trim() || customerId) return [];
        const q = customerNameInput.toLowerCase();
        return customers
            .filter(
                (c) =>
                    c.displayName?.toLowerCase().includes(q) ||
                    c.primaryContact?.phone?.includes(q) ||
                    c.customerCode?.toLowerCase().includes(q)
            )
            .slice(0, 6);
    }, [customerNameInput, customers, customerId]);

    const draftTotals = useMemo(() => {
        const sub = items.reduce((s, it) => {
            const lineSub = (+it.quantity || 0) * (+it.unitPrice || 0);
            const disc = lineSub * ((+it.discountPercent || 0) / 100);
            return s + Math.max(0, lineSub - disc);
        }, 0);
        const extra = Math.max(0, +otherCharges || 0);
        return {
            subtotal: +sub.toFixed(2),
            otherCharges: +extra.toFixed(2),
            grandTotal: +(sub + extra).toFixed(2),
        };
    }, [items, otherCharges]);

    // Create Credit Invoice Mutation
    const createCreditInvoiceMutation = useMutation({
        mutationFn: async () => {
            const validItems = items.filter((i) => i.productId && +i.quantity > 0);
            if (validItems.length === 0) throw new Error('Add at least one valid product');

            let finalCustomerId = customerId;
            if (!finalCustomerId) {
                const name = customerNameInput.trim();
                const phone = customerPhoneInput.trim();
                if (!name && !phone) throw new Error('Enter a customer name or phone number');

                const matched = phone
                    ? customers.find(
                          (c) =>
                              c.primaryContact?.phone &&
                              c.primaryContact.phone.replace(/[\s\-()]/g, '') === phone.replace(/[\s\-()]/g, '')
                      )
                    : null;

                if (matched) {
                    finalCustomerId = matched._id;
                } else {
                    const autoName = name || `Customer (${phone})`;
                    const createdCust = await customersApi.create({
                        displayName: autoName,
                        primaryContact: { name: autoName, phone: phone || undefined },
                        customerType: 'individual',
                        paymentTerms: { type: 'credit', creditDays: +creditDays || 30 },
                        creditLimit: 1000000,
                        status: 'active',
                    });
                    finalCustomerId = createdCust.data._id;
                }
            }

            const due = new Date();
            due.setDate(due.getDate() + (+creditDays || 30));

            const invRes = await invoicesApi.create({
                customerId: finalCustomerId,
                invoiceDate: new Date().toISOString(),
                dueDate: due.toISOString(),
                paymentTerms: { type: 'credit', creditDays: +creditDays || 30 },
                otherCharges: +otherCharges || 0,
                notes: notes.trim() || undefined,
                sendSms: true,
                smsPhone: customerPhoneInput.trim() || undefined,
                frontendBaseUrl: window.location.origin,
                items: validItems.map((i) => ({
                    productId: i.productId,
                    productCode: i.productCode,
                    productName: i.productName,
                    quantity: +i.quantity,
                    unitOfMeasure: i.unitOfMeasure,
                    unitPrice: +i.unitPrice,
                    discountPercent: +i.discountPercent || 0,
                })),
            });

            const createdInvoice = invRes.data;
            let createdPayment = null;
            let paySmsResult = null;

            const initAmt = +initialPaid || 0;
            if (initAmt > 0) {
                if (initAmt > createdInvoice.grandTotal) {
                    throw new Error('Initial payment cannot exceed invoice total');
                }
                const payRes = await paymentsApi.create({
                    direction: 'received',
                    customerId: finalCustomerId,
                    amount: initAmt,
                    method: initialMethod,
                    sendSms: true,
                    smsPhone: customerPhoneInput.trim() || undefined,
                    frontendBaseUrl: window.location.origin,
                    allocations: [
                        {
                            documentType: 'invoice',
                            documentId: createdInvoice._id,
                            amount: initAmt,
                        },
                    ],
                    notes: `Initial partial payment for ${createdInvoice.invoiceNumber}`,
                });
                createdPayment = payRes.data;
                paySmsResult = payRes.smsResult;
            }

            return { invoice: createdInvoice, payment: createdPayment, invSmsResult: invRes.smsResult, paySmsResult };
        },
        onSuccess: ({ invoice, payment, invSmsResult, paySmsResult }) => {
            queryClient.invalidateQueries({ queryKey: ['credit-invoices'] });
            queryClient.invalidateQueries({ queryKey: ['invoices'] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            queryClient.invalidateQueries({ queryKey: ['payments'] });
            toast.success(`Credit Invoice ${invoice.invoiceNumber} created!`);
            const smsRes = paySmsResult || invSmsResult;
            if (smsRes?.success) {
                toast.success(`SMS bill & link sent to ${smsRes.recipient}`);
            } else if (smsRes && !smsRes.skipped && !smsRes.success) {
                toast.error(`SMS failed: ${smsRes.message}`);
            }
            setIsCreateOpen(false);
            resetCreateForm();
            if (payment?._id) {
                navigate(`/payments/${payment._id}/receipt`);
            }
        },
        onError: (err) => {
            toast.error(err.response?.data?.message || err.message || 'Failed to create credit invoice');
        },
    });

    // Record Partial Payment Mutation
    const partialPayMutation = useMutation({
        mutationFn: async () => {
            const amt = +payAmount;
            if (!amt || amt <= 0) throw new Error('Enter a valid payment amount');
            if (amt > (payInvoice?.balanceDue || 0) + 0.01) {
                throw new Error(`Amount cannot exceed balance due (${fmt(payInvoice.balanceDue)})`);
            }
            const res = await paymentsApi.create({
                direction: 'received',
                customerId: payInvoice.customerId?._id || payInvoice.customerId,
                amount: amt,
                method: payMethod,
                transactionReference: payRef.trim() || undefined,
                bankName: payBankName.trim() || undefined,
                chequeNumber: payChequeNumber.trim() || undefined,
                chequeDate: payMethod === 'cheque' ? payChequeDate : undefined,
                bankAccountId: payBankAccountId || undefined,
                sendSms: true,
                smsPhone: payInvoice.customerSnapshot?.phone || undefined,
                frontendBaseUrl: window.location.origin,
                allocations: [
                    {
                        documentType: 'invoice',
                        documentId: payInvoice._id,
                        amount: amt,
                    },
                ],
                notes: payNotes.trim() || `Partial payment for ${payInvoice.invoiceNumber}`,
            });
            return res;
        },
        onSuccess: (res) => {
            const payment = res.data;
            queryClient.invalidateQueries({ queryKey: ['credit-invoices'] });
            queryClient.invalidateQueries({ queryKey: ['invoices'] });
            queryClient.invalidateQueries({ queryKey: ['payments'] });
            queryClient.invalidateQueries({ queryKey: ['customers'] });
            toast.success(`Payment ${payment.paymentNumber} recorded!`);
            if (res.smsResult?.success) {
                toast.success(`Payment SMS & bill link sent to ${res.smsResult.recipient}`);
            } else if (res.smsResult && !res.smsResult.skipped && !res.smsResult.success) {
                toast.error(`SMS failed: ${res.smsResult.message}`);
            }
            setPayInvoice(null);
            navigate(`/payments/${payment._id}/receipt`);
        },
        onError: (err) => {
            toast.error(err.response?.data?.message || err.message || 'Payment failed');
        },
    });

    const resetCreateForm = () => {
        setCustomerId('');
        setCustomerNameInput('');
        setCustomerPhoneInput('');
        setCreditDays(30);
        setNotes('');
        setOtherCharges('');
        setInitialPaid('');
        setInitialMethod('cash');
        setItems([{ productId: '', productName: '', productCode: '', quantity: 1, unitPrice: 0, discountPercent: 0, unitOfMeasure: 'pc' }]);
    };

    const updateLine = (idx, field, value) => {
        setItems((prev) =>
            prev.map((row, i) => {
                if (i !== idx) return row;
                if (field === 'productId') {
                    const p = products.find((x) => x._id === value);
                    return p
                        ? {
                              ...row,
                              productId: p._id,
                              productName: p.name,
                              productCode: p.productCode,
                              unitPrice: p.basePrice || 0,
                              unitOfMeasure: p.unitOfMeasure || 'pc',
                          }
                        : { ...row, productId: '' };
                }
                return { ...row, [field]: value };
            })
        );
    };

    const openPayModal = (inv) => {
        setPayInvoice(inv);
        setPayAmount(String(inv.balanceDue || ''));
        setPayMethod('cash');
        setPayRef('');
        setPayBankName('');
        setPayChequeNumber('');
        setPayBankAccountId('');
        setPayNotes('');
    };

    return (
        <div className="space-y-6">
            <PageHeader
                title="Credit Invoices & Partial Payments"
                description="Create credit invoices, record partial payments, and print official payment receipts"
                actions={
                    <Button variant="primary" onClick={() => setIsCreateOpen(true)}>
                        <Plus size={16} className="mr-1.5" /> New Credit Invoice
                    </Button>
                }
            />

            {/* KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard label="Total Credit Billed" value={fmt(kpis.totalBilled)} subtext={`${allCreditInvoices.length} invoices`} />
                <KpiCard label="Total Collected" value={fmt(kpis.totalCollected)} />
                <KpiCard label="Outstanding Balance" value={fmt(kpis.totalBalance)} />
                <KpiCard label="Overdue Amount" value={fmt(kpis.overdue)} />
            </div>

            {/* Filters */}
            <Card className="p-4">
                <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
                    <div className="relative flex-1 max-w-md">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={17} />
                        <input
                            type="text"
                            placeholder="Search invoice #, customer name or phone..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="w-full pl-9 pr-3 py-2 border border-gray-200 rounded-lg text-sm outline-none focus:ring-2 focus:ring-indigo-500"
                        />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                        {[
                            { key: 'all', label: 'All' },
                            { key: 'unpaid', label: 'Unpaid' },
                            { key: 'partially_paid', label: 'Partial' },
                            { key: 'overdue', label: 'Overdue' },
                            { key: 'paid', label: 'Paid' },
                        ].map((tab) => (
                            <button
                                key={tab.key}
                                type="button"
                                onClick={() => setStatusFilter(tab.key)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                                    statusFilter === tab.key
                                        ? 'bg-indigo-600 text-white'
                                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                                }`}
                            >
                                {tab.label}
                            </button>
                        ))}
                    </div>
                </div>
            </Card>

            {/* Table */}
            <Card className="overflow-hidden">
                {isLoading ? (
                    <div className="py-16 text-center text-gray-500">Loading credit invoices...</div>
                ) : filteredInvoices.length === 0 ? (
                    <div className="py-16 text-center text-gray-500">No credit invoices found.</div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                                <tr>
                                    <th className="px-4 py-3 text-left">Invoice #</th>
                                    <th className="px-4 py-3 text-left">Customer</th>
                                    <th className="px-4 py-3 text-left">Date / Due</th>
                                    <th className="px-4 py-3 text-right">Total</th>
                                    <th className="px-4 py-3 text-right">Paid</th>
                                    <th className="px-4 py-3 text-right">Balance Due</th>
                                    <th className="px-4 py-3 text-center">Status</th>
                                    <th className="px-4 py-3 text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {filteredInvoices.map((inv) => (
                                    <tr key={inv._id} className="hover:bg-gray-50/70">
                                        <td className="px-4 py-3 font-mono font-bold text-indigo-600">
                                            <button onClick={() => navigate(`/invoices/${inv._id}`)} className="hover:underline">
                                                {inv.invoiceNumber}
                                            </button>
                                        </td>
                                        <td className="px-4 py-3">
                                            <p className="font-semibold text-gray-900">
                                                {inv.customerSnapshot?.name || inv.customerId?.displayName}
                                            </p>
                                            {inv.customerSnapshot?.phone && (
                                                <p className="text-xs text-gray-500">{inv.customerSnapshot.phone}</p>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-xs text-gray-600">
                                            <p>{fmtDate(inv.invoiceDate)}</p>
                                            {inv.dueDate && <p className="text-gray-400">Due: {fmtDate(inv.dueDate)}</p>}
                                        </td>
                                        <td className="px-4 py-3 text-right font-semibold">{fmt(inv.grandTotal)}</td>
                                        <td className="px-4 py-3 text-right text-emerald-700 font-semibold">{fmt(inv.amountPaid)}</td>
                                        <td className="px-4 py-3 text-right font-black text-gray-900">{fmt(inv.balanceDue)}</td>
                                        <td className="px-4 py-3 text-center">
                                            <Badge variant={STATUS_BADGE[inv.paymentStatus] || 'default'}>
                                                {inv.paymentStatus?.replace('_', ' ')}
                                            </Badge>
                                        </td>
                                        <td className="px-4 py-3 text-right">
                                            <div className="flex items-center justify-end gap-1.5">
                                                {inv.balanceDue > 0 && (
                                                    <Button size="sm" variant="primary" onClick={() => openPayModal(inv)}>
                                                        <DollarSign size={13} className="mr-1" /> Pay
                                                    </Button>
                                                )}
                                                <Button size="sm" variant="outline" onClick={() => setHistoryInvoice(inv)} title="Payment History & Receipts">
                                                    <History size={13} className="mr-1" /> Receipts
                                                </Button>
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {/* ── CREATE CREDIT INVOICE MODAL ── */}
            <Modal isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)} title="Create Credit Invoice" size="lg">
                <div className="p-6 space-y-5 max-h-[82vh] overflow-y-auto">
                    {/* Customer Type-to-Add */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                        <p className="text-xs font-bold uppercase tracking-wider text-gray-600 flex items-center gap-1.5">
                            <UserPlus size={14} className="text-indigo-600" /> Customer (Type to Auto-Add or Select Existing)
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div className="relative sm:col-span-1">
                                <label className="block text-xs font-medium text-gray-700 mb-1">Customer Name *</label>
                                <input
                                    type="text"
                                    placeholder="Type customer name..."
                                    value={customerId ? customers.find((c) => c._id === customerId)?.displayName || customerNameInput : customerNameInput}
                                    onChange={(e) => {
                                        setCustomerNameInput(e.target.value);
                                        setCustomerId('');
                                    }}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                                {(customerId || customerNameInput) && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setCustomerId('');
                                            setCustomerNameInput('');
                                            setCustomerPhoneInput('');
                                        }}
                                        className="absolute right-2 top-[30px] text-gray-400 hover:text-gray-600"
                                    >
                                        <X size={14} />
                                    </button>
                                )}
                                {customerSuggestions.length > 0 && (
                                    <div className="absolute top-full left-0 right-0 z-50 mt-1 bg-white border rounded-xl shadow-xl overflow-hidden">
                                        {customerSuggestions.map((c) => (
                                            <button
                                                key={c._id}
                                                type="button"
                                                onClick={() => {
                                                    setCustomerId(c._id);
                                                    setCustomerNameInput(c.displayName);
                                                    setCustomerPhoneInput(c.primaryContact?.phone || '');
                                                }}
                                                className="w-full text-left px-3 py-2 text-xs hover:bg-indigo-50 border-b last:border-0"
                                            >
                                                <p className="font-bold text-gray-800">{c.displayName}</p>
                                                <p className="text-gray-500">{c.primaryContact?.phone || c.customerCode}</p>
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Phone Number</label>
                                <input
                                    type="tel"
                                    placeholder="07X XXX XXXX"
                                    value={customerPhoneInput}
                                    onChange={(e) => setCustomerPhoneInput(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-medium text-gray-700 mb-1">Credit Days</label>
                                <input
                                    type="number"
                                    min="1"
                                    value={creditDays}
                                    onChange={(e) => setCreditDays(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                            </div>
                        </div>
                    </div>

                    {/* Items */}
                    <div className="space-y-2">
                        <div className="flex items-center justify-between">
                            <label className="text-xs font-bold uppercase tracking-wider text-gray-600">Invoice Items</label>
                            <Button
                                size="sm"
                                variant="outline"
                                onClick={() =>
                                    setItems((prev) => [
                                        ...prev,
                                        { productId: '', productName: '', productCode: '', quantity: 1, unitPrice: 0, discountPercent: 0, unitOfMeasure: 'pc' },
                                    ])
                                }
                            >
                                <Plus size={13} className="mr-1" /> Add Item
                            </Button>
                        </div>

                        {items.map((row, idx) => (
                            <div key={idx} className="grid grid-cols-12 gap-2 items-center bg-gray-50 p-2.5 rounded-xl border">
                                <div className="col-span-5">
                                    <select
                                        value={row.productId}
                                        onChange={(e) => updateLine(idx, 'productId', e.target.value)}
                                        className="w-full px-2.5 py-2 border rounded-lg text-xs bg-white"
                                    >
                                        <option value="">Select Product...</option>
                                        {products.map((p) => (
                                            <option key={p._id} value={p._id}>
                                                {p.name} ({p.productCode})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                                <div className="col-span-2">
                                    <input
                                        type="number"
                                        min="0.01"
                                        step="any"
                                        placeholder="Qty"
                                        value={row.quantity}
                                        onChange={(e) => updateLine(idx, 'quantity', e.target.value)}
                                        className="w-full px-2 py-2 border rounded-lg text-xs bg-white text-right"
                                    />
                                </div>
                                <div className="col-span-2">
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        placeholder="Price"
                                        value={row.unitPrice}
                                        onChange={(e) => updateLine(idx, 'unitPrice', e.target.value)}
                                        className="w-full px-2 py-2 border rounded-lg text-xs bg-white text-right"
                                    />
                                </div>
                                <div className="col-span-2">
                                    <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        placeholder="Disc%"
                                        value={row.discountPercent}
                                        onChange={(e) => updateLine(idx, 'discountPercent', e.target.value)}
                                        className="w-full px-2 py-2 border rounded-lg text-xs bg-white text-right"
                                    />
                                </div>
                                <div className="col-span-1 text-right">
                                    {items.length > 1 && (
                                        <button
                                            type="button"
                                            onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                                            className="text-red-500 hover:text-red-700 p-1"
                                        >
                                            <Trash2 size={14} />
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Additional Charges, Initial Partial Payment & Totals */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t">
                        <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Additional Charges (LKR)</label>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="0.00"
                                value={otherCharges}
                                onChange={(e) => setOtherCharges(e.target.value)}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Initial Partial Payment (Optional)</label>
                            <input
                                type="number"
                                min="0"
                                step="0.01"
                                placeholder="0.00"
                                value={initialPaid}
                                onChange={(e) => setInitialPaid(e.target.value)}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-medium text-gray-700 mb-1">Initial Payment Method</label>
                            <select
                                value={initialMethod}
                                onChange={(e) => setInitialMethod(e.target.value)}
                                className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                            >
                                <option value="cash">Cash</option>
                                <option value="card">Card</option>
                                <option value="bank_transfer">Bank Transfer</option>
                            </select>
                        </div>
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Notes</label>
                        <input
                            type="text"
                            placeholder="Optional remarks..."
                            value={notes}
                            onChange={(e) => setNotes(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        />
                    </div>

                    <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-bold uppercase text-indigo-700">Credit Invoice Total</p>
                            <p className="text-xs text-gray-600 mt-0.5">
                                Balance Due after initial payment: {fmt(Math.max(0, draftTotals.grandTotal - (+initialPaid || 0)))}
                            </p>
                        </div>
                        <p className="text-2xl font-black text-indigo-950">{fmt(draftTotals.grandTotal)}</p>
                    </div>

                    <div className="flex justify-end gap-2 pt-2 border-t">
                        <Button variant="outline" onClick={() => setIsCreateOpen(false)}>Cancel</Button>
                        <Button
                            variant="primary"
                            loading={createCreditInvoiceMutation.isPending}
                            onClick={() => createCreditInvoiceMutation.mutate()}
                        >
                            Create Credit Invoice
                        </Button>
                    </div>
                </div>
            </Modal>

            {/* ── PARTIAL PAYMENT MODAL ── */}
            <Modal
                isOpen={!!payInvoice}
                onClose={() => setPayInvoice(null)}
                title={`Record Partial Payment — ${payInvoice?.invoiceNumber || ''}`}
                size="md"
            >
                {payInvoice && (
                    <div className="p-6 space-y-4">
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-sm">
                            <div className="flex justify-between">
                                <span className="text-gray-500">Customer</span>
                                <span className="font-bold text-gray-900">{payInvoice.customerSnapshot?.name}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Invoice Total</span>
                                <span className="font-semibold">{fmt(payInvoice.grandTotal)}</span>
                            </div>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Already Paid</span>
                                <span className="font-semibold text-emerald-700">{fmt(payInvoice.amountPaid)}</span>
                            </div>
                            <div className="flex justify-between pt-2 border-t">
                                <span className="font-bold text-gray-700">Remaining Balance</span>
                                <span className="font-black text-indigo-700 text-base">{fmt(payInvoice.balanceDue)}</span>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-semibold text-gray-700 mb-1">Payment Amount (LKR) *</label>
                            <input
                                type="number"
                                step="0.01"
                                min="0.01"
                                max={payInvoice.balanceDue}
                                value={payAmount}
                                onChange={(e) => setPayAmount(e.target.value)}
                                className="w-full px-3 py-2.5 border rounded-xl text-lg font-bold outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                            <div className="flex gap-2 mt-2">
                                {[
                                    { label: '25%', val: +(payInvoice.balanceDue * 0.25).toFixed(2) },
                                    { label: '50%', val: +(payInvoice.balanceDue * 0.5).toFixed(2) },
                                    { label: 'Full Balance', val: payInvoice.balanceDue },
                                ].map((q) => (
                                    <button
                                        key={q.label}
                                        type="button"
                                        onClick={() => setPayAmount(String(q.val))}
                                        className="px-2.5 py-1 text-xs font-semibold bg-indigo-50 text-indigo-700 rounded-lg hover:bg-indigo-100"
                                    >
                                        {q.label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                            <div>
                                <label className="block text-xs font-semibold text-gray-700 mb-1">Payment Method</label>
                                <select
                                    value={payMethod}
                                    onChange={(e) => setPayMethod(e.target.value)}
                                    className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                                >
                                    <option value="cash">Cash</option>
                                    <option value="card">Card</option>
                                    <option value="bank_transfer">Bank Transfer</option>
                                    <option value="cheque">Cheque</option>
                                </select>
                            </div>
                            {bankAccounts.length > 0 && (
                                <div>
                                    <label className="block text-xs font-semibold text-gray-700 mb-1">Deposit Account</label>
                                    <select
                                        value={payBankAccountId}
                                        onChange={(e) => setPayBankAccountId(e.target.value)}
                                        className="w-full px-3 py-2 border rounded-lg text-sm bg-white"
                                    >
                                        <option value="">Default Account</option>
                                        {bankAccounts.map((b) => (
                                            <option key={b._id} value={b._id}>
                                                {b.accountName} ({b.bankName})
                                            </option>
                                        ))}
                                    </select>
                                </div>
                            )}
                        </div>

                        {payMethod === 'cheque' && (
                            <div className="grid grid-cols-3 gap-2">
                                <input
                                    type="text"
                                    placeholder="Cheque #"
                                    value={payChequeNumber}
                                    onChange={(e) => setPayChequeNumber(e.target.value)}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                />
                                <input
                                    type="text"
                                    placeholder="Bank Name"
                                    value={payBankName}
                                    onChange={(e) => setPayBankName(e.target.value)}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                />
                                <input
                                    type="date"
                                    value={payChequeDate}
                                    onChange={(e) => setPayChequeDate(e.target.value)}
                                    className="px-3 py-2 border rounded-lg text-sm"
                                />
                            </div>
                        )}

                        {['card', 'bank_transfer'].includes(payMethod) && (
                            <input
                                type="text"
                                placeholder="Transaction / Slip Reference #"
                                value={payRef}
                                onChange={(e) => setPayRef(e.target.value)}
                                className="w-full px-3 py-2 border rounded-lg text-sm"
                            />
                        )}

                        <input
                            type="text"
                            placeholder="Payment notes (optional)"
                            value={payNotes}
                            onChange={(e) => setPayNotes(e.target.value)}
                            className="w-full px-3 py-2 border rounded-lg text-sm"
                        />

                        <div className="flex justify-end gap-2 pt-3 border-t">
                            <Button variant="outline" onClick={() => setPayInvoice(null)}>Cancel</Button>
                            <Button
                                variant="primary"
                                loading={partialPayMutation.isPending}
                                onClick={() => partialPayMutation.mutate()}
                            >
                                <Receipt size={15} className="mr-1.5" /> Record & Open Receipt
                            </Button>
                        </div>
                    </div>
                )}
            </Modal>

            {/* ── PAYMENT HISTORY & RECEIPTS MODAL ── */}
            <Modal
                isOpen={!!historyInvoice}
                onClose={() => setHistoryInvoice(null)}
                title={`Payment History — ${historyInvoice?.invoiceNumber || ''}`}
                size="md"
            >
                {historyInvoice && (
                    <div className="p-6 space-y-4">
                        <div className="flex justify-between text-sm bg-gray-50 p-3 rounded-xl border">
                            <span>Total: <strong>{fmt(historyInvoice.grandTotal)}</strong></span>
                            <span>Paid: <strong className="text-emerald-700">{fmt(historyInvoice.amountPaid)}</strong></span>
                            <span>Due: <strong className="text-red-600">{fmt(historyInvoice.balanceDue)}</strong></span>
                        </div>

                        {isLoadingHistory ? (
                            <p className="text-center text-gray-500 py-8">Loading payments...</p>
                        ) : (historyPaymentsRes?.data || []).length === 0 ? (
                            <p className="text-center text-gray-500 py-8">No payments recorded yet for this invoice.</p>
                        ) : (
                            <div className="divide-y border rounded-xl overflow-hidden">
                                {(historyPaymentsRes?.data || []).map((p) => (
                                    <div key={p._id} className="p-3 flex items-center justify-between bg-white hover:bg-gray-50">
                                        <div>
                                            <p className="font-mono font-bold text-sm text-gray-900">{p.paymentNumber}</p>
                                            <p className="text-xs text-gray-500">
                                                {fmtDate(p.paymentDate)} • <span className="uppercase">{p.method?.replace('_', ' ')}</span>
                                            </p>
                                        </div>
                                        <div className="flex items-center gap-3">
                                            <span className="font-bold text-emerald-700">{fmt(p.amount)}</span>
                                            <Button
                                                size="sm"
                                                variant="outline"
                                                onClick={() => navigate(`/payments/${p._id}/receipt`)}
                                            >
                                                <Printer size={13} className="mr-1" /> Receipt
                                            </Button>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </Modal>
        </div>
    );
}
