import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, X, Plus, Trash2, Shield, DollarSign, Clock } from 'lucide-react';
import toast from 'react-hot-toast';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import api from '../api/axios';

const fmt = (n) =>
    new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 2 }).format(n || 0);

export default function HrOperationsPage() {
    const qc = useQueryClient();
    const [tab, setTab] = useState('loans');

    const [attPolicyForm, setAttPolicyForm] = useState({ name: '', workStartTime: '08:30', workEndTime: '17:30', lateGraceMinutes: 15, latePenaltyDeductionPerDay: 0, isDefault: true });
    const [leavePolicyForm, setLeavePolicyForm] = useState({ name: '', employmentType: 'all', annual: 14, sick: 7, casual: 7, isDefault: true });

    const { data: loansRes } = useQuery({ queryKey: ['hr-loans'], queryFn: async () => (await api.get('/hr/loans')).data });
    const { data: advRes } = useQuery({ queryKey: ['hr-advances'], queryFn: async () => (await api.get('/hr/advances')).data });
    const { data: otRes } = useQuery({ queryKey: ['hr-overtime'], queryFn: async () => (await api.get('/hr/overtime')).data });
    const { data: attPolRes } = useQuery({ queryKey: ['hr-att-policies'], queryFn: async () => (await api.get('/hr/attendance-policies')).data });
    const { data: lvPolRes } = useQuery({ queryKey: ['hr-leave-policies'], queryFn: async () => (await api.get('/hr/leave-policies')).data });

    const actionMut = useMutation({
        mutationFn: async ({ url, method = 'patch', body = {} }) => (await api[method](url, body)).data,
        onSuccess: () => {
            toast.success('Updated & synced with draft payroll');
            qc.invalidateQueries({ queryKey: ['hr-loans'] });
            qc.invalidateQueries({ queryKey: ['hr-advances'] });
            qc.invalidateQueries({ queryKey: ['hr-overtime'] });
            qc.invalidateQueries({ queryKey: ['hr-att-policies'] });
            qc.invalidateQueries({ queryKey: ['hr-leave-policies'] });
        },
        onError: (err) => toast.error(err.response?.data?.message || 'Action failed'),
    });

    return (
        <div className="space-y-6">
            <PageHeader
                title="HR Operations & Policies"
                description="Manage employee loans, salary advances, overtime approvals, attendance & leave policies (Auto-Syncs with Payroll)"
            />

            <div className="flex flex-wrap gap-2 border-b pb-2">
                {[
                    { id: 'loans', label: 'Loans' },
                    { id: 'advances', label: 'Salary Advances' },
                    { id: 'overtime', label: 'Overtime' },
                    { id: 'att_policies', label: 'Attendance Policies' },
                    { id: 'leave_policies', label: 'Leave Policies' },
                ].map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        onClick={() => setTab(t.id)}
                        className={`px-4 py-2 rounded-lg text-sm font-semibold transition ${
                            tab === t.id ? 'bg-indigo-600 text-white' : 'bg-white border text-gray-700 hover:bg-gray-50'
                        }`}
                    >
                        {t.label}
                    </button>
                ))}
            </div>

            {tab === 'loans' && (
                <Card className="overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                            <tr>
                                <th className="px-4 py-3 text-left">Employee</th>
                                <th className="px-4 py-3 text-right">Amount</th>
                                <th className="px-4 py-3 text-right">Installment</th>
                                <th className="px-4 py-3 text-right">Remaining</th>
                                <th className="px-4 py-3 text-center">Status</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {(loansRes?.data || []).map((l) => (
                                <tr key={l._id}>
                                    <td className="px-4 py-3 font-semibold">{l.employeeId?.firstName} {l.employeeId?.lastName}</td>
                                    <td className="px-4 py-3 text-right">{fmt(l.amount)}</td>
                                    <td className="px-4 py-3 text-right">{fmt(l.monthlyInstallment)}</td>
                                    <td className="px-4 py-3 text-right font-bold">{fmt(l.remainingBalance)}</td>
                                    <td className="px-4 py-3 text-center"><Badge>{l.status}</Badge></td>
                                    <td className="px-4 py-3 text-right">
                                        {l.status === 'pending' && (
                                            <div className="flex justify-end gap-1">
                                                <Button size="sm" variant="primary" onClick={() => actionMut.mutate({ url: `/hr/loans/${l._id}/approve` })}><Check size={13} /></Button>
                                                <Button size="sm" variant="danger" onClick={() => actionMut.mutate({ url: `/hr/loans/${l._id}/reject` })}><X size={13} /></Button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}

            {tab === 'advances' && (
                <Card className="overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                            <tr>
                                <th className="px-4 py-3 text-left">Employee</th>
                                <th className="px-4 py-3 text-right">Amount</th>
                                <th className="px-4 py-3 text-center">Deduct Period</th>
                                <th className="px-4 py-3 text-center">Status</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {(advRes?.data || []).map((a) => (
                                <tr key={a._id}>
                                    <td className="px-4 py-3 font-semibold">{a.employeeId?.firstName} {a.employeeId?.lastName}</td>
                                    <td className="px-4 py-3 text-right font-bold">{fmt(a.amount)}</td>
                                    <td className="px-4 py-3 text-center">{a.deductMonth}/{a.deductYear}</td>
                                    <td className="px-4 py-3 text-center"><Badge>{a.status}</Badge></td>
                                    <td className="px-4 py-3 text-right">
                                        {a.status === 'pending' && (
                                            <div className="flex justify-end gap-1">
                                                <Button size="sm" variant="primary" onClick={() => actionMut.mutate({ url: `/hr/advances/${a._id}/approve` })}><Check size={13} /></Button>
                                                <Button size="sm" variant="danger" onClick={() => actionMut.mutate({ url: `/hr/advances/${a._id}/reject` })}><X size={13} /></Button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}

            {tab === 'overtime' && (
                <Card className="overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                            <tr>
                                <th className="px-4 py-3 text-left">Employee</th>
                                <th className="px-4 py-3 text-left">Date</th>
                                <th className="px-4 py-3 text-right">Hours</th>
                                <th className="px-4 py-3 text-right">Amount</th>
                                <th className="px-4 py-3 text-center">Status</th>
                                <th className="px-4 py-3 text-right">Actions</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {(otRes?.data || []).map((o) => (
                                <tr key={o._id}>
                                    <td className="px-4 py-3 font-semibold">{o.employeeId?.firstName} {o.employeeId?.lastName}</td>
                                    <td className="px-4 py-3">{new Date(o.date).toLocaleDateString('en-LK')}</td>
                                    <td className="px-4 py-3 text-right">{o.hours}h</td>
                                    <td className="px-4 py-3 text-right font-bold">{fmt(o.amount)}</td>
                                    <td className="px-4 py-3 text-center"><Badge>{o.status}</Badge></td>
                                    <td className="px-4 py-3 text-right">
                                        {o.status === 'pending' && (
                                            <div className="flex justify-end gap-1">
                                                <Button size="sm" variant="primary" onClick={() => actionMut.mutate({ url: `/hr/overtime/${o._id}/approve` })}><Check size={13} /></Button>
                                                <Button size="sm" variant="danger" onClick={() => actionMut.mutate({ url: `/hr/overtime/${o._id}/reject` })}><X size={13} /></Button>
                                            </div>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}

            {tab === 'att_policies' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card className="p-5 space-y-3">
                        <h3 className="font-bold text-sm">New Attendance Policy</h3>
                        <input type="text" placeholder="Policy Name" value={attPolicyForm.name} onChange={(e) => setAttPolicyForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                        <div className="grid grid-cols-2 gap-2">
                            <input type="time" value={attPolicyForm.workStartTime} onChange={(e) => setAttPolicyForm((f) => ({ ...f, workStartTime: e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                            <input type="time" value={attPolicyForm.workEndTime} onChange={(e) => setAttPolicyForm((f) => ({ ...f, workEndTime: e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                            <input type="number" placeholder="Grace Min" value={attPolicyForm.lateGraceMinutes} onChange={(e) => setAttPolicyForm((f) => ({ ...f, lateGraceMinutes: +e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                            <input type="number" placeholder="Late Penalty / Day (LKR)" value={attPolicyForm.latePenaltyDeductionPerDay} onChange={(e) => setAttPolicyForm((f) => ({ ...f, latePenaltyDeductionPerDay: +e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                        </div>
                        <Button variant="primary" size="sm" onClick={() => actionMut.mutate({ url: '/hr/attendance-policies', method: 'post', body: attPolicyForm })}>
                            <Plus size={14} className="mr-1" /> Save Policy
                        </Button>
                    </Card>
                    <Card className="p-5 space-y-2">
                        <h3 className="font-bold text-sm">Active Attendance Policies</h3>
                        {(attPolRes?.data || []).map((p) => (
                            <div key={p._id} className="p-3 border rounded-xl flex justify-between items-center text-xs">
                                <div>
                                    <p className="font-bold text-sm">{p.name} {p.isDefault && <Badge variant="info">Default</Badge>}</p>
                                    <p className="text-gray-500">{p.workStartTime} - {p.workEndTime} • Grace {p.lateGraceMinutes}m • Late Penalty {fmt(p.latePenaltyDeductionPerDay)}</p>
                                </div>
                                <button onClick={() => actionMut.mutate({ url: `/hr/attendance-policies/${p._id}`, method: 'delete' })} className="text-red-500 p-1"><Trash2 size={14} /></button>
                            </div>
                        ))}
                    </Card>
                </div>
            )}

            {tab === 'leave_policies' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <Card className="p-5 space-y-3">
                        <h3 className="font-bold text-sm">New Leave Policy</h3>
                        <input type="text" placeholder="Policy Name" value={leavePolicyForm.name} onChange={(e) => setLeavePolicyForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                        <div className="grid grid-cols-3 gap-2">
                            <input type="number" placeholder="Annual" value={leavePolicyForm.annual} onChange={(e) => setLeavePolicyForm((f) => ({ ...f, annual: +e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                            <input type="number" placeholder="Sick" value={leavePolicyForm.sick} onChange={(e) => setLeavePolicyForm((f) => ({ ...f, sick: +e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                            <input type="number" placeholder="Casual" value={leavePolicyForm.casual} onChange={(e) => setLeavePolicyForm((f) => ({ ...f, casual: +e.target.value }))} className="px-3 py-2 border rounded-lg text-sm" />
                        </div>
                        <Button
                            variant="primary"
                            size="sm"
                            onClick={() =>
                                actionMut.mutate({
                                    url: '/hr/leave-policies',
                                    method: 'post',
                                    body: {
                                        name: leavePolicyForm.name,
                                        employmentType: leavePolicyForm.employmentType,
                                        isDefault: leavePolicyForm.isDefault,
                                        quotas: {
                                            annual: leavePolicyForm.annual,
                                            sick: leavePolicyForm.sick,
                                            casual: leavePolicyForm.casual,
                                        },
                                    },
                                })
                            }
                        >
                            <Plus size={14} className="mr-1" /> Save Leave Policy
                        </Button>
                    </Card>
                    <Card className="p-5 space-y-2">
                        <h3 className="font-bold text-sm">Active Leave Policies</h3>
                        {(lvPolRes?.data || []).map((p) => (
                            <div key={p._id} className="p-3 border rounded-xl flex justify-between items-center text-xs">
                                <div>
                                    <p className="font-bold text-sm">{p.name} {p.isDefault && <Badge variant="info">Default</Badge>}</p>
                                    <p className="text-gray-500">Annual: {p.quotas?.annual} • Sick: {p.quotas?.sick} • Casual: {p.quotas?.casual}</p>
                                </div>
                                <button onClick={() => actionMut.mutate({ url: `/hr/leave-policies/${p._id}`, method: 'delete' })} className="text-red-500 p-1"><Trash2 size={14} /></button>
                            </div>
                        ))}
                    </Card>
                </div>
            )}
        </div>
    );
}
