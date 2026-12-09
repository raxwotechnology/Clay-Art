import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, DollarSign, Search, X, Calendar } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import Input from '../components/ui/Input';
import Select from '../components/ui/Select';
import Table from '../components/ui/Table';
import Pagination from '../components/ui/Pagination';
import EmptyState from '../components/ui/EmptyState';
import { useCreditSales, useRecordCreditSalePayment } from '../features/returns/useReturns';
import { invoicesApi } from '../features/invoices/invoicesApi';
import { useQuery } from '@tanstack/react-query';
import toast from 'react-hot-toast';

export default function CreditNotesPage() {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState('credit_sales');
    const [salesFilters, setSalesFilters] = useState({ paymentStatus: '', search: '', startDate: '', endDate: '', page: 1, limit: 15 });

    const { data: creditSalesData, isLoading: isLoadingSales } = useCreditSales(salesFilters);
    const recordPaymentMutation = useRecordCreditSalePayment();

    const sales = creditSalesData?.data || [];

    const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState(null);
    const [paymentAmount, setPaymentAmount] = useState('');
    const [paymentMethod, setPaymentMethod] = useState('cash');

    const { data: bankAccountsData } = useQuery({
        queryKey: ['bank-accounts'],
        queryFn: async () => (await invoicesApi.list({ limit: 100 })).data,
    });
    const bankAccounts = bankAccountsData?.data || [];

    const fmt = (n) => new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 2 }).format(n || 0);
    const fmtDate = (d) => new Date(d).toLocaleDateString('en-LK');

    const handleRecordPayment = async () => {
        if (!paymentAmount || +paymentAmount <= 0) {
            toast.error('Please enter a valid payment amount');
            return;
        }
        if (+paymentAmount > selectedInvoice.balanceDue) {
            toast.error(`Payment cannot exceed balance due (${fmt(selectedInvoice.balanceDue)})`);
            return;
        }

        try {
            await recordPaymentMutation.mutateAsync({
                invoiceId: selectedInvoice._id,
                data: {
                    amount: +paymentAmount,
                    paymentMethod,
                    transactionReference: '',
                    bankAccountId: paymentMethod !== 'cash' ? undefined : undefined,
                },
            });
            setIsPaymentModalOpen(false);
            setPaymentAmount('');
            setSelectedInvoice(null);
        } catch (err) {
            console.error(err);
        }
    };

    const creditSaleColumns = [
        { key: 'invoiceNumber', label: 'Invoice #', render: (r) => <span className="font-mono text-xs">{r.invoiceNumber}</span> },
        { key: 'invoiceDate', label: 'Date', render: (r) => fmtDate(r.invoiceDate) },
        { key: 'customer', label: 'Customer', render: (r) => (
            <div>
                <p className="font-medium text-sm">{r.customerSnapshot?.name}</p>
                <p className="text-xs text-gray-500">{r.customerId?.primaryContact?.phone || '-'}</p>
            </div>
        )},
        { key: 'grandTotal', label: 'Original', render: (r) => fmt(r.grandTotal) },
        { key: 'amountPaid', label: 'Paid', render: (r) => fmt(r.amountPaid) },
        { key: 'balanceDue', label: 'Balance', render: (r) => <span className="font-bold text-red-600">{fmt(r.balanceDue)}</span> },
        { key: 'paymentStatus', label: 'Status', render: (r) => <Badge variant={r.paymentStatus === 'paid' ? 'success' : r.paymentStatus === 'partially_paid' ? 'warning' : 'danger'}>{r.paymentStatus.replace(/_/g, ' ')}</Badge> },
        {
            key: 'actions', label: '', width: '50px', render: (r) => (
                r.paymentStatus !== 'paid' && (
                    <button onClick={() => { setSelectedInvoice(r); setPaymentAmount(r.balanceDue); setIsPaymentModalOpen(true); }}
                        className="p-1.5 hover:bg-green-100 text-green-600 rounded" title="Record Payment">
                        <DollarSign size={16} />
                    </button>
                )
            )
        },
    ];

    return (
        <div>
            <PageHeader title="Credit Payments" description="Manage credit notes and customer credit sales (Naya Potha)" />

            {/* Tabs */}
            <div className="flex gap-2 mb-4">
                <button
                    onClick={() => setActiveTab('credit_sales')}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition ${activeTab === 'credit_sales' ? 'bg-indigo-600 text-white' : 'bg-white border hover:bg-gray-50'}`}
                >
                    <DollarSign size={16} className="inline mr-2" />
                    Credit Sales (Naya Potha)
                </button>
            </div>

            {/* Filters */}
            <Card className="mb-4">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {/* Search */}
                    <div className="relative">
                        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <Input
                            placeholder="Search invoice or customer..."
                            value={salesFilters.search}
                            onChange={(e) => setSalesFilters((f) => ({ ...f, search: e.target.value, page: 1 }))}
                            className="pl-10"
                        />
                        {salesFilters.search && (
                            <button
                                onClick={() => setSalesFilters((f) => ({ ...f, search: '', page: 1 }))}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    {/* Start Date */}
                    <div className="relative">
                        <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <Input
                            type="date"
                            placeholder="Start Date"
                            value={salesFilters.startDate}
                            onChange={(e) => setSalesFilters((f) => ({ ...f, startDate: e.target.value, page: 1 }))}
                            className="pl-10"
                        />
                        {salesFilters.startDate && (
                            <button
                                onClick={() => setSalesFilters((f) => ({ ...f, startDate: '', page: 1 }))}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    {/* End Date */}
                    <div className="relative">
                        <Calendar size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                        <Input
                            type="date"
                            placeholder="End Date"
                            value={salesFilters.endDate}
                            onChange={(e) => setSalesFilters((f) => ({ ...f, endDate: e.target.value, page: 1 }))}
                            className="pl-10"
                        />
                        {salesFilters.endDate && (
                            <button
                                onClick={() => setSalesFilters((f) => ({ ...f, endDate: '', page: 1 }))}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                            >
                                <X size={14} />
                            </button>
                        )}
                    </div>

                    {/* Payment Status */}
                    <Select
                        value={salesFilters.paymentStatus}
                        onChange={(e) => setSalesFilters((f) => ({ ...f, paymentStatus: e.target.value, page: 1 }))}
                        options={[
                            { value: '', label: 'All Statuses' },
                            { value: 'unpaid', label: 'Unpaid' },
                            { value: 'partially_paid', label: 'Partially Paid' },
                            { value: 'paid', label: 'Paid' },
                            { value: 'overdue', label: 'Overdue' },
                        ]}
                    />
                </div>

                {/* Clear All Filters */}
                {(salesFilters.search || salesFilters.startDate || salesFilters.endDate || salesFilters.paymentStatus) && (
                    <div className="mt-3 pt-3 border-t">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSalesFilters({ paymentStatus: '', search: '', startDate: '', endDate: '', page: 1, limit: 15 })}
                        >
                            <X size={14} className="mr-2" />
                            Clear All Filters
                        </Button>
                    </div>
                )}
            </Card>

            <Card>
                {isLoadingSales ? (
                    <div className="py-16 text-center text-gray-500">Loading...</div>
                ) : sales.length === 0 ? (
                    <EmptyState icon={DollarSign} title="No credit sales" description="No customer credit sales recorded yet" />
                ) : (
                    <>
                        <Table columns={creditSaleColumns} data={sales} onRowClick={(r) => navigate(`/invoices/${r._id}`)} />
                        <Pagination page={salesFilters.page} totalPages={creditSalesData?.totalPages || 1} total={creditSalesData?.total || 0}
                            onPageChange={(p) => setSalesFilters((f) => ({ ...f, page: p }))} />
                    </>
                )}
            </Card>

            {/* Payment Modal */}
            <Modal isOpen={isPaymentModalOpen} onClose={() => setIsPaymentModalOpen(false)} title="Record Payment" size="md">
                <div className="p-6 space-y-4">
                    {selectedInvoice && (
                        <div className="bg-gray-50 p-3 rounded-lg space-y-2">
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">Invoice:</span>
                                <span className="font-medium">{selectedInvoice.invoiceNumber}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">Customer:</span>
                                <span className="font-medium">{selectedInvoice.customerSnapshot?.name}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-gray-600">Balance Due:</span>
                                <span className="font-bold text-red-600">{fmt(selectedInvoice.balanceDue)}</span>
                            </div>
                        </div>
                    )}

                    <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Payment Amount (LKR)</label>
                        <Input type="number" step="0.01" min="0" max={selectedInvoice?.balanceDue}
                            value={paymentAmount} onChange={(e) => setPaymentAmount(e.target.value)} />
                    </div>

                    <div>
                        <label className="block text-xs font-medium text-gray-700 mb-1">Payment Method</label>
                        <Select
                            value={paymentMethod}
                            onChange={(e) => setPaymentMethod(e.target.value)}
                            options={[
                                { value: 'cash', label: 'Cash' },
                                { value: 'card', label: 'Card' },
                                { value: 'bank_transfer', label: 'Bank Transfer' },
                                { value: 'cheque', label: 'Cheque' },
                            ]}
                        />
                    </div>
                </div>
                <div className="flex justify-end gap-2 px-6 py-4 border-t bg-gray-50">
                    <Button variant="outline" onClick={() => setIsPaymentModalOpen(false)}>Cancel</Button>
                    <Button variant="primary" onClick={handleRecordPayment} loading={recordPaymentMutation.isPending}>
                        Record Payment
                    </Button>
                </div>
            </Modal>
        </div>
    );
}