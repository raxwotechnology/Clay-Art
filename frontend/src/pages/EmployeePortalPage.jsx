import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
    Clock, Coffee, LogIn, LogOut, Calendar, FileText, DollarSign,
    Plus, CheckCircle2, AlertCircle
} from 'lucide-react';
import toast from 'react-hot-toast';

import PageHeader from '../components/ui/PageHeader';
import Card from '../components/ui/Card';
import Button from '../components/ui/Button';
import Badge from '../components/ui/Badge';
import Modal from '../components/ui/Modal';
import api from '../api/axios';

const fmt = (n) =>
    new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 2 }).format(n || 0);

const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export default function EmployeePortalPage() {
    const navigate = useNavigate();
    const qc = useQueryClient();
    const [tab, setTab] = useState('attendance');

    // Quick Leave Modal
    const [isLeaveOpen, setIsLeaveOpen] = useState(false);
    const [leaveForm, setLeaveForm] = useState({
        leaveType: 'annual',
        fromDate: new Date().toISOString().slice(0, 10),
        toDate: new Date().toISOString().slice(0, 10),
        reason: '',
    });

    // Quick Request Modal (Advance / Loan / OT)
    const [requestModal, setRequestModal] = useState(null); // 'advance' | 'loan' | 'overtime'
    const [reqForm, setReqForm] = useState({
        amount: '',
        monthlyInstallment: '',
        hours: '',
        date: new Date().toISOString().slice(0, 10),
        reason: '',
    });

    const { data: todayRes } = useQuery({
        queryKey: ['hr-today'],
        queryFn: async () => (await api.get('/hr/attendance/today')).data,
    });
    const { data: myAttRes } = useQuery({
        queryKey: ['hr-my-att'],
        queryFn: async () => (await api.get('/hr/attendance/my')).data,
    });
    const { data: myLeaveBalRes } = useQuery({
        queryKey: ['hr-my-leave-bal'],
        queryFn: async () => (await api.get('/hr/leaves/my-balance')).data,
    });
    const { data: myLoansRes } = useQuery({
        queryKey: ['hr-my-loans'],
        queryFn: async () => (await api.get('/hr/loans?mine=true')).data,
    });
    const { data: myAdvRes } = useQuery({
        queryKey: ['hr-my-advances'],
        queryFn: async () => (await api.get('/hr/advances?mine=true')).data,
    });
    const { data: myOtRes } = useQuery({
        queryKey: ['hr-my-overtime'],
        queryFn: async () => (await api.get('/hr/overtime?mine=true')).data,
    });
    const { data: myPayslipsRes } = useQuery({
        queryKey: ['hr-my-payslips'],
        queryFn: async () => (await api.get('/payroll/my')).data,
    });

    const clockAction = useMutation({
        mutationFn: async (action) => (await api.post(`/hr/attendance/${action}`)).data,
        onSuccess: (res) => {
            toast.success(res.message || 'Updated');
            qc.invalidateQueries({ queryKey: ['hr-today'] });
            qc.invalidateQueries({ queryKey: ['hr-my-att'] });
        },
        onError: (err) => toast.error(err.response?.data?.message || 'Action failed'),
    });

    const applyLeave = useMutation({
        mutationFn: async () => {
            const empId = todayRes?.employee?._id;
            if (!empId) throw new Error('Employee profile not linked');
            return (await api.post('/hr/leaves', { ...leaveForm, employeeId: empId })).data;
        },
        onSuccess: () => {
            toast.success('Leave request submitted');
            setIsLeaveOpen(false);
            qc.invalidateQueries({ queryKey: ['hr-my-leave-bal'] });
        },
        onError: (err) => toast.error(err.response?.data?.message || err.message || 'Failed'),
    });

    const submitExtraReq = useMutation({
        mutationFn: async () => {
            const now = new Date();
            if (requestModal === 'advance') {
                return (await api.post('/hr/advances', {
                    amount: +reqForm.amount,
                    deductMonth: now.getMonth() + 1,
                    deductYear: now.getFullYear(),
                    reason: reqForm.reason,
                })).data;
            }
            if (requestModal === 'loan') {
                return (await api.post('/hr/loans', {
                    amount: +reqForm.amount,
                    monthlyInstallment: +reqForm.monthlyInstallment || +reqForm.amount,
                    startMonth: now.getMonth() + 1,
                    startYear: now.getFullYear(),
                    reason: reqForm.reason,
                })).data;
            }
            return (await api.post('/hr/overtime', {
                date: reqForm.date,
                hours: +reqForm.hours,
                reason: reqForm.reason,
            })).data;
        },
        onSuccess: () => {
            toast.success('Request submitted for approval');
            setRequestModal(null);
            qc.invalidateQueries({ queryKey: ['hr-my-loans'] });
            qc.invalidateQueries({ queryKey: ['hr-my-advances'] });
            qc.invalidateQueries({ queryKey: ['hr-my-overtime'] });
        },
        onError: (err) => toast.error(err.response?.data?.message || 'Failed'),
    });

    const today = todayRes?.data;
    const hasProfile = todayRes?.hasEmployeeProfile !== false;
    const openBreak = (today?.breakTimes || []).some((b) => b.startTime && !b.endTime);

    return (
        <div className="space-y-6">
            <PageHeader
                title="Employee Self-Service Portal"
                description="Clock in/out, track breaks, check leave balances, request loans/advances/OT, and download payslips"
            />

            {!hasProfile && (
                <Card className="p-4 bg-amber-50 border-amber-200 flex items-center gap-3 text-sm text-amber-900">
                    <AlertCircle size={18} />
                    <span>
                        No Employee profile is linked to your User login yet. Ask your Admin to link your User account in{' '}
                        <strong>HR & Payroll → Employees</strong> to enable Clock-In and Payslips.
                    </span>
                </Card>
            )}

            {/* Clock-In / Break / Clock-Out Widget */}
            <Card className="p-6 bg-gradient-to-r from-slate-900 to-indigo-950 text-white">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div>
                        <p className="text-xs uppercase tracking-wider text-indigo-300 font-semibold">Today&apos;s Attendance</p>
                        <h2 className="text-2xl font-bold mt-1">
                            {today?.checkOutTime
                                ? 'Shift Completed'
                                : openBreak
                                ? 'On Break'
                                : today?.checkInTime
                                ? 'Clocked In'
                                : 'Not Clocked In Yet'}
                        </h2>
                        <div className="flex flex-wrap gap-4 text-xs text-slate-300 mt-2">
                            <span>In: {today?.checkInTime ? new Date(today.checkInTime).toLocaleTimeString('en-LK') : '—'}</span>
                            <span>Out: {today?.checkOutTime ? new Date(today.checkOutTime).toLocaleTimeString('en-LK') : '—'}</span>
                            <span>Break: {today?.breakMinutes || 0} min</span>
                            <span>Worked: {((today?.totalWorkedMinutes || 0) / 60).toFixed(2)} hrs</span>
                        </div>
                    </div>

                    <div className="flex flex-wrap gap-2">
                        {!today?.checkInTime && (
                            <Button
                                variant="primary"
                                className="bg-emerald-500 hover:bg-emerald-600 text-white"
                                disabled={!hasProfile || clockAction.isPending}
                                onClick={() => clockAction.mutate('clock-in')}
                            >
                                <LogIn size={16} className="mr-1.5" /> Clock In
                            </Button>
                        )}
                        {today?.checkInTime && !today?.checkOutTime && (
                            <>
                                {!openBreak ? (
                                    <Button
                                        variant="outline"
                                        className="border-amber-400 text-amber-300 hover:bg-amber-500/20"
                                        onClick={() => clockAction.mutate('break/start')}
                                    >
                                        <Coffee size={16} className="mr-1.5" /> Start Break
                                    </Button>
                                ) : (
                                    <Button
                                        variant="primary"
                                        className="bg-amber-500 hover:bg-amber-600 text-white"
                                        onClick={() => clockAction.mutate('break/end')}
                                    >
                                        <Coffee size={16} className="mr-1.5" /> End Break
                                    </Button>
                                )}
                                <Button
                                    variant="danger"
                                    onClick={() => clockAction.mutate('clock-out')}
                                >
                                    <LogOut size={16} className="mr-1.5" /> Clock Out
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </Card>

            {/* Tabs */}
            <div className="flex flex-wrap gap-2 border-b pb-2">
                {[
                    { id: 'attendance', label: 'My Attendance' },
                    { id: 'leaves', label: 'Leave Balances & Apply' },
                    { id: 'requests', label: 'Loans, Advances & OT' },
                    { id: 'payslips', label: 'My Payslips' },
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

            {tab === 'attendance' && (
                <Card className="overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                            <tr>
                                <th className="px-4 py-3 text-left">Date</th>
                                <th className="px-4 py-3 text-left">Clock In</th>
                                <th className="px-4 py-3 text-left">Clock Out</th>
                                <th className="px-4 py-3 text-right">Break</th>
                                <th className="px-4 py-3 text-right">Worked</th>
                                <th className="px-4 py-3 text-center">Status</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {(myAttRes?.data || []).map((a) => (
                                <tr key={a._id}>
                                    <td className="px-4 py-3 font-medium">{new Date(a.date).toLocaleDateString('en-LK')}</td>
                                    <td className="px-4 py-3">{a.checkInTime ? new Date(a.checkInTime).toLocaleTimeString('en-LK') : '—'}</td>
                                    <td className="px-4 py-3">{a.checkOutTime ? new Date(a.checkOutTime).toLocaleTimeString('en-LK') : '—'}</td>
                                    <td className="px-4 py-3 text-right">{a.breakMinutes || 0}m</td>
                                    <td className="px-4 py-3 text-right font-semibold">{((a.totalWorkedMinutes || 0) / 60).toFixed(2)}h</td>
                                    <td className="px-4 py-3 text-center"><Badge>{a.status}</Badge></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}

            {tab === 'leaves' && (
                <div className="space-y-4">
                    <div className="flex justify-between items-center">
                        <p className="text-sm text-gray-600">
                            Active Policy: <strong>{myLeaveBalRes?.data?.policyName || 'Standard'}</strong>
                        </p>
                        <Button variant="primary" size="sm" onClick={() => setIsLeaveOpen(true)} disabled={!hasProfile}>
                            <Plus size={14} className="mr-1" /> Apply Leave
                        </Button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        {Object.entries(myLeaveBalRes?.data?.quotas || {}).map(([type, quota]) => {
                            const used = myLeaveBalRes?.data?.used?.[type] || 0;
                            return (
                                <Card key={type} className="p-4">
                                    <p className="text-xs uppercase font-bold text-gray-400">{type.replace('_', ' ')}</p>
                                    <p className="text-2xl font-black text-gray-900 mt-1">{Math.max(0, quota - used)} <span className="text-xs font-normal text-gray-500">/ {quota}</span></p>
                                    <p className="text-xs text-gray-500 mt-1">Used: {used} day(s)</p>
                                </Card>
                            );
                        })}
                    </div>
                </div>
            )}

            {tab === 'requests' && (
                <div className="space-y-4">
                    <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="outline" onClick={() => setRequestModal('advance')} disabled={!hasProfile}>
                            <Plus size={14} className="mr-1" /> Request Salary Advance
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRequestModal('loan')} disabled={!hasProfile}>
                            <Plus size={14} className="mr-1" /> Request Loan
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => setRequestModal('overtime')} disabled={!hasProfile}>
                            <Plus size={14} className="mr-1" /> Log Overtime
                        </Button>
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                        <Card className="p-4">
                            <h3 className="text-sm font-bold mb-2">My Advances</h3>
                            {(myAdvRes?.data || []).map((a) => (
                                <div key={a._id} className="py-2 border-b last:border-0 flex justify-between text-xs">
                                    <span>{fmt(a.amount)} ({a.deductMonth}/{a.deductYear})</span>
                                    <Badge>{a.status}</Badge>
                                </div>
                            ))}
                        </Card>
                        <Card className="p-4">
                            <h3 className="text-sm font-bold mb-2">My Loans</h3>
                            {(myLoansRes?.data || []).map((l) => (
                                <div key={l._id} className="py-2 border-b last:border-0 flex justify-between text-xs">
                                    <span>{fmt(l.amount)} (Bal: {fmt(l.remainingBalance)})</span>
                                    <Badge>{l.status}</Badge>
                                </div>
                            ))}
                        </Card>
                        <Card className="p-4">
                            <h3 className="text-sm font-bold mb-2">My Overtime</h3>
                            {(myOtRes?.data || []).map((o) => (
                                <div key={o._id} className="py-2 border-b last:border-0 flex justify-between text-xs">
                                    <span>{new Date(o.date).toLocaleDateString('en-LK')} ({o.hours}h)</span>
                                    <Badge>{o.status}</Badge>
                                </div>
                            ))}
                        </Card>
                    </div>
                </div>
            )}

            {tab === 'payslips' && (
                <Card className="overflow-hidden">
                    <table className="w-full text-sm">
                        <thead className="bg-gray-50 border-b text-xs uppercase text-gray-500">
                            <tr>
                                <th className="px-4 py-3 text-left">Period</th>
                                <th className="px-4 py-3 text-left">Payroll #</th>
                                <th className="px-4 py-3 text-right">Gross</th>
                                <th className="px-4 py-3 text-right">Deductions</th>
                                <th className="px-4 py-3 text-right">Net Pay</th>
                                <th className="px-4 py-3 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y">
                            {(myPayslipsRes?.data || []).map((ps) => (
                                <tr key={ps.payrollId}>
                                    <td className="px-4 py-3 font-semibold">{monthNames[ps.periodMonth - 1]} {ps.periodYear}</td>
                                    <td className="px-4 py-3 font-mono text-xs">{ps.payrollNumber}</td>
                                    <td className="px-4 py-3 text-right">{fmt(ps.grossEarnings)}</td>
                                    <td className="px-4 py-3 text-right text-red-600">{fmt(ps.totalDeductions)}</td>
                                    <td className="px-4 py-3 text-right font-bold text-emerald-700">{fmt(ps.netPay)}</td>
                                    <td className="px-4 py-3 text-right">
                                        <Button size="sm" variant="outline" onClick={() => navigate(`/payroll/${ps.payrollId}/payslip/${ps.employeeId}`)}>
                                            <FileText size={13} className="mr-1" /> View / PDF
                                        </Button>
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </Card>
            )}

            {/* Leave Apply Modal */}
            <Modal isOpen={isLeaveOpen} onClose={() => setIsLeaveOpen(false)} title="Apply for Leave" size="sm">
                <div className="p-6 space-y-4">
                    <select
                        value={leaveForm.leaveType}
                        onChange={(e) => setLeaveForm((f) => ({ ...f, leaveType: e.target.value }))}
                        className="w-full px-3 py-2 border rounded-lg text-sm"
                    >
                        <option value="annual">Annual Leave</option>
                        <option value="sick">Sick / Medical Leave</option>
                        <option value="casual">Casual Leave</option>
                        <option value="unpaid">No-Pay / Unpaid Leave</option>
                    </select>
                    <input type="date" value={leaveForm.fromDate} onChange={(e) => setLeaveForm((f) => ({ ...f, fromDate: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                    <input type="date" value={leaveForm.toDate} onChange={(e) => setLeaveForm((f) => ({ ...f, toDate: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                    <input type="text" placeholder="Reason" value={leaveForm.reason} onChange={(e) => setLeaveForm((f) => ({ ...f, reason: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setIsLeaveOpen(false)}>Cancel</Button>
                        <Button variant="primary" loading={applyLeave.isPending} onClick={() => applyLeave.mutate()}>Submit</Button>
                    </div>
                </div>
            </Modal>

            {/* Request Modal */}
            <Modal isOpen={!!requestModal} onClose={() => setRequestModal(null)} title={`New ${requestModal || ''} Request`} size="sm">
                <div className="p-6 space-y-4">
                    {requestModal !== 'overtime' ? (
                        <>
                            <input type="number" placeholder="Amount (LKR)" value={reqForm.amount} onChange={(e) => setReqForm((f) => ({ ...f, amount: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                            {requestModal === 'loan' && (
                                <input type="number" placeholder="Monthly Installment (LKR)" value={reqForm.monthlyInstallment} onChange={(e) => setReqForm((f) => ({ ...f, monthlyInstallment: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                            )}
                        </>
                    ) : (
                        <>
                            <input type="date" value={reqForm.date} onChange={(e) => setReqForm((f) => ({ ...f, date: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                            <input type="number" step="0.5" placeholder="Hours (e.g. 2.5)" value={reqForm.hours} onChange={(e) => setReqForm((f) => ({ ...f, hours: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                        </>
                    )}
                    <input type="text" placeholder="Reason / Notes" value={reqForm.reason} onChange={(e) => setReqForm((f) => ({ ...f, reason: e.target.value }))} className="w-full px-3 py-2 border rounded-lg text-sm" />
                    <div className="flex justify-end gap-2">
                        <Button variant="outline" onClick={() => setRequestModal(null)}>Cancel</Button>
                        <Button variant="primary" loading={submitExtraReq.isPending} onClick={() => submitExtraReq.mutate()}>Submit</Button>
                    </div>
                </div>
            </Modal>
        </div>
    );
}
