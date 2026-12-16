import { useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Printer, CheckCircle2, AlertCircle } from 'lucide-react';
import { invoicesApi } from '../features/invoices/invoicesApi';
import { useCompanySettings } from '../features/settings/useSettings';
import defaultLogo from '../images/logo.jpg';

const fmt = (n) =>
    new Intl.NumberFormat('en-LK', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    }).format(n || 0);

const fmtDate = (d) =>
    d
        ? new Date(d).toLocaleString('en-LK', {
              year: 'numeric',
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
          })
        : '—';

export default function PublicBillPage() {
    const { id } = useParams();

    const { data: invoiceRes, isLoading, isError } = useQuery({
        queryKey: ['public-bill', id],
        queryFn: () => invoicesApi.getPublicReceipt(id),
        enabled: !!id,
        retry: 1,
    });
    const { data: settingsRes } = useCompanySettings();

    const invoice = invoiceRes?.data;
    const s = settingsRes?.data || {};
    const company = {
        name: s.companyName || 'New Gunasinghe Hardware',
        address: s.address || '',
        phone: s.phone || '',
        email: s.email || 'gunasinghehardware@gmail.com',
        taxNumber: s.taxRegistrationNumber || '',
        footer: s.receiptFooterMessage || 'THANK YOU FOR YOUR BUSINESS!\nPLEASE VISIT AGAIN.',
        logo: s.logoUrl || defaultLogo,
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-slate-100 p-4">
                <div className="text-center">
                    <div className="w-9 h-9 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                    <p className="text-gray-600 font-medium">Loading your digital bill...</p>
                </div>
            </div>
        );
    }

    if (isError || !invoice) {
        return (
            <div className="flex items-center justify-center min-h-screen bg-slate-100 p-4">
                <div className="bg-white rounded-2xl shadow-lg border p-8 max-w-sm w-full text-center">
                    <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-3" />
                    <h1 className="text-lg font-bold text-gray-900">Bill Not Found</h1>
                    <p className="text-sm text-gray-500 mt-1">
                        This digital receipt link may be invalid or no longer available.
                    </p>
                </div>
            </div>
        );
    }

    const customer = invoice.customerSnapshot || {};
    const discount = (invoice.totalDiscount || 0) + (invoice.orderDiscount?.amount || 0);
    const isPaid = invoice.paymentStatus === 'paid' || (invoice.balanceDue || 0) <= 0;

    return (
        <div className="min-h-screen bg-slate-100 py-6 px-3 sm:py-10">
            <style>{`
                @media print {
                    @page { size: 80mm auto; margin: 4mm; }
                    body { margin: 0; padding: 0; background: white !important; }
                    .no-print { display: none !important; }
                    .public-bill-shell { background: white !important; padding: 0 !important; min-height: auto !important; }
                    .receipt-card {
                        width: 80mm !important;
                        max-width: 80mm !important;
                        margin: 0 !important;
                        padding: 8px !important;
                        box-shadow: none !important;
                        border: none !important;
                        border-radius: 0 !important;
                    }
                }
            `}</style>

            {/* Top Action Bar for Mobile/Desktop Viewers */}
            <div className="no-print max-w-md mx-auto mb-4 flex items-center justify-between bg-white px-4 py-3 rounded-2xl shadow-sm border border-gray-200">
                <div className="flex items-center gap-2">
                    <CheckCircle2 className={`w-5 h-5 ${isPaid ? 'text-emerald-600' : 'text-amber-500'}`} />
                    <div>
                        <p className="text-xs font-bold text-gray-900">Digital E-Receipt</p>
                        <p className="text-[11px] text-gray-500">{invoice.invoiceNumber}</p>
                    </div>
                </div>
                <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 active:scale-95 text-white text-xs font-semibold rounded-xl shadow-sm transition"
                >
                    <Printer size={14} /> Print / Save PDF
                </button>
            </div>

            {/* Digital Thermal Receipt Card */}
            <div
                className="receipt-card max-w-md mx-auto bg-white rounded-2xl shadow-xl border border-gray-200 p-5 sm:p-6 text-black"
                style={{ fontFamily: "'Courier New', monospace", fontSize: '13px' }}
            >
                {/* Company Header */}
                <div style={{ textAlign: 'center', marginBottom: '12px' }}>
                    {company.logo && (
                        <div style={{ marginBottom: '8px' }}>
                            <img
                                src={company.logo}
                                alt="Logo"
                                style={{
                                    maxWidth: '160px',
                                    maxHeight: '80px',
                                    objectFit: 'contain',
                                    margin: '0 auto',
                                }}
                            />
                        </div>
                    )}
                    <div style={{ fontSize: '17px', fontWeight: '900', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        {company.name}
                    </div>
                    <div style={{ fontSize: '11px', marginTop: '2px' }}>{company.address || 'New Gunasinghe Hardware, Poramadulla, Rikillagaskada'}</div>
                    <div style={{ fontSize: '11px' }}>TEL: {company.phone || '0772146819'}</div>
                    {company.email && <div style={{ fontSize: '11px' }}>{company.email}</div>}
                    {company.taxNumber && (
                        <div style={{ fontSize: '11px', fontWeight: '700', marginTop: '3px' }}>
                            VAT NO: {company.taxNumber}
                        </div>
                    )}
                </div>

                <hr style={{ border: 'none', borderTop: '2px solid #000', margin: '8px 0' }} />

                {/* Metadata */}
                <div style={{ fontSize: '12px', marginBottom: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                        <span style={{ color: '#555', textTransform: 'uppercase', fontSize: '10px' }}>Receipt No</span>
                        <span style={{ fontWeight: '700' }}>{invoice.invoiceNumber}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                        <span style={{ color: '#555', textTransform: 'uppercase', fontSize: '10px' }}>Date</span>
                        <span>{fmtDate(invoice.invoiceDate)}</span>
                    </div>
                    {customer.name && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                            <span style={{ color: '#555', textTransform: 'uppercase', fontSize: '10px' }}>Customer</span>
                            <span style={{ fontWeight: '700' }}>{customer.name}</span>
                        </div>
                    )}
                    {customer.phone && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px' }}>
                            <span style={{ color: '#555', textTransform: 'uppercase', fontSize: '10px' }}>Contact</span>
                            <span>{customer.phone}</span>
                        </div>
                    )}
                </div>

                <hr style={{ border: 'none', borderTop: '2px solid #000', margin: '8px 0' }} />

                {/* Items Header */}
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '10px',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        color: '#777',
                        marginBottom: '4px',
                    }}
                >
                    <span style={{ flex: 1 }}>Description</span>
                    <span style={{ textAlign: 'right', width: '75px' }}>Amount</span>
                </div>
                <hr style={{ border: 'none', borderTop: '1px dashed #999', margin: '4px 0 8px' }} />

                {/* Line Items */}
                {(invoice.items || []).map((item, idx) => {
                    const lineSub = (item.quantity || 0) * (item.unitPrice || 0);
                    const lineDisc = lineSub * ((item.discountPercent || 0) / 100) + (item.discountAmount || 0);
                    const lineTotal = item.lineTotal ?? lineSub - lineDisc;
                    return (
                        <div key={idx} style={{ marginBottom: '8px', lineHeight: '1.35' }}>
                            <div style={{ fontWeight: '700' }}>{item.productName}</div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', color: '#444', fontSize: '12px' }}>
                                <span>
                                    {item.quantity} {item.unitOfMeasure || ''} × {fmt(item.unitPrice)}
                                </span>
                                <span style={{ fontWeight: '700', color: '#000' }}>{fmt(lineTotal)}</span>
                            </div>
                            {item.discountPercent > 0 && (
                                <div style={{ fontSize: '10px', color: '#888', fontStyle: 'italic' }}>
                                    Discount: {item.discountPercent}%
                                </div>
                            )}
                        </div>
                    );
                })}

                <hr style={{ border: 'none', borderTop: '2px solid #000', margin: '8px 0' }} />

                {/* Totals */}
                <div style={{ fontSize: '13px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', color: '#555' }}>
                        <span>Subtotal</span>
                        <span>Rs. {fmt(invoice.subtotal)}</span>
                    </div>
                    {discount > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', color: '#555' }}>
                            <span>Discount</span>
                            <span>-Rs. {fmt(discount)}</span>
                        </div>
                    )}
                    {invoice.totalTax > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', color: '#555' }}>
                            <span>Tax</span>
                            <span>Rs. {fmt(invoice.totalTax)}</span>
                        </div>
                    )}
                    {invoice.otherCharges > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '3px', color: '#555' }}>
                            <span>{invoice.otherChargeLabel || 'Additional Charges'}</span>
                            <span>+Rs. {fmt(invoice.otherCharges)}</span>
                        </div>
                    )}
                    <div
                        style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            fontSize: '18px',
                            fontWeight: '900',
                            textTransform: 'uppercase',
                            borderTop: '2px solid #000',
                            paddingTop: '6px',
                            marginTop: '6px',
                        }}
                    >
                        <span>Total</span>
                        <span>Rs. {fmt(invoice.grandTotal)}</span>
                    </div>
                    {invoice.returnCreditApplied > 0 && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '4px', fontSize: '12px', color: '#c2410c' }}>
                            <span style={{ textTransform: 'uppercase', fontSize: '10px', fontWeight: '700' }}>Return Credit</span>
                            <span style={{ fontWeight: '700' }}>-Rs. {fmt(invoice.returnCreditApplied)}</span>
                        </div>
                    )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '6px', fontSize: '12px' }}>
                        <span style={{ textTransform: 'uppercase', color: '#555', fontSize: '10px' }}>Paid Amount</span>
                        <span style={{ fontWeight: '700' }}>Rs. {fmt(invoice.amountPaid ?? invoice.grandTotal)}</span>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '2px', fontSize: '12px' }}>
                        <span style={{ textTransform: 'uppercase', color: '#555', fontSize: '10px' }}>Payment Method</span>
                        <span style={{ fontWeight: '700', textTransform: 'uppercase' }}>
                            {invoice.paymentMethod ? invoice.paymentMethod.replace('_', ' ') : 'Cash'}
                        </span>
                    </div>
                    {invoice.transactionReference && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#444' }}>
                            <span style={{ textTransform: 'uppercase', fontSize: '10px' }}>Ref / Slip</span>
                            <span>{invoice.transactionReference}</span>
                        </div>
                    )}
                    {invoice.chequeNumber && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '11px', color: '#444' }}>
                            <span style={{ textTransform: 'uppercase', fontSize: '10px' }}>Cheque #</span>
                            <span>{invoice.chequeNumber}</span>
                        </div>
                    )}
                    {(!invoice.paymentMethod || invoice.paymentMethod === 'cash') &&
                        invoice.cashReceived !== undefined &&
                        invoice.cashReceived > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                <span style={{ textTransform: 'uppercase', color: '#555', fontSize: '10px' }}>Cash Received</span>
                                <span style={{ fontWeight: '700' }}>Rs. {fmt(invoice.cashReceived)}</span>
                            </div>
                        )}
                    {(!invoice.paymentMethod || invoice.paymentMethod === 'cash') &&
                        invoice.changeReturned !== undefined &&
                        invoice.changeReturned > 0 && (
                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                                <span style={{ textTransform: 'uppercase', color: '#555', fontSize: '10px' }}>Change Returned</span>
                                <span style={{ fontWeight: '700' }}>Rs. {fmt(invoice.changeReturned)}</span>
                            </div>
                        )}
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px' }}>
                        <span style={{ textTransform: 'uppercase', color: '#555', fontSize: '10px' }}>Amount Due</span>
                        <span style={{ fontWeight: '700' }}>Rs. {fmt(invoice.balanceDue || 0)}</span>
                    </div>
                </div>

                <hr style={{ border: 'none', borderTop: '1px dashed #999', margin: '10px 0' }} />

                {/* Footer */}
                <div style={{ textAlign: 'center', marginTop: '8px' }}>
                    {company.footer.split('\n').map((line, i) => (
                        <div
                            key={i}
                            style={{
                                fontSize: i === 0 ? '12px' : '10px',
                                fontWeight: '700',
                                textTransform: 'uppercase',
                                color: i === 0 ? '#000' : '#666',
                                marginBottom: '2px',
                            }}
                        >
                            {line}
                        </div>
                    ))}
                </div>

                {/* Barcode Graphic */}
                <div style={{ marginTop: '12px', textAlign: 'center', opacity: 0.5 }}>
                    <svg width="150" height="35" xmlns="http://www.w3.org/2000/svg" style={{ margin: '0 auto' }}>
                        <path
                            d="M10 0v35M15 0v35M22 0v35M28 0v35M32 0v35M40 0v35M45 0v35M55 0v35M60 0v35M62 0v35M70 0v35M75 0v35M82 0v35M88 0v35M92 0v35M100 0v35M105 0v35M115 0v35M120 0v35M122 0v35M130 0v35M135 0v35M142 0v35"
                            stroke="black"
                            strokeWidth="2"
                        />
                        <path
                            d="M18 0v35M35 0v35M48 0v35M65 0v35M78 0v35M95 0v35M108 0v35M125 0v35"
                            stroke="black"
                            strokeWidth="4"
                        />
                    </svg>
                    <div style={{ fontSize: '9px', fontFamily: 'monospace', letterSpacing: '2px', color: '#666', marginTop: '2px' }}>
                        {invoice.invoiceNumber}
                    </div>
                </div>

                <div style={{ textAlign: 'center', marginTop: '10px', paddingTop: '6px', borderTop: '1px dashed #ccc', fontSize: '10px', color: '#555' }}>
                    <div style={{ fontWeight: '600' }}>Raxwo (Pvt) Ltd</div>
                    <div>Tel: 0743573333</div>
                </div>
            </div>
        </div>
    );
}
