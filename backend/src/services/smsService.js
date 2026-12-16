import CompanySettings from '../models/CompanySettings.js';

/**
 * SMSlenz credentials come from backend/.env (SMSLENZ_* variables).
 * When an env value is set it overrides whatever is saved in the database,
 * so stale credentials from an old account can't break sending.
 * The API key is never hardcoded here.
 */
const envValue = (key) => {
    const v = process.env[key];
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
};

export const getEnvSmsConfig = () => ({
    baseUrl: envValue('SMSLENZ_BASE_URL'),
    userId: envValue('SMSLENZ_USER_ID'),
    apiKey: envValue('SMSLENZ_API_KEY'),
    senderId: envValue('SMSLENZ_SENDER_ID'),
});

const FALLBACK_SMS_CONFIG = {
    baseUrl: 'https://smslenz.lk/api',
    userId: '',
    apiKey: '',
    senderId: '',
};

/**
 * Normalize Sri Lankan & international mobile numbers for SMSlenz (+947XXXXXXXX)
 */
export const formatSriLankaPhone = (rawPhone) => {
    if (!rawPhone) return null;
    const cleaned = String(rawPhone).trim().replace(/[\s\-().]/g, '');
    if (!cleaned) return null;

    if (cleaned.startsWith('+94') && /^\+94\d{9}$/.test(cleaned)) {
        return cleaned;
    }
    if (cleaned.startsWith('0094') && /^0094\d{9}$/.test(cleaned)) {
        return `+94${cleaned.slice(4)}`;
    }
    if (cleaned.startsWith('94') && /^94\d{9}$/.test(cleaned)) {
        return `+${cleaned}`;
    }
    if (cleaned.startsWith('0') && /^0\d{9}$/.test(cleaned)) {
        return `+94${cleaned.slice(1)}`;
    }
    if (/^7\d{8}$/.test(cleaned)) {
        return `+94${cleaned}`;
    }
    if (/^\+\d{10,15}$/.test(cleaned)) {
        return cleaned;
    }
    return null;
};

/**
 * Load active SMSlenz credentials (env -> DB settings -> fallback)
 */
export const getSmsConfig = async () => {
    const settings = await CompanySettings.findOne().select('+smsUserId +smsApiKey');
    const env = getEnvSmsConfig();
    return {
        enabled: settings?.smsEnabled !== false,
        baseUrl: (env.baseUrl || settings?.smsBaseUrl || FALLBACK_SMS_CONFIG.baseUrl).replace(/\/+$/, ''),
        userId: env.userId || settings?.smsUserId || FALLBACK_SMS_CONFIG.userId,
        apiKey: env.apiKey || settings?.smsApiKey || FALLBACK_SMS_CONFIG.apiKey,
        // Sender ID is case-sensitive and must match an approved ID on the SMSlenz account
        senderId: (env.senderId || settings?.smsSenderId || FALLBACK_SMS_CONFIG.senderId).trim(),
        companyName: settings?.companyName || 'New Gunasinghe Hardware',
    };
};

/**
 * Build concise SMS receipt body with digital bill link
 */
export const buildInvoiceSmsMessage = ({ invoice, companyName, billUrl }) => {
    const fmt = (n) =>
        new Intl.NumberFormat('en-LK', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(n || 0);

    const dateStr = invoice.invoiceDate
        ? new Date(invoice.invoiceDate).toLocaleDateString('en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
          })
        : '';

    const items = invoice.items || [];
    const previewItems = items
        .slice(0, 3)
        .map((it) => `${it.productName} x${it.quantity}`)
        .join(', ');
    const moreCount = items.length > 3 ? ` +${items.length - 3} more` : '';

    const discount = (invoice.totalDiscount || 0) + (invoice.orderDiscount?.amount || 0);

    const lines = [
        companyName || 'New Gunasinghe Hardware',
        `Bill No: ${invoice.invoiceNumber}${dateStr ? ` (${dateStr})` : ''}`,
    ];

    if (previewItems) {
        lines.push(`Items: ${previewItems}${moreCount}`);
    }
    if (discount > 0) {
        lines.push(`Discount: Rs. ${fmt(discount)}`);
    }
    lines.push(`Total: Rs. ${fmt(invoice.grandTotal)}`);

    if (billUrl) {
        lines.push(`View Bill: ${billUrl}`);
    }
    lines.push('Thank you for your purchase!');

    return lines.join('\n');
};

/**
 * Send raw SMS via SMSlenz API
 */
export const sendSms = async ({ contact, message, contactName = '' }) => {
    const formattedPhone = formatSriLankaPhone(contact);
    if (!formattedPhone) {
        return {
            success: false,
            message: `Invalid phone number format: "${contact || ''}". Use 07XXXXXXXX or +947XXXXXXXX.`,
        };
    }

    const config = await getSmsConfig();
    if (!config.enabled) {
        return {
            success: false,
            message: 'SMS notifications are currently disabled in settings.',
        };
    }

    if (!config.userId || !config.apiKey || !config.senderId) {
        return {
            success: false,
            message: 'SMSlenz is not configured. Set SMSLENZ_USER_ID, SMSLENZ_API_KEY and SMSLENZ_SENDER_ID in backend/.env.',
        };
    }

    const endpoint = `${config.baseUrl}/send-sms`;
    const payload = {
        user_id: String(config.userId),
        api_key: String(config.apiKey),
        sender_id: String(config.senderId),
        contact: formattedPhone,
        message,
    };
    if (contactName) {
        payload.contact_name = String(contactName).trim();
    }

    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                Accept: 'application/json',
            },
            body: JSON.stringify(payload),
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok || result.success === false) {
            const errMsg =
                result.message ||
                (result.errors ? Object.values(result.errors).flat().join(' ') : null) ||
                `SMS gateway error (HTTP ${response.status})`;
            return {
                success: false,
                message: errMsg,
                raw: result,
            };
        }

        return {
            success: true,
            message: result.message || 'SMS sent successfully',
            recipient: formattedPhone,
            data: result.data || result,
        };
    } catch (error) {
        return {
            success: false,
            message: error.message || 'Failed to connect to SMSlenz gateway',
        };
    }
};

/**
 * Resolve the frontend base URL so the SMS bill link works on localhost, LAN, or Netlify/custom domain
 */
export const resolveFrontendBaseUrl = (explicitBaseUrl, req) => {
    if (explicitBaseUrl && /^https?:\/\//i.test(explicitBaseUrl)) {
        return explicitBaseUrl.trim().replace(/\/+$/, '');
    }
    const origin = req?.headers?.origin;
    if (origin && /^https?:\/\//i.test(origin)) {
        return origin.trim().replace(/\/+$/, '');
    }
    const referer = req?.headers?.referer;
    if (referer && /^https?:\/\//i.test(referer)) {
        try {
            const u = new URL(referer);
            return u.origin;
        } catch {
            // ignore invalid referer
        }
    }
    const envUrl = process.env.FRONTEND_URL;
    if (envUrl && envUrl !== '*' && /^https?:\/\//i.test(envUrl)) {
        return envUrl.trim().replace(/\/+$/, '');
    }
    return 'http://localhost:5173';
};

/**
 * Send digital bill + link via SMS for an Invoice document
 */
export const sendInvoiceSms = async ({ invoice, phone, contactName, frontendBaseUrl, req }) => {
    const targetPhone = phone || invoice?.customerSnapshot?.phone;
    const targetName = contactName || invoice?.customerSnapshot?.name || 'Customer';
    const config = await getSmsConfig();

    const baseUrl = resolveFrontendBaseUrl(frontendBaseUrl, req);
    const billUrl = `${baseUrl}/bill/${invoice._id}`;

    const message = buildInvoiceSmsMessage({
        invoice,
        companyName: config.companyName,
        billUrl,
    });

    const smsResult = await sendSms({
        contact: targetPhone,
        message,
        contactName: targetName,
    });

    if (smsResult.success) {
        invoice.sentAt = new Date();
        invoice.sentVia = 'sms';
        if (phone && !invoice.customerSnapshot?.phone) {
            invoice.customerSnapshot = {
                ...(invoice.customerSnapshot?.toObject?.() || invoice.customerSnapshot || {}),
                phone: smsResult.recipient,
            };
        }
        await invoice.save();
    }

    return {
        ...smsResult,
        billUrl,
    };
};

/**
 * Send SMS confirmation + bill link when a payment (or partial payment) is received
 */
export const sendPaymentSms = async ({ payment, invoice, customer, phone, frontendBaseUrl, req }) => {
    const targetPhone =
        phone ||
        customer?.primaryContact?.phone ||
        invoice?.customerSnapshot?.phone;

    if (!targetPhone) {
        return { success: false, skipped: true, message: 'No customer phone number' };
    }

    const config = await getSmsConfig();
    const baseUrl = resolveFrontendBaseUrl(frontendBaseUrl, req);
    const billUrl = invoice?._id ? `${baseUrl}/bill/${invoice._id}` : null;

    const fmt = (n) =>
        new Intl.NumberFormat('en-LK', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(n || 0);

    const lines = [
        config.companyName || 'New Gunasinghe Hardware',
        `Payment Receipt: ${payment.paymentNumber}`,
        ...(invoice?.invoiceNumber ? [`Invoice: ${invoice.invoiceNumber}`] : []),
        `Paid Now: Rs. ${fmt(payment.amount)}`,
        ...(invoice ? [`Balance Due: Rs. ${fmt(invoice.balanceDue || 0)}`] : []),
        ...(billUrl ? [`View Bill: ${billUrl}`] : []),
        'Thank you for your payment!',
    ];

    const smsResult = await sendSms({
        contact: targetPhone,
        message: lines.join('\n'),
        contactName: customer?.displayName || payment.partyName || 'Customer',
    });

    return {
        ...smsResult,
        billUrl,
    };
};
