import { useParams, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Printer, CheckCircle2, FileText } from 'lucide-react';
import { paymentsApi } from '../features/payments/paymentsApi';
import { useCompanySettings } from '../features/settings/useSettings';
import Button from '../components/ui/Button';
import defaultLogo from '../images/logo.jpg';

const fmt = (n) =>
    new Intl.NumberFormat('en-LK', {
        style: 'currency',
        currency: 'LKR',
        minimumFractionDigits: 2,
    }).format(n || 0);

const fmtDate = (d) =>
    d
        ? new Date(d).toLocaleDateString('en-LK', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
          })
        : '—';

export default function PaymentReceiptPage() {
    const { id } = useParams();
    const navigate = useNavigate();

    const { data, isLoading } = useQuery({
        queryKey: ['payment', id],
        queryFn: () => paymentsApi.getById(id),
        enabled: !!id,
    });
    const { data: settingsRes } = useCompanySettings();

    const p = data?.data;
    const s = settingsRes?.data || {};
    const company = {
        name: s.companyName || 'New Gunasinghe Hardware',
        address: s.address || '',
        phone: s.phone || '',
        email: s.email || 'gunasinghehardware@gmail.com',
        website: s.website || '',
        taxNumber: s.taxRegistrationNumber || '',
        footer: s.receiptFooterMessage || 'THANK YOU FOR YOUR BUSINESS!',
        logo: s.logoUrl || defaultLogo,
    };

    if (isLoading || !p) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-slate-100">
                <div className="text-gray-500 font-medium">Loading payment receipt...</div>
            </div>
        );
    }

    const allocations = p.allocations || [];

    return (
        <div className="min-h-screen bg-slate-100 py-8 px-4">
            <style>{`
                @media print {
                    @page { size: A4; margin: 12mm; }
                    body { background: white !important; margin: 0; padding: 0; }
                    .no-print { display: none !important; }
                    .receipt-sheet {
                        box-shadow: none !important;
                        border: none !important;
                        margin: 0 !important;
                        max-width: 100% !important;
                        padding: 0 !important;
                    }
                }
            `}</style>

            {/* Screen Action Bar */}
            <div className="no-print max-w-3xl mx-auto mb-5 flex flex-wrap items-center justify-between gap-3 bg-white px-5 py-3.5 rounded-2xl shadow-sm border border-gray-200">
                <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => navigate(-1)}>
                        <ArrowLeft size={15} className="mr-1.5" /> Back
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => navigate('/credit-invoices')}>
                        <FileText size={15} className="mr-1.5" /> Credit Invoices
                    </Button>
                </div>
                <Button variant="primary" size="sm" onClick={() => window.print()}>
                    <Printer size={15} className="mr-1.5" /> Print / Save PDF Receipt
                </Button>
            </div>

            {/* Official A4 Payment Receipt */}
            <div className="receipt-sheet max-w-3xl mx-auto bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
                {/* Top Accent Strip */}
                <div className="h-2 bg-gradient-to-r from-indigo-600 via-blue-600 to-emerald-500" />

                <div className="p-8 sm:p-10 space-y-8">
                    {/* Header */}
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6 border-b border-gray-200 pb-6">
                        <div className="flex items-start gap-4">
                            {company.logo && (
                                <img
                                    src={company.logo}
                                    alt={company.name}
                                    className="w-20 h-20 object-contain rounded-xl border border-gray-100 p-1 bg-white"
                                />
                            )}
                            <div>
                                <h1 className="text-xl font-extrabold text-gray-900 uppercase tracking-tight">
                                    {company.name}
                                </h1>
                                {company.address && <p className="text-xs text-gray-600 mt-1">{company.address}</p>}
                                <div className="text-xs text-gray-600 mt-0.5 space-y-0.5">
                                    {company.phone && <p>Tel: {company.phone}</p>}
                                    {company.email && <p>Email: {company.email}</p>}
                                    {company.taxNumber && <p className="font-semibold">VAT / Tax No: {company.taxNumber}</p>}
                                </div>
                            </div>
                        </div>

                        <div className="sm:text-right">
                            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <CheckCircle2 size={13} /> Official Payment Receipt
                            </span>
                            <p className="text-2xl font-black text-gray-900 mt-2 font-mono">{p.paymentNumber}</p>
                            <p className="text-xs text-gray-500 mt-1">Date: {fmtDate(p.paymentDate)}</p>
                        </div>
                    </div>

                    {/* Party & Payment Info */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                                {p.direction === 'received' ? 'Received From' : 'Paid To'}
                            </p>
                            <p className="text-base font-bold text-gray-900">{p.partyName || p.customerId?.displayName}</p>
                            {p.customerId?.customerCode && (
                                <p className="text-xs text-gray-500 font-mono mt-0.5">Code: {p.customerId.customerCode}</p>
                            )}
                            {p.customerId?.primaryContact?.phone && (
                                <p className="text-xs text-gray-600 mt-0.5">Phone: {p.customerId.primaryContact.phone}</p>
                            )}
                        </div>

                        <div className="bg-slate-50 rounded-xl p-4 border border-slate-200/80 space-y-1.5 text-xs">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                                Payment Details
                            </p>
                            <div className="flex justify-between">
                                <span className="text-gray-500">Payment Method</span>
                                <span className="font-bold text-gray-900 uppercase">{p.method?.replace('_', ' ')}</span>
                            </div>
                            {p.transactionReference && (
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Reference / Slip #</span>
                                    <span className="font-mono font-semibold text-gray-800">{p.transactionReference}</span>
                                </div>
                            )}
                            {p.bankName && (
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Bank</span>
                                    <span className="font-semibold text-gray-800">{p.bankName}</span>
                                </div>
                            )}
                            {p.chequeNumber && (
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Cheque #</span>
                                    <span className="font-mono font-semibold text-gray-800">
                                        {p.chequeNumber} ({fmtDate(p.chequeDate)})
                                    </span>
                                </div>
                            )}
                            {p.bankAccountId?.accountName && (
                                <div className="flex justify-between">
                                    <span className="text-gray-500">Deposited Account</span>
                                    <span className="font-semibold text-gray-800">{p.bankAccountId.accountName}</span>
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Allocation Table */}
                    <div>
                        <h3 className="text-xs font-bold uppercase tracking-wider text-gray-500 mb-3">
                            Payment Allocation Breakdown
                        </h3>
                        <div className="border border-gray-200 rounded-xl overflow-hidden">
                            <table className="w-full text-sm">
                                <thead className="bg-gray-900 text-white text-xs uppercase tracking-wider">
                                    <tr>
                                        <th className="px-4 py-3 text-left">Document #</th>
                                        <th className="px-4 py-3 text-left">Type</th>
                                        <th className="px-4 py-3 text-right">Amount Applied</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-200">
                                    {allocations.length === 0 ? (
                                        <tr>
                                            <td colSpan={3} className="px-4 py-4 text-center text-gray-500">
                                                General / Unallocated Payment
                                            </td>
                                        </tr>
                                    ) : (
                                        allocations.map((a) => (
                                            <tr key={a._id || a.documentId}>
                                                <td className="px-4 py-3 font-mono font-bold text-gray-900">
                                                    {a.documentNumber}
                                                </td>
                                                <td className="px-4 py-3 capitalize text-gray-600">{a.documentType}</td>
                                                <td className="px-4 py-3 text-right font-bold text-gray-900">
                                                    {fmt(a.amount)}
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Total Highlight Box */}
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-indigo-50 border border-indigo-200 rounded-xl p-5">
                        <div>
                            <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
                                Total Amount Received
                            </p>
                            {p.notes && <p className="text-xs text-gray-600 mt-1">{p.notes}</p>}
                        </div>
                        <p className="text-3xl font-black text-indigo-950">{fmt(p.amount)}</p>
                    </div>

                    {/* Signatures & Footer */}
                    <div className="grid grid-cols-2 gap-10 pt-8">
                        <div className="border-t border-gray-300 pt-2 text-center">
                            <p className="text-xs font-semibold text-gray-600">Customer Signature</p>
                        </div>
                        <div className="border-t border-gray-300 pt-2 text-center">
                            <p className="text-xs font-semibold text-gray-600">Authorized Signature</p>
                        </div>
                    </div>

                    <div className="text-center pt-4 border-t border-gray-100">
                        {company.footer.split('\n').map((line, idx) => (
                            <p key={idx} className="text-xs font-bold uppercase tracking-wider text-gray-500">
                                {line}
                            </p>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
}
