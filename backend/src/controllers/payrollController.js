import asyncHandler from 'express-async-handler';
import Payroll from '../models/Payroll.js';
import Employee from '../models/Employee.js';
import {
    countWorkingDays,
    getEmployeeMonthAttendance,
    computeEmployeePayslipSnapshot,
} from '../services/payrollSyncService.js';

/**
 * POST /api/payroll/process
 * Process monthly payroll — generate payslips for all active employees
 */
export const processPayroll = asyncHandler(async (req, res) => {
    const { periodMonth, periodYear, includeEmployeeIds, overtimeRatePerHour = 0 } = req.body;

    if (!periodMonth || !periodYear) {
        res.status(400); throw new Error('periodMonth and periodYear are required');
    }

    // Check if payroll for this period already exists
    const existing = await Payroll.findOne({ periodMonth, periodYear, deletedAt: null });
    if (existing && existing.status !== 'draft') {
        res.status(400); throw new Error(`Payroll for ${periodMonth}/${periodYear} already ${existing.status}`);
    }

    // Delete old draft if exists
    if (existing) await Payroll.deleteOne({ _id: existing._id });

    // Get active employees
    const filter = { status: { $in: ['active', 'on_leave', 'probation'] } };
    if (includeEmployeeIds?.length) filter._id = { $in: includeEmployeeIds };

    const employees = await Employee.find(filter).populate('salaryStructureId');
    if (employees.length === 0) {
        res.status(400); throw new Error('No active employees found for payroll');
    }

    const workingDays = await countWorkingDays(periodYear, periodMonth);

    const payslips = [];

    for (const emp of employees) {
        if (!emp.basicSalary || emp.basicSalary <= 0) continue; // skip if no basic salary set

        const snap = await computeEmployeePayslipSnapshot({
            emp,
            year: periodYear,
            month: periodMonth,
            workingDays,
            overtimeRatePerHour,
        });
        payslips.push(snap);
    }

    const periodStartDate = new Date(periodYear, periodMonth - 1, 1);
    const periodEndDate = new Date(periodYear, periodMonth, 0);

    const payroll = new Payroll({
        periodMonth, periodYear, periodStartDate, periodEndDate,
        payslips,
        status: 'processed',
        processedAt: new Date(),
        processedBy: req.user._id,
        createdBy: req.user._id,
    });
    await payroll.save();

    res.status(201).json({ success: true, data: payroll });
});

export const getPayrolls = asyncHandler(async (req, res) => {
    const { year, status, page = 1, limit = 12 } = req.query;
    const filter = {};
    if (year) filter.periodYear = Number(year);
    if (status) filter.status = status;

    const skip = (Number(page) - 1) * Number(limit);

    const [list, total] = await Promise.all([
        Payroll.find(filter)
            .select('-payslips') // exclude payslips for list view
            .sort({ periodYear: -1, periodMonth: -1 })
            .skip(skip).limit(Number(limit)),
        Payroll.countDocuments(filter),
    ]);

    res.json({
        success: true, count: list.length, total,
        page: Number(page), totalPages: Math.ceil(total / Number(limit)),
        data: list,
    });
});

export const getPayrollById = asyncHandler(async (req, res) => {
    const p = await Payroll.findById(req.params.id)
        .populate('processedBy', 'firstName lastName')
        .populate('approvedBy', 'firstName lastName');
    if (!p) { res.status(404); throw new Error('Payroll not found'); }
    res.json({ success: true, data: p });
});

export const approvePayroll = asyncHandler(async (req, res) => {
    const p = await Payroll.findById(req.params.id);
    if (!p) { res.status(404); throw new Error('Payroll not found'); }
    if (p.status !== 'processed') {
        res.status(400); throw new Error(`Cannot approve payroll with status '${p.status}'`);
    }
    p.status = 'approved';
    p.approvedBy = req.user._id;
    p.approvedAt = new Date();
    await p.save();
    res.json({ success: true, data: p });
});

export const markPayrollPaid = asyncHandler(async (req, res) => {
    const p = await Payroll.findById(req.params.id);
    if (!p) { res.status(404); throw new Error('Payroll not found'); }
    if (p.status !== 'approved') {
        res.status(400); throw new Error('Payroll must be approved before marking paid');
    }
    p.status = 'paid';
    p.paidAt = new Date();
    p.payslips.forEach((ps) => {
        ps.paymentStatus = 'paid';
        ps.paidAt = new Date();
    });
    await p.save();

    // Auto-create Expense record for salary payout
    try {
        const totalNetPay = p.payslips.reduce((sum, ps) => sum + (ps.netPay || 0), 0);
        if (totalNetPay > 0) {
            await Expense.create({
                date: p.paidAt || new Date(),
                category: 'Salary',
                amount: +totalNetPay.toFixed(2),
                paymentMethod: 'bank_transfer',
                reference: p.payrollNumber,
                description: `Payroll ${p.payrollNumber} — ${p.periodMonth}/${p.periodYear} (${p.payslips.length} employees)`,
                status: 'paid',
                createdBy: req.user._id,
            });
        }
    } catch (expErr) {
        console.warn('Could not auto-create salary expense:', expErr.message);
    }

    res.json({ success: true, data: p });
});


export const getEmployeePayslip = asyncHandler(async (req, res) => {
    const { payrollId, employeeId } = req.params;
    const p = await Payroll.findById(payrollId);
    if (!p) { res.status(404); throw new Error('Payroll not found'); }

    const payslip = p.payslips.find((ps) => ps.employeeId.toString() === employeeId);
    if (!payslip) { res.status(404); throw new Error('Payslip not found for this employee'); }

    const employee = await Employee.findById(employeeId).populate('departmentId designationId');

    res.json({
        success: true,
        data: {
            payslip,
            payroll: {
                payrollNumber: p.payrollNumber,
                periodMonth: p.periodMonth,
                periodYear: p.periodYear,
                periodStartDate: p.periodStartDate,
                periodEndDate: p.periodEndDate,
            },
            employee: {
                firstName: employee?.firstName,
                lastName: employee?.lastName,
                employeeCode: employee?.employeeCode,
                department: employee?.departmentId?.name,
                designation: employee?.designationId?.name,
                epfNumber: employee?.epfNumber,
                bankDetails: employee?.bankDetails,
            },
        },
    });
});

/**
 * Preview calculation for a single employee (doesn't save)
 */
export const previewPayslip = asyncHandler(async (req, res) => {
    const { employeeId, periodMonth, periodYear, overtimeRatePerHour = 0 } = req.body;

    const emp = await Employee.findById(employeeId).populate('salaryStructureId');
    if (!emp) { res.status(404); throw new Error('Employee not found'); }

    const workingDays = await countWorkingDays(periodYear, periodMonth);
    const [attendance, calc] = await Promise.all([
        getEmployeeMonthAttendance(emp._id, periodYear, periodMonth),
        computeEmployeePayslipSnapshot({ emp, year: periodYear, month: periodMonth, workingDays, overtimeRatePerHour }),
    ]);

    res.json({
        success: true,
        data: { employee: emp, workingDays, attendance, calculation: calc },
    });
});

/**
 * GET /api/payroll/my
 * Get payslips belonging to the currently logged-in employee
 */
export const getMyPayslips = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) {
        return res.json({ success: true, data: [] });
    }

    const payrolls = await Payroll.find({
        'payslips.employeeId': emp._id,
        status: { $in: ['processed', 'approved', 'paid', 'closed'] },
    }).sort({ periodYear: -1, periodMonth: -1 });

    const mySlips = payrolls.map((pr) => {
        const slip = pr.payslips.find((p) => p.employeeId.toString() === emp._id.toString());
        return {
            payrollId: pr._id,
            payrollNumber: pr.payrollNumber,
            periodMonth: pr.periodMonth,
            periodYear: pr.periodYear,
            payrollStatus: pr.status,
            employeeId: emp._id,
            ...slip?.toObject?.(),
        };
    });

    res.json({ success: true, data: mySlips });
});