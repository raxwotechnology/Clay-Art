import { useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import {
    Sparkles, TrendingUp, TrendingDown, AlertTriangle, Package,
    Send, Bot, RefreshCw, CreditCard, ArrowUpRight, ArrowDownRight
} from 'lucide-react';
import {
    ComposedChart, Area, Line, XAxis, YAxis, CartesianGrid,
    Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import toast from 'react-hot-toast';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import KpiCard from '../components/ui/KpiCard';
import api from '../api/axios';

const fmt = (n) =>
    new Intl.NumberFormat('en-LK', {
        style: 'currency',
        currency: 'LKR',
        minimumFractionDigits: 2,
    }).format(n || 0);

const fmtShort = (n) =>
    n >= 1000000 ? `${(n / 1000000).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(0)}k` : n;

const QUICK_PROMPTS = [
    'Next 30 days sales kohoma weida?',
    'Monawada stock ikmanin iwara wenna yanne?',
    'Credit risk & overdue customers kauda?',
    'Top selling products monawada?',
];

export default function AiAnalyticsPage() {
    const [horizonDays, setHorizonDays] = useState(30);
    const [question, setQuestion] = useState('');
    const [chatHistory, setChatHistory] = useState([
        {
            role: 'assistant',
            text: 'Ayubowan! I analyze your live sales, stock velocity, and credit data to forecast future trends. Ask me anything about upcoming revenue, stockout risks, or credit collections.',
        },
    ]);

    const { data: res, isLoading, refetch, isFetching } = useQuery({
        queryKey: ['ai-insights', horizonDays],
        queryFn: async () => (await api.get('/reports/ai/insights', { params: { horizonDays } })).data,
    });

    const askMutation = useMutation({
        mutationFn: async (q) => (await api.post('/reports/ai/ask', { question: q, horizonDays })).data,
        onSuccess: (data) => {
            setChatHistory((prev) => [
                ...prev,
                { role: 'assistant', text: data?.data?.answer || 'No response' },
            ]);
        },
        onError: (err) => {
            toast.error(err.response?.data?.message || 'AI query failed');
        },
    });

    const handleAsk = (qText) => {
        const text = (qText ?? question).trim();
        if (!text || askMutation.isPending) return;
        setChatHistory((prev) => [...prev, { role: 'user', text }]);
        if (!qText) setQuestion('');
        askMutation.mutate(text);
    };

    const ai = res?.data;

    return (
        <div className="space-y-6">
            <PageHeader
                title={
                    <span className="flex items-center gap-2">
                        <Sparkles className="text-indigo-600" size={22} />
                        AI Analytics & Future Forecasting
                    </span>
                }
                description="Predictive revenue trends, stockout alerts, demand shifts, and interactive AI business insights"
                actions={
                    <div className="flex items-center gap-2">
                        <div className="flex bg-white border border-gray-200 rounded-lg p-0.5">
                            {[7, 14, 30].map((d) => (
                                <button
                                    key={d}
                                    type="button"
                                    onClick={() => setHorizonDays(d)}
                                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition ${
                                        horizonDays === d
                                            ? 'bg-indigo-600 text-white'
                                            : 'text-gray-600 hover:bg-gray-100'
                                    }`}
                                >
                                    {d}D Forecast
                                </button>
                            ))}
                        </div>
                        <Button variant="outline" size="sm" onClick={() => refetch()} loading={isFetching}>
                            <RefreshCw size={14} className="mr-1.5" /> Refresh
                        </Button>
                    </div>
                }
            />

            {isLoading || !ai ? (
                <Card className="p-16 text-center text-gray-500">
                    <Sparkles className="w-8 h-8 text-indigo-500 animate-pulse mx-auto mb-3" />
                    <p className="font-medium">Analyzing historical sales, stock velocity, and credit patterns...</p>
                </Card>
            ) : (
                <>
                    {/* KPI Row */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                        <KpiCard
                            label={`Projected Revenue (${ai.horizonDays}D)`}
                            value={fmt(ai.kpis.projectedRevenue)}
                            subtext={`Avg ${fmt(ai.kpis.avgDailyRevenue)} / day`}
                        />
                        <KpiCard
                            label="Sales Momentum"
                            value={`${ai.kpis.growthPct >= 0 ? '+' : ''}${ai.kpis.growthPct}%`}
                            subtext={`Last 30d: ${fmt(ai.kpis.last30Revenue)}`}
                        />
                        <KpiCard
                            label="Predicted Stockout Risks"
                            value={`${ai.kpis.criticalStockouts} Critical`}
                            subtext={`${ai.kpis.warningStockouts} warning items (<14d)`}
                        />
                        <KpiCard
                            label="Credit Exposure"
                            value={fmt(ai.kpis.totalReceivables)}
                            subtext={`Overdue: ${fmt(ai.kpis.totalOverdue)}`}
                        />
                    </div>

                    {/* Executive AI Insights */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {(ai.insights || []).map((ins, i) => {
                            const styles =
                                ins.type === 'danger'
                                    ? 'bg-red-50 border-red-200 text-red-900'
                                    : ins.type === 'warning'
                                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                                    : ins.type === 'positive'
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    : 'bg-blue-50 border-blue-200 text-blue-900';
                            return (
                                <div key={i} className={`rounded-xl border p-4 ${styles}`}>
                                    <p className="text-xs font-bold uppercase tracking-wider mb-1">{ins.title}</p>
                                    <p className="text-sm leading-relaxed">{ins.detail}</p>
                                </div>
                            );
                        })}
                    </div>

                    {/* Chart + AI Assistant */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                        <Card className="lg:col-span-2 p-6">
                            <div className="flex items-center justify-between mb-4">
                                <div>
                                    <h3 className="text-sm font-bold text-gray-800">
                                        Revenue History & {ai.horizonDays}-Day AI Forecast
                                    </h3>
                                    <p className="text-xs text-gray-500">
                                        Past 30 days actuals vs predicted future trajectory with confidence band
                                    </p>
                                </div>
                                <Badge variant={ai.kpis.growthPct >= 0 ? 'success' : 'warning'}>
                                    {ai.kpis.growthPct >= 0 ? 'Upward Trend' : 'Softening Trend'}
                                </Badge>
                            </div>
                            <ResponsiveContainer width="100%" height={320}>
                                <ComposedChart data={ai.chartData || []}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                                    <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                                    <YAxis tick={{ fontSize: 11 }} tickFormatter={fmtShort} />
                                    <Tooltip formatter={(val) => (val !== null ? fmt(val) : '—')} />
                                    <Legend />
                                    <Area
                                        type="monotone"
                                        dataKey="upper"
                                        name="Upper Confidence"
                                        stroke="none"
                                        fill="#c7d2fe"
                                        fillOpacity={0.35}
                                        connectNulls
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey="actual"
                                        name="Actual Revenue"
                                        stroke="#4f46e5"
                                        strokeWidth={2.5}
                                        dot={false}
                                        connectNulls={false}
                                    />
                                    <Line
                                        type="monotone"
                                        dataKey="forecast"
                                        name="AI Forecast"
                                        stroke="#10b981"
                                        strokeWidth={2.5}
                                        strokeDasharray="5 5"
                                        dot={false}
                                        connectNulls={false}
                                    />
                                </ComposedChart>
                            </ResponsiveContainer>
                        </Card>

                        {/* AI Business Advisor Chat */}
                        <Card className="flex flex-col h-[420px] overflow-hidden">
                            <div className="px-4 py-3 border-b bg-gradient-to-r from-indigo-600 to-purple-600 text-white flex items-center gap-2">
                                <Bot size={18} />
                                <div>
                                    <h3 className="text-sm font-bold">AI Business Advisor</h3>
                                    <p className="text-[10px] text-indigo-100">Ask in English or Sinhala/Singlish</p>
                                </div>
                            </div>

                            <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-slate-50">
                                {chatHistory.map((msg, idx) => (
                                    <div
                                        key={idx}
                                        className={`p-3 rounded-xl text-xs whitespace-pre-line leading-relaxed max-w-[92%] ${
                                            msg.role === 'user'
                                                ? 'ml-auto bg-indigo-600 text-white'
                                                : 'bg-white border border-gray-200 text-gray-800 shadow-xs'
                                        }`}
                                    >
                                        {msg.text}
                                    </div>
                                ))}
                                {askMutation.isPending && (
                                    <div className="bg-white border border-gray-200 text-gray-500 p-3 rounded-xl text-xs w-28 animate-pulse">
                                        Analyzing...
                                    </div>
                                )}
                            </div>

                            <div className="px-3 py-2 bg-white border-t flex flex-wrap gap-1">
                                {QUICK_PROMPTS.map((qp) => (
                                    <button
                                        key={qp}
                                        type="button"
                                        onClick={() => handleAsk(qp)}
                                        className="text-[10px] px-2 py-1 rounded-full bg-indigo-50 text-indigo-700 hover:bg-indigo-100 font-medium"
                                    >
                                        {qp}
                                    </button>
                                ))}
                            </div>

                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    handleAsk();
                                }}
                                className="p-2.5 border-t bg-white flex gap-2"
                            >
                                <input
                                    type="text"
                                    placeholder="Ask about future sales, stock, credit..."
                                    value={question}
                                    onChange={(e) => setQuestion(e.target.value)}
                                    className="flex-1 px-3 py-2 border rounded-lg text-xs outline-none focus:ring-2 focus:ring-indigo-500"
                                />
                                <Button type="submit" size="sm" variant="primary" disabled={!question.trim() || askMutation.isPending}>
                                    <Send size={13} />
                                </Button>
                            </form>
                        </Card>
                    </div>

                    {/* Stockout & Reorder Predictor Table */}
                    <Card className="overflow-hidden">
                        <div className="px-6 py-4 border-b flex items-center justify-between">
                            <div>
                                <h3 className="text-sm font-bold text-gray-800 flex items-center gap-2">
                                    <AlertTriangle size={16} className="text-amber-500" />
                                    AI Stockout & Restock Forecast
                                </h3>
                                <p className="text-xs text-gray-500">
                                    Predicted stockout dates based on 30-day sales velocity & recommended order quantities
                                </p>
                            </div>
                        </div>
                        <div className="overflow-x-auto">
                            <table className="w-full text-sm">
                                <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                                    <tr>
                                        <th className="px-4 py-3 text-left">Product</th>
                                        <th className="px-4 py-3 text-right">Available</th>
                                        <th className="px-4 py-3 text-right">30d Sold</th>
                                        <th className="px-4 py-3 text-right">Velocity / Day</th>
                                        <th className="px-4 py-3 text-center">Est. Days Left</th>
                                        <th className="px-4 py-3 text-right">Recommended Order</th>
                                        <th className="px-4 py-3 text-center">Risk</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y">
                                    {(ai.stockoutPredictions || []).length === 0 ? (
                                        <tr>
                                            <td colSpan={7} className="px-4 py-10 text-center text-gray-500">
                                                Not enough sales velocity data yet.
                                            </td>
                                        </tr>
                                    ) : (
                                        ai.stockoutPredictions.map((item) => (
                                            <tr key={item.productId} className="hover:bg-gray-50/70">
                                                <td className="px-4 py-3">
                                                    <p className="font-semibold text-gray-900">{item.name}</p>
                                                    <p className="text-xs text-gray-400 font-mono">{item.productCode}</p>
                                                </td>
                                                <td className="px-4 py-3 text-right font-bold">{item.available}</td>
                                                <td className="px-4 py-3 text-right text-gray-600">{item.soldLast30Days}</td>
                                                <td className="px-4 py-3 text-right text-gray-600">{item.dailyVelocity}</td>
                                                <td className="px-4 py-3 text-center font-semibold">
                                                    {item.daysUntilStockout !== null ? `${item.daysUntilStockout}d (${item.predictedStockoutDate})` : '—'}
                                                </td>
                                                <td className="px-4 py-3 text-right font-bold text-indigo-700">
                                                    {item.recommendedReorderQty > 0 ? `${item.recommendedReorderQty} units` : '—'}
                                                </td>
                                                <td className="px-4 py-3 text-center">
                                                    <Badge
                                                        variant={
                                                            item.risk === 'critical'
                                                                ? 'danger'
                                                                : item.risk === 'warning'
                                                                ? 'warning'
                                                                : 'success'
                                                        }
                                                    >
                                                        {item.risk}
                                                    </Badge>
                                                </td>
                                            </tr>
                                        ))
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </Card>

                    {/* Trending Products & Credit Risks */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                        <Card className="p-6">
                            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
                                <TrendingUp size={16} className="text-emerald-600" />
                                Demand Momentum (Last 15d vs Prior 15d)
                            </h3>
                            <div className="divide-y text-sm">
                                {(ai.trendingProducts || []).slice(0, 6).map((p) => (
                                    <div key={p.productId} className="py-2.5 flex items-center justify-between">
                                        <div>
                                            <p className="font-semibold text-gray-900">{p.name}</p>
                                            <p className="text-xs text-gray-500">30d Rev: {fmt(p.revenue30)}</p>
                                        </div>
                                        <span
                                            className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-full ${
                                                p.trendPct >= 0
                                                    ? 'bg-emerald-50 text-emerald-700'
                                                    : 'bg-red-50 text-red-700'
                                            }`}
                                        >
                                            {p.trendPct >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}
                                            {p.trendPct >= 0 ? '+' : ''}
                                            {p.trendPct}%
                                        </span>
                                    </div>
                                ))}
                            </div>
                        </Card>

                        <Card className="p-6">
                            <h3 className="text-sm font-bold text-gray-800 mb-3 flex items-center gap-2">
                                <CreditCard size={16} className="text-indigo-600" />
                                Top Credit Risk Accounts
                            </h3>
                            <div className="divide-y text-sm">
                                {(ai.creditRisks || []).length === 0 ? (
                                    <p className="text-gray-500 py-6 text-center">No outstanding customer credit balances.</p>
                                ) : (
                                    ai.creditRisks.slice(0, 6).map((c) => (
                                        <div key={c._id} className="py-2.5 flex items-center justify-between">
                                            <div>
                                                <p className="font-semibold text-gray-900">{c.displayName}</p>
                                                <p className="text-xs text-gray-500">{c.primaryContact?.phone || c.customerCode}</p>
                                            </div>
                                            <div className="text-right">
                                                <p className="font-bold text-gray-900">{fmt(c.creditStatus?.currentBalance)}</p>
                                                {c.creditStatus?.overdueAmount > 0 && (
                                                    <p className="text-xs text-red-600 font-semibold">
                                                        Overdue: {fmt(c.creditStatus.overdueAmount)}
                                                    </p>
                                                )}
                                            </div>
                                        </div>
                                    ))
                                )}
                            </div>
                        </Card>
                    </div>
                </>
            )}
        </div>
    );
}
