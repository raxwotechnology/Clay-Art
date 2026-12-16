import asyncHandler from 'express-async-handler';
import Invoice from '../models/Invoice.js';
import StockItem from '../models/StockItem.js';
import StockMovement from '../models/StockMovement.js';
import Product from '../models/Product.js';
import Customer from '../models/Customer.js';
import Expense from '../models/Expense.js';
import CustomerReturn from '../models/CustomerReturn.js';

/**
 * Simple Ordinary Least Squares Linear Regression on (x = 0..n-1, y = values)
 */
const linearRegression = (values) => {
    const n = values.length;
    if (n === 0) return { slope: 0, intercept: 0 };
    if (n === 1) return { slope: 0, intercept: values[0] };

    let sumX = 0;
    let sumY = 0;
    let sumXY = 0;
    let sumXX = 0;
    for (let i = 0; i < n; i++) {
        sumX += i;
        sumY += values[i];
        sumXY += i * values[i];
        sumXX += i * i;
    }
    const denom = n * sumXX - sumX * sumX;
    if (denom === 0) return { slope: 0, intercept: sumY / n };
    const slope = (n * sumXY - sumX * sumY) / denom;
    const intercept = (sumY - slope * sumX) / n;
    return { slope, intercept };
};

const computeAiInsightsData = async (horizonDays = 30) => {
    const now = new Date();
    const daysHistory = 60;
    const start60 = new Date(now);
    start60.setDate(start60.getDate() - daysHistory);
    start60.setHours(0, 0, 0, 0);

    const start30 = new Date(now);
    start30.setDate(start30.getDate() - 30);
    start30.setHours(0, 0, 0, 0);

    const start15 = new Date(now);
    start15.setDate(start15.getDate() - 15);
    start15.setHours(0, 0, 0, 0);

    const [
        invoices60,
        expenses30,
        stockItems,
        movements30,
        products,
        creditCustomers,
        returns30,
    ] = await Promise.all([
        Invoice.find({
            deletedAt: null,
            status: { $nin: ['cancelled', 'void'] },
            invoiceDate: { $gte: start60 },
        })
            .select('invoiceDate grandTotal amountPaid balanceDue paymentStatus items customerId customerSnapshot')
            .lean(),
        Expense.aggregate([
            { $match: { deletedAt: null, status: { $ne: 'cancelled' }, date: { $gte: start30 } } },
            { $group: { _id: null, total: { $sum: '$amount' } } },
        ]),
        StockItem.find({})
            .populate('productId', 'name productCode basePrice stockLevels costs status')
            .populate('warehouseId', 'name')
            .lean(),
        StockMovement.find({
            direction: 'out',
            movementType: { $in: ['sale_dispatch', 'pos_sale'] },
            timestamp: { $gte: start30 },
        })
            .select('productId quantity timestamp')
            .lean(),
        Product.find({ status: 'active' }).select('name productCode basePrice stockLevels costs').lean(),
        Customer.find({
            status: 'active',
            'creditStatus.currentBalance': { $gt: 0 },
        })
            .select('displayName customerCode primaryContact creditStatus paymentTerms')
            .sort({ 'creditStatus.currentBalance': -1 })
            .limit(15)
            .lean(),
        CustomerReturn.countDocuments({ requestDate: { $gte: start30 } }),
    ]);

    // 1. Build 60-day daily revenue series
    const dailyMap = new Map();
    for (let i = daysHistory - 1; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(d.getDate() - i);
        const key = d.toISOString().slice(0, 10);
        dailyMap.set(key, { date: key, revenue: 0, orders: 0 });
    }

    for (const inv of invoices60) {
        const key = new Date(inv.invoiceDate).toISOString().slice(0, 10);
        if (dailyMap.has(key)) {
            const entry = dailyMap.get(key);
            entry.revenue += inv.grandTotal || 0;
            entry.orders += 1;
        }
    }

    const historySeries = Array.from(dailyMap.values());
    const revValues = historySeries.map((d) => d.revenue);

    // Recent 30d vs previous 30d
    const prev30Rev = revValues.slice(0, 30).reduce((s, v) => s + v, 0);
    const last30Rev = revValues.slice(30).reduce((s, v) => s + v, 0);
    const avgDailyRev30 = last30Rev / 30;
    const growthPct = prev30Rev > 0 ? +(((last30Rev - prev30Rev) / prev30Rev) * 100).toFixed(1) : 0;

    // Linear regression + residual std dev for confidence bands
    const { slope, intercept } = linearRegression(revValues);
    const residuals = revValues.map((y, idx) => y - (intercept + slope * idx));
    const variance = residuals.reduce((s, r) => s + r * r, 0) / Math.max(1, residuals.length);
    const stdDev = Math.sqrt(variance);

    // Build chart data (last 30 days actual + next horizonDays forecast)
    const chartData = historySeries.slice(-30).map((d) => ({
        date: d.date,
        label: d.date.slice(5),
        actual: +d.revenue.toFixed(2),
        forecast: null,
        upper: null,
        lower: null,
    }));

    let projectedRevenueTotal = 0;
    const safeHorizon = Math.min(60, Math.max(7, Number(horizonDays) || 30));

    for (let step = 1; step <= safeHorizon; step++) {
        const futureDate = new Date(now);
        futureDate.setDate(futureDate.getDate() + step);
        const key = futureDate.toISOString().slice(0, 10);
        const idx = daysHistory - 1 + step;

        // Blend regression trend with recent 14-day average for stability
        const recent14Avg = revValues.slice(-14).reduce((s, v) => s + v, 0) / 14;
        const regPred = Math.max(0, intercept + slope * idx);
        const blended = Math.max(0, 0.55 * regPred + 0.45 * recent14Avg);
        const margin = Math.min(blended * 0.45, stdDev * 0.65);

        projectedRevenueTotal += blended;

        chartData.push({
            date: key,
            label: key.slice(5),
            actual: null,
            forecast: +blended.toFixed(2),
            upper: +(blended + margin).toFixed(2),
            lower: +Math.max(0, blended - margin).toFixed(2),
        });
    }

    // 2. Product Demand Velocity & Stockout Prediction
    const productSales30 = new Map();
    const productSalesRecent15 = new Map();
    const productSalesPrev15 = new Map();

    // Use invoice items as primary sales signal, fallback to StockMovement out
    for (const inv of invoices60) {
        const invDate = new Date(inv.invoiceDate);
        if (invDate < start30) continue;
        const isRecent15 = invDate >= start15;
        for (const it of inv.items || []) {
            if (!it.productId) continue;
            const pid = it.productId.toString();
            const qty = it.quantity || 0;
            const rev = it.lineTotal || qty * (it.unitPrice || 0);
            const cur = productSales30.get(pid) || { qty: 0, revenue: 0 };
            cur.qty += qty;
            cur.revenue += rev;
            productSales30.set(pid, cur);

            if (isRecent15) {
                productSalesRecent15.set(pid, (productSalesRecent15.get(pid) || 0) + qty);
            } else {
                productSalesPrev15.set(pid, (productSalesPrev15.get(pid) || 0) + qty);
            }
        }
    }

    if (productSales30.size === 0 && movements30.length > 0) {
        for (const m of movements30) {
            const pid = m.productId?.toString();
            if (!pid) continue;
            const cur = productSales30.get(pid) || { qty: 0, revenue: 0 };
            cur.qty += m.quantity || 0;
            productSales30.set(pid, cur);
        }
    }

    // Aggregate stock onHand across warehouses per product
    const stockByProduct = new Map();
    for (const s of stockItems) {
        const pid = s.productId?._id?.toString() || s.productId?.toString();
        if (!pid) continue;
        const cur = stockByProduct.get(pid) || { onHand: 0, reserved: 0, available: 0 };
        cur.onHand += s.quantities?.onHand || 0;
        cur.reserved += s.quantities?.reserved || 0;
        cur.available += Math.max(0, (s.quantities?.onHand || 0) - (s.quantities?.reserved || 0));
        stockByProduct.set(pid, cur);
    }

    const stockoutPredictions = [];
    const trendingProducts = [];

    for (const prod of products) {
        const pid = prod._id.toString();
        const st = stockByProduct.get(pid) || { onHand: 0, reserved: 0, available: 0 };
        const sales = productSales30.get(pid) || { qty: 0, revenue: 0 };
        const dailyVelocity = sales.qty / 30;
        const reorderLevel = prod.stockLevels?.reorderLevel || 5;

        let daysUntilStockout = null;
        let predictedStockoutDate = null;
        let risk = 'healthy';

        if (dailyVelocity > 0) {
            daysUntilStockout = Math.floor(st.available / dailyVelocity);
            const dt = new Date(now);
            dt.setDate(dt.getDate() + daysUntilStockout);
            predictedStockoutDate = dt.toISOString().slice(0, 10);
            if (daysUntilStockout <= 7 || st.available <= 0) risk = 'critical';
            else if (daysUntilStockout <= 14) risk = 'warning';
        } else if (st.available <= reorderLevel) {
            risk = st.available <= 0 ? 'critical' : 'warning';
        }

        const recommendedReorderQty =
            dailyVelocity > 0
                ? Math.max(0, Math.ceil(dailyVelocity * 30 + reorderLevel - st.available))
                : Math.max(0, reorderLevel * 2 - st.available);

        if (risk !== 'healthy' || dailyVelocity > 0) {
            stockoutPredictions.push({
                productId: pid,
                name: prod.name,
                productCode: prod.productCode,
                available: st.available,
                soldLast30Days: +sales.qty.toFixed(1),
                dailyVelocity: +dailyVelocity.toFixed(2),
                daysUntilStockout,
                predictedStockoutDate,
                recommendedReorderQty,
                estimatedReorderCost: +(recommendedReorderQty * (prod.costs?.lastPurchaseCost || prod.costs?.averageCost || prod.basePrice * 0.7 || 0)).toFixed(2),
                risk,
            });
        }

        const r15 = productSalesRecent15.get(pid) || 0;
        const p15 = productSalesPrev15.get(pid) || 0;
        if (r15 > 0 || p15 > 0) {
            const trendPct = p15 > 0 ? +(((r15 - p15) / p15) * 100).toFixed(1) : r15 > 0 ? 100 : 0;
            trendingProducts.push({
                productId: pid,
                name: prod.name,
                productCode: prod.productCode,
                recent15Qty: r15,
                prev15Qty: p15,
                trendPct,
                revenue30: +sales.revenue.toFixed(2),
            });
        }
    }

    stockoutPredictions.sort((a, b) => {
        const rank = { critical: 0, warning: 1, healthy: 2 };
        if (rank[a.risk] !== rank[b.risk]) return rank[a.risk] - rank[b.risk];
        return (a.daysUntilStockout ?? 9999) - (b.daysUntilStockout ?? 9999);
    });

    trendingProducts.sort((a, b) => b.revenue30 - a.revenue30);

    // 3. Credit & Cashflow Risk
    const overdueInvoices = await Invoice.find({
        deletedAt: null,
        paymentStatus: 'overdue',
        balanceDue: { $gt: 0 },
    })
        .select('invoiceNumber customerSnapshot balanceDue daysPastDue')
        .sort({ balanceDue: -1 })
        .limit(10)
        .lean();

    const totalReceivables = creditCustomers.reduce((s, c) => s + (c.creditStatus?.currentBalance || 0), 0);
    const totalOverdue = overdueInvoices.reduce((s, i) => s + (i.balanceDue || 0), 0);
    const totalExpenses30 = expenses30[0]?.total || 0;
    const projectedProfit = projectedRevenueTotal - totalExpenses30 * (safeHorizon / 30);

    // 4. Generate Executive Insights
    const insights = [];
    const criticalItems = stockoutPredictions.filter((x) => x.risk === 'critical');
    const warningItems = stockoutPredictions.filter((x) => x.risk === 'warning');

    insights.push({
        type: growthPct >= 0 ? 'positive' : 'warning',
        title: `Revenue Forecast (${safeHorizon} Days)`,
        detail: `Projected revenue for the next ${safeHorizon} days is LKR ${Math.round(projectedRevenueTotal).toLocaleString('en-LK')} (${growthPct >= 0 ? '+' : ''}${growthPct}% vs prior 30-day trend).`,
    });

    if (criticalItems.length > 0) {
        const topNames = criticalItems.slice(0, 3).map((i) => i.name).join(', ');
        insights.push({
            type: 'danger',
            title: `${criticalItems.length} Critical Stockout Risk(s)`,
            detail: `${topNames} ${criticalItems.length > 3 ? `and ${criticalItems.length - 3} more ` : ''}are predicted to run out within 7 days. Immediate purchase/GRN recommended.`,
        });
    } else if (warningItems.length > 0) {
        insights.push({
            type: 'warning',
            title: `${warningItems.length} Low Stock Warnings`,
            detail: `Products like ${warningItems[0].name} have less than 14 days of stock cover at current sales velocity.`,
        });
    }

    if (totalOverdue > 0) {
        insights.push({
            type: 'warning',
            title: 'Overdue Credit Collection Priority',
            detail: `LKR ${Math.round(totalOverdue).toLocaleString('en-LK')} is currently overdue across ${overdueInvoices.length} invoice(s). Following up can boost short-term cashflow.`,
        });
    }

    if (returns30 > 0) {
        insights.push({
            type: 'info',
            title: 'Return Activity Monitor',
            detail: `${returns30} customer return(s) recorded in the last 30 days. Review damaged vs resellable dispositions in Returns.`,
        });
    }

    return {
        horizonDays: safeHorizon,
        kpis: {
            last30Revenue: +last30Rev.toFixed(2),
            projectedRevenue: +projectedRevenueTotal.toFixed(2),
            projectedProfit: +projectedProfit.toFixed(2),
            avgDailyRevenue: +avgDailyRev30.toFixed(2),
            growthPct,
            criticalStockouts: criticalItems.length,
            warningStockouts: warningItems.length,
            totalReceivables: +totalReceivables.toFixed(2),
            totalOverdue: +totalOverdue.toFixed(2),
        },
        chartData,
        stockoutPredictions: stockoutPredictions.slice(0, 25),
        trendingProducts: trendingProducts.slice(0, 12),
        creditRisks: creditCustomers.slice(0, 8),
        overdueInvoices,
        insights,
        generatedAt: new Date().toISOString(),
    };
};

/**
 * GET /api/reports/ai/insights
 */
export const getAiInsights = asyncHandler(async (req, res) => {
    const horizonDays = Number(req.query.horizonDays) || 30;
    const data = await computeAiInsightsData(horizonDays);
    res.json({ success: true, data });
});

/**
 * POST /api/reports/ai/ask
 * Interactive AI Q&A over live business metrics & forecasts
 */
export const askAiAssistant = asyncHandler(async (req, res) => {
    const { question = '', horizonDays = 30 } = req.body || {};
    const q = String(question).trim().toLowerCase();
    if (!q) {
        res.status(400);
        throw new Error('Please enter a question');
    }

    const data = await computeAiInsightsData(horizonDays);
    const fmt = (n) =>
        `LKR ${new Intl.NumberFormat('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n || 0)}`;

    // Optional external LLM enhancement if GEMINI_API_KEY is set
    if (process.env.GEMINI_API_KEY) {
        try {
            const contextSummary = {
                kpis: data.kpis,
                topCriticalStockouts: data.stockoutPredictions.slice(0, 8),
                topTrending: data.trendingProducts.slice(0, 5),
                topCreditRisks: data.creditRisks.slice(0, 5),
                insights: data.insights,
            };
            const llmRes = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [
                            {
                                parts: [
                                    {
                                        text: `You are the AI Business Analyst for New Gunasinghe Hardware ERP. Answer concisely using ONLY these live metrics and forecasts. Reply in the same language as the user (English or Sinhala/Singlish).\n\nData:\n${JSON.stringify(contextSummary)}\n\nQuestion: ${question}`,
                                    },
                                ],
                            },
                        ],
                    }),
                }
            );
            const llmJson = await llmRes.json();
            const answerText = llmJson?.candidates?.[0]?.content?.parts?.[0]?.text;
            if (answerText) {
                return res.json({ success: true, data: { answer: answerText, source: 'gemini+analytics' } });
            }
        } catch {
            // Fall back cleanly to built-in analytical engine
        }
    }

    const parts = [];
    const isSinhala = /kohoma|monawa|kiya|iwara|labaya|wada|issarahata|kauda|monada/i.test(q);

    if (/stock|iwara|reorder|inventory|out of stock|badu/i.test(q)) {
        const crit = data.stockoutPredictions.filter((x) => x.risk === 'critical' || x.risk === 'warning').slice(0, 5);
        if (crit.length === 0) {
            parts.push(
                isSinhala
                    ? 'Danata kisi deyak ikmanin iwara wenna yanne na. Siyalu stock levels hodai.'
                    : 'All active products currently have healthy stock levels.'
            );
        } else {
            const list = crit
                .map(
                    (c) =>
                        `• ${c.name}: ${c.available} left (${c.daysUntilStockout !== null ? `~${c.daysUntilStockout} days` : 'low stock'}), recommend ordering ${c.recommendedReorderQty} units`
                )
                .join('\n');
            parts.push(`Top Stockout & Reorder Predictions:\n${list}`);
        }
    }

    if (/sale|revenue|forecast|future|issarahata|next|predict|adayama/i.test(q)) {
        parts.push(
            `Sales Forecast (Next ${data.horizonDays} Days): Projected revenue is ${fmt(data.kpis.projectedRevenue)} (avg ${fmt(data.kpis.avgDailyRevenue)}/day, trend ${data.kpis.growthPct >= 0 ? '+' : ''}${data.kpis.growthPct}%). Estimated net profit: ${fmt(data.kpis.projectedProfit)}.`
        );
    }

    if (/credit|overdue|nayata|debt|customer|naya/i.test(q)) {
        const topCred = data.creditRisks.slice(0, 4).map((c) => `• ${c.displayName}: ${fmt(c.creditStatus?.currentBalance)}`).join('\n');
        parts.push(
            `Credit & Receivables Summary: Total outstanding is ${fmt(data.kpis.totalReceivables)} (Overdue: ${fmt(data.kpis.totalOverdue)}).${topCred ? `\nTop balances:\n${topCred}` : ''}`
        );
    }

    if (/top|best|trending|fast|popular|wikinena/i.test(q)) {
        const top = data.trendingProducts.slice(0, 5).map((p) => `• ${p.name}: ${p.recent15Qty} sold (last 15d), ${fmt(p.revenue30)} (30d)`).join('\n');
        parts.push(top ? `Top Performing Products:\n${top}` : 'No recent product sales data found.');
    }

    if (parts.length === 0) {
        parts.push(
            `Business Health Snapshot:\n` +
                `• Last 30d Revenue: ${fmt(data.kpis.last30Revenue)} (${data.kpis.growthPct >= 0 ? '+' : ''}${data.kpis.growthPct}%)\n` +
                `• Next ${data.horizonDays}d Forecast: ${fmt(data.kpis.projectedRevenue)}\n` +
                `• Critical Stock Alerts: ${data.kpis.criticalStockouts} item(s)\n` +
                `• Credit Receivables: ${fmt(data.kpis.totalReceivables)} (Overdue: ${fmt(data.kpis.totalOverdue)})`
        );
    }

    res.json({
        success: true,
        data: {
            answer: parts.join('\n\n'),
            source: 'predictive-engine',
        },
    });
});
