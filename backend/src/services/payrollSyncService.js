import Payroll from '../models/Payroll.js';
import Employee from '../models/Employee.js';
import Attendance from '../models/Attendance.js';
import AttendancePolicy from '../models/AttendancePolicy.js';
import LeaveRequest from '../models/LeaveRequest.js';
import Holiday from '../models/Holiday.js';
import Loan from '../models/Loan.js';
import Advance from '../models/Advance.js';
import Overtime from '../models/Overtime.js';
import SalesOrder from '../models/SalesOrder.js';
import { calculatePayslip } from './payrollCalculator.js';

export const countWorkingDays = async (year, month) => {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0);

    const holidays = await Holiday.find({
        date: { $gte: start, $lte: end },
        type: { $in: ['public', 'national', 'poya', 'religious'] },
    }).select('date');

    const holidayDates = new Set(holidays.map((h) => new Date(h.date).toDateString()));

    let count = 0;
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
        if (d.getDay() === 0) continue; // Skip Sundays
        if (holidayDates.has(d.toDateString())) continue;
        count++;
    }
    return Math.max(1, count);
};

export const getEmployeeMonthAttendance = async (employeeId, year, month) => {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);

    const records = await Attendance.find({
        employeeId,
        date: { $gte: start, $lte: end },
    });

    let daysPresent = 0;
    let daysAbsent = 0;
    let halfDays = 0;
    let lateDays = 0;
    let overtimeMinutes = 0;

    records.forEach((r) => {
        if (r.status === 'present') daysPresent++;
        else if (r.status === 'late') {
            daysPresent++;
            lateDays++;
        } else if (r.status === 'half_day') halfDays++;
        else if (r.status === 'absent') daysAbsent++;
        overtimeMinutes += r.overtimeMinutes || 0;
    });

    const approvedLeaves = await LeaveRequest.find({
        employeeId,
        status: 'approved',
        fromDate: { $lte: end },
        toDate: { $gte: start },
    });

    let leaveDays = 0;
    let unpaidLeaveDays = 0;
    approvedLeaves.forEach((l) => {
        const lFrom = new Date(Math.max(l.fromDate, start));
        const lTo = new Date(Math.min(l.toDate, end));
        const overlapDays = Math.max(0, Math.floor((lTo - lFrom) / (1000 * 60 * 60 * 24)) + 1);
        const actualDays = l.isHalfDay ? Math.min(0.5, overlapDays) : overlapDays;
        leaveDays += actualDays;
        if (l.leaveType === 'unpaid') unpaidLeaveDays += actualDays;
    });

    return {
        daysPresent: daysPresent + halfDays * 0.5,
        daysAbsent,
        lateDays,
        leaveDays,
        unpaidLeaveDays,
        overtimeHours: +(overtimeMinutes / 60).toFixed(2),
    };
};

const getEmployeeCommission = async (userId, year, month, rate = 0) => {
    if (!userId || rate <= 0) return 0;
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);

    const orders = await SalesOrder.find({
        salesRepId: userId,
        status: { $in: ['invoiced', 'completed'] },
        orderDate: { $gte: start, $lte: end },
    });

    const totalSales = orders.reduce((sum, order) => sum + (order.grandTotal || 0), 0);
    return +(totalSales * (rate / 100)).toFixed(2);
};

export const computeEmployeePayslipSnapshot = async ({
    emp,
    year,
    month,
    workingDays,
    overtimeRatePerHour = 0,
}) => {
    const start = new Date(year, month - 1, 1);
    const end = new Date(year, month, 0, 23, 59, 59);

    const [attendance, commission, loans, advances, approvedOvertime, policy] = await Promise.all([
        getEmployeeMonthAttendance(emp._id, year, month),
        getEmployeeCommission(emp.userId, year, month, emp.commissionRate || 0),
        Loan.find({
            employeeId: emp._id,
            status: { $in: ['approved', 'active'] },
            remainingBalance: { $gt: 0 },
            $or: [
                { startYear: { $lt: year } },
                { startYear: year, startMonth: { $lte: month } },
            ],
        }),
        Advance.find({
            employeeId: emp._id,
            status: 'approved',
            deductYear: year,
            deductMonth: month,
        }),
        Overtime.find({
            employeeId: emp._id,
            status: 'approved',
            date: { $gte: start, $lte: end },
        }),
        AttendancePolicy.findOne({
            $or: [{ departmentId: emp.departmentId }, { isDefault: true }],
            isActive: true,
        }).sort({ departmentId: -1 }),
    ]);

    const structureEarnings = [];
    if (emp.salaryStructureId?.components) {
        emp.salaryStructureId.components
            .filter((c) => c.type === 'earning')
            .forEach((c) => {
                let amount = 0;
                if (c.calculationType === 'fixed') amount = c.amount || 0;
                else if (c.calculationType === 'percentage_of_basic') amount = (emp.basicSalary * (c.percentage || 0)) / 100;
                structureEarnings.push({
                    name: c.name,
                    amount,
                    type: 'allowance',
                    isTaxable: c.isTaxable !== false,
                    isEpfable: true,
                });
            });
    }

    if (commission > 0) {
        structureEarnings.push({
            name: 'Sales Commission',
            amount: commission,
            type: 'bonus',
            isTaxable: true,
            isEpfable: false,
        });
    }

    // Approved Overtime Requests
    const approvedOtAmount = approvedOvertime.reduce((sum, ot) => {
        if (ot.amount && ot.amount > 0) return sum + ot.amount;
        const baseHourly = emp.basicSalary / (workingDays * 8);
        return sum + ot.hours * (ot.hourlyRate || baseHourly * (ot.rateMultiplier || 1.5));
    }, 0);

    if (approvedOtAmount > 0) {
        structureEarnings.push({
            name: 'Approved Overtime',
            amount: +approvedOtAmount.toFixed(2),
            type: 'overtime',
            isTaxable: true,
            isEpfable: false,
        });
    }

    // Deductions: Loans, Advances, and Attendance Penalties
    const otherDeductions = [];
    let loanDeducted = 0;
    for (const loan of loans) {
        const inst = Math.min(loan.monthlyInstallment || 0, loan.remainingBalance || 0);
        if (inst > 0) {
            loanDeducted += inst;
            otherDeductions.push({ name: 'Loan Installment', amount: +inst.toFixed(2), type: 'loan' });
        }
    }

    let advanceDeducted = 0;
    for (const adv of advances) {
        if (adv.amount > 0) {
            advanceDeducted += adv.amount;
            otherDeductions.push({ name: 'Salary Advance', amount: +adv.amount.toFixed(2), type: 'advance' });
        }
    }

    if (policy?.latePenaltyDeductionPerDay > 0 && attendance.lateDays > 0) {
        otherDeductions.push({
            name: `Late Penalty (${attendance.lateDays}d)`,
            amount: +(policy.latePenaltyDeductionPerDay * attendance.lateDays).toFixed(2),
            type: 'late_penalty',
        });
    }

    if (policy?.absentDeductionPerDay > 0 && attendance.daysAbsent > 0) {
        otherDeductions.push({
            name: `Absent Deduction (${attendance.daysAbsent}d)`,
            amount: +(policy.absentDeductionPerDay * attendance.daysAbsent).toFixed(2),
            type: 'absent',
        });
    }

    const calc = calculatePayslip({
        basicSalary: emp.basicSalary,
        earnings: structureEarnings,
        otherDeductions,
        attendance: {
            workingDays,
            daysPresent: attendance.daysPresent,
            unpaidLeaveDays: attendance.unpaidLeaveDays,
            overtimeHours: attendance.overtimeHours,
        },
        overtimeRate: overtimeRatePerHour,
    });

    const epfEnabled = emp.epfEtfEnrolled !== false;
    const epfEmployee = epfEnabled ? calc.epfEmployeeContribution : 0;
    const epfEmployer = epfEnabled ? calc.epfEmployerContribution : 0;
    const etf = epfEnabled ? calc.etfContribution : 0;

    return {
        employeeId: emp._id,
        employeeCode: emp.employeeCode,
        employeeName: emp.fullName,
        workingDays,
        daysPresent: attendance.daysPresent,
        daysAbsent: attendance.daysAbsent,
        leaveDays: attendance.leaveDays,
        unpaidLeaveDays: attendance.unpaidLeaveDays,
        overtimeHours: attendance.overtimeHours,
        basicSalary: emp.basicSalary,
        earnings: calc.earnings,
        grossEarnings: calc.grossEarnings,
        deductions: epfEnabled
            ? calc.deductions
            : calc.deductions.filter((d) => d.type !== 'epf'),
        totalDeductions: epfEnabled
            ? calc.totalDeductions
            : +(calc.totalDeductions - calc.epfEmployeeContribution).toFixed(2),
        epfEmployeeContribution: epfEmployee,
        epfEmployerContribution: epfEmployer,
        etfContribution: etf,
        apitAmount: calc.apitAmount,
        advanceDeducted: +advanceDeducted.toFixed(2),
        loanDeducted: +loanDeducted.toFixed(2),
        netPay: epfEnabled
            ? calc.netPay
            : +(calc.netPay + calc.epfEmployeeContribution).toFixed(2),
        paymentStatus: 'pending',
    };
};

/**
 * Auto-sync any 'draft' payroll for (year, month) when attendance/leaves/loans/advances/overtime change.
 */
export const triggerPayrollSync = async (year, month) => {
    try {
        const draftPayroll = await Payroll.findOne({
            periodYear: Number(year),
            periodMonth: Number(month),
            status: 'draft',
            deletedAt: null,
        });
        if (!draftPayroll) return null;

        const workingDays = await countWorkingDays(Number(year), Number(month));
        const employees = await Employee.find({
            status: { $in: ['active', 'on_leave', 'probation'] },
            basicSalary: { $gt: 0 },
        }).populate('salaryStructureId');

        const updatedPayslips = [];
        for (const emp of employees) {
            const snap = await computeEmployeePayslipSnapshot({
                emp,
                year: Number(year),
                month: Number(month),
                workingDays,
            });
            updatedPayslips.push(snap);
        }

        draftPayroll.payslips = updatedPayslips;
        await draftPayroll.save();
        return draftPayroll;
    } catch (err) {
        console.warn('Payroll auto-sync skipped:', err.message);
        return null;
    }
};
