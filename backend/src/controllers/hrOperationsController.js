import asyncHandler from 'express-async-handler';
import Employee from '../models/Employee.js';
import Attendance from '../models/Attendance.js';
import AttendancePolicy from '../models/AttendancePolicy.js';
import LeavePolicy from '../models/LeavePolicy.js';
import LeaveRequest from '../models/LeaveRequest.js';
import Loan from '../models/Loan.js';
import Advance from '../models/Advance.js';
import Overtime from '../models/Overtime.js';
import { computeAttendanceHours } from '../utils/attendanceHours.js';
import { triggerPayrollSync } from '../services/payrollSyncService.js';

const getTodayRange = () => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date();
    end.setHours(23, 59, 59, 999);
    return { start, end };
};

const getPolicyForAttendance = async (employee) => {
    if (!employee) return AttendancePolicy.findOne({ isDefault: true, isActive: true });
    return (
        (await AttendancePolicy.findOne({ departmentId: employee.departmentId, isActive: true })) ||
        (await AttendancePolicy.findOne({ isDefault: true, isActive: true }))
    );
};

export const getLeavePolicyForEmployee = async (employee) => {
    if (!employee) return LeavePolicy.findOne({ isDefault: true, isActive: true });
    return (
        (await LeavePolicy.findOne({ employeeId: employee._id, isActive: true })) ||
        (await LeavePolicy.findOne({
            departmentId: employee.departmentId,
            employmentType: employee.employmentType,
            isActive: true,
        })) ||
        (await LeavePolicy.findOne({ departmentId: employee.departmentId, employmentType: 'all', isActive: true })) ||
        (await LeavePolicy.findOne({ employmentType: employee.employmentType, isActive: true })) ||
        (await LeavePolicy.findOne({ isDefault: true, isActive: true }))
    );
};

// ── 1. EMPLOYEE SELF-SERVICE & MANAGER TEAM SCOPE ────────────────────────────────

export const getMyEmployeeProfile = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id })
        .populate('departmentId', 'name')
        .populate('designationId', 'title')
        .populate('reportsToId', 'firstName lastName employeeCode');

    res.json({ success: true, data: emp });
});

export const getManagerTeam = asyncHandler(async (req, res) => {
    const isTopLevel = ['admin', 'manager'].includes(req.user.role);
    const myEmp = await Employee.findOne({ userId: req.user._id });

    const filter = { status: { $in: ['active', 'probation', 'on_leave'] } };
    if (!isTopLevel) {
        if (!myEmp) return res.json({ success: true, data: { team: [], todayAttendance: [] } });
        filter.reportsToId = myEmp._id;
    }

    const team = await Employee.find(filter)
        .populate('departmentId', 'name')
        .populate('designationId', 'title')
        .sort({ firstName: 1 });

    const { start, end } = getTodayRange();
    const teamIds = team.map((t) => t._id);
    const todayAttendance = await Attendance.find({
        employeeId: { $in: teamIds },
        date: { $gte: start, $lte: end },
    });

    res.json({ success: true, data: { team, todayAttendance } });
});

// ── 2. ATTENDANCE SELF-SERVICE (CLOCK IN / OUT / BREAKS) ─────────────────────────

export const getTodayAttendance = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) return res.json({ success: true, data: null, hasEmployeeProfile: false });

    const { start, end } = getTodayRange();
    const record = await Attendance.findOne({
        employeeId: emp._id,
        date: { $gte: start, $lte: end },
    });

    res.json({ success: true, data: record, hasEmployeeProfile: true, employee: emp });
});

export const getMyAttendance = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) return res.json({ success: true, data: [] });

    const records = await Attendance.find({ employeeId: emp._id })
        .sort({ date: -1 })
        .limit(60);

    res.json({ success: true, data: records });
});

export const clockIn = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) {
        res.status(404);
        throw new Error('No employee profile linked to your user account. Ask Admin to link your User account.');
    }

    const { start, end } = getTodayRange();
    let record = await Attendance.findOne({ employeeId: emp._id, date: { $gte: start, $lte: end } });
    if (record?.checkInTime) {
        res.status(400);
        throw new Error('You have already clocked in today');
    }

    const now = new Date();
    const policy = await getPolicyForAttendance(emp);
    const calc = computeAttendanceHours({ checkInTime: now, policy });

    if (!record) {
        record = new Attendance({
            employeeId: emp._id,
            employeeCode: emp.employeeCode,
            employeeName: emp.fullName,
            date: start,
            checkInTime: now,
            lateMinutes: calc.lateMinutes,
            status: calc.lateMinutes > 0 ? 'late' : 'present',
            checkInMethod: 'web',
            markedBy: req.user._id,
        });
    } else {
        record.checkInTime = now;
        record.lateMinutes = calc.lateMinutes;
        record.status = calc.lateMinutes > 0 ? 'late' : 'present';
    }

    await record.save();
    res.json({ success: true, message: 'Clocked in successfully', data: record });
});

export const clockOut = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) { res.status(404); throw new Error('Employee profile not found'); }

    const { start, end } = getTodayRange();
    const record = await Attendance.findOne({ employeeId: emp._id, date: { $gte: start, $lte: end } });
    if (!record || !record.checkInTime) {
        res.status(400);
        throw new Error('You must clock in first');
    }
    if (record.checkOutTime) {
        res.status(400);
        throw new Error('You have already clocked out today');
    }

    const now = new Date();
    // Close any open break
    for (const br of record.breakTimes || []) {
        if (br.startTime && !br.endTime) br.endTime = now;
    }

    const policy = await getPolicyForAttendance(emp);
    const calc = computeAttendanceHours({
        checkInTime: record.checkInTime,
        checkOutTime: now,
        breakTimes: record.breakTimes,
        policy,
    });

    record.checkOutTime = now;
    record.breakMinutes = calc.breakMinutes;
    record.totalWorkedMinutes = calc.totalWorkedMinutes;
    record.overtimeMinutes = calc.overtimeMinutes;
    record.missingHours = calc.missingHours;

    const halfDayMin = (policy?.halfDayThresholdHours ?? 4) * 60;
    if (calc.totalWorkedMinutes < halfDayMin) {
        record.status = 'half_day';
    }

    await record.save();
    await triggerPayrollSync(now.getFullYear(), now.getMonth() + 1);

    res.json({ success: true, message: 'Clocked out successfully', data: record });
});

export const startBreak = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) { res.status(404); throw new Error('Employee profile not found'); }

    const { start, end } = getTodayRange();
    const record = await Attendance.findOne({ employeeId: emp._id, date: { $gte: start, $lte: end } });
    if (!record || !record.checkInTime) { res.status(400); throw new Error('Clock in first'); }
    if (record.checkOutTime) { res.status(400); throw new Error('Already clocked out'); }

    const hasOpenBreak = (record.breakTimes || []).some((b) => b.startTime && !b.endTime);
    if (hasOpenBreak) { res.status(400); throw new Error('A break is already in progress'); }

    record.breakTimes.push({ startTime: new Date() });
    await record.save();
    res.json({ success: true, message: 'Break started', data: record });
});

export const endBreak = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) { res.status(404); throw new Error('Employee profile not found'); }

    const { start, end } = getTodayRange();
    const record = await Attendance.findOne({ employeeId: emp._id, date: { $gte: start, $lte: end } });
    if (!record) { res.status(400); throw new Error('No attendance record today'); }

    const openBreak = (record.breakTimes || []).find((b) => b.startTime && !b.endTime);
    if (!openBreak) { res.status(400); throw new Error('No active break found'); }

    openBreak.endTime = new Date();
    const policy = await getPolicyForAttendance(emp);
    const calc = computeAttendanceHours({
        checkInTime: record.checkInTime,
        checkOutTime: record.checkOutTime,
        breakTimes: record.breakTimes,
        policy,
    });
    record.breakMinutes = calc.breakMinutes;
    await record.save();
    res.json({ success: true, message: 'Break ended', data: record });
});

// ── 3. ATTENDANCE POLICIES CRUD ──────────────────────────────────────────────────

export const getAttendancePolicies = asyncHandler(async (req, res) => {
    const list = await AttendancePolicy.find({}).populate('departmentId', 'name').sort({ isDefault: -1, createdAt: -1 });
    res.json({ success: true, data: list });
});

export const createAttendancePolicy = asyncHandler(async (req, res) => {
    if (req.body.isDefault) {
        await AttendancePolicy.updateMany({}, { isDefault: false });
    }
    const policy = await AttendancePolicy.create(req.body);
    res.status(201).json({ success: true, data: policy });
});

export const updateAttendancePolicy = asyncHandler(async (req, res) => {
    if (req.body.isDefault) {
        await AttendancePolicy.updateMany({ _id: { $ne: req.params.id } }, { isDefault: false });
    }
    const policy = await AttendancePolicy.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!policy) { res.status(404); throw new Error('Policy not found'); }
    res.json({ success: true, data: policy });
});

export const deleteAttendancePolicy = asyncHandler(async (req, res) => {
    await AttendancePolicy.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Attendance policy deleted' });
});

// ── 4. LEAVE POLICIES CRUD & MY BALANCE ──────────────────────────────────────────

export const getLeavePolicies = asyncHandler(async (req, res) => {
    const list = await LeavePolicy.find({})
        .populate('departmentId', 'name')
        .populate('employeeId', 'firstName lastName employeeCode')
        .sort({ isDefault: -1, createdAt: -1 });
    res.json({ success: true, data: list });
});

export const createLeavePolicy = asyncHandler(async (req, res) => {
    if (req.body.isDefault) {
        await LeavePolicy.updateMany({}, { isDefault: false });
    }
    const policy = await LeavePolicy.create(req.body);
    res.status(201).json({ success: true, data: policy });
});

export const updateLeavePolicy = asyncHandler(async (req, res) => {
    if (req.body.isDefault) {
        await LeavePolicy.updateMany({ _id: { $ne: req.params.id } }, { isDefault: false });
    }
    const policy = await LeavePolicy.findByIdAndUpdate(req.params.id, req.body, { new: true });
    if (!policy) { res.status(404); throw new Error('Leave policy not found'); }
    res.json({ success: true, data: policy });
});

export const deleteLeavePolicy = asyncHandler(async (req, res) => {
    await LeavePolicy.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Leave policy deleted' });
});

export const getMyLeaveBalance = asyncHandler(async (req, res) => {
    const emp = await Employee.findOne({ userId: req.user._id });
    if (!emp) return res.json({ success: true, data: null });

    const policy = await getLeavePolicyForEmployee(emp);
    const quotas = policy?.quotas || {
        annual: emp.employmentType === 'intern' ? 0 : 14,
        sick: 7,
        casual: 7,
        maternity: 84,
        paternity: 3,
        unpaid: 0,
    };

    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const approved = await LeaveRequest.find({
        employeeId: emp._id,
        status: 'approved',
        fromDate: { $gte: yearStart },
    });

    const used = {};
    for (const lv of approved) {
        used[lv.leaveType] = (used[lv.leaveType] || 0) + (lv.totalDays || 1);
    }

    res.json({
        success: true,
        data: {
            policyName: policy?.name || 'Standard Policy',
            quotas,
            used,
            balances: emp.leaveBalances,
        },
    });
});

// ── 5. LOANS, ADVANCES & OVERTIME ────────────────────────────────────────────────

export const getLoans = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.employeeId) filter.employeeId = req.query.employeeId;
    if (req.query.mine === 'true') {
        const emp = await Employee.findOne({ userId: req.user._id });
        if (!emp) return res.json({ success: true, data: [] });
        filter.employeeId = emp._id;
    }
    const list = await Loan.find(filter)
        .populate('employeeId', 'firstName lastName employeeCode')
        .sort({ createdAt: -1 });
    res.json({ success: true, data: list });
});

export const createLoan = asyncHandler(async (req, res) => {
    let empId = req.body.employeeId;
    if (!empId) {
        const emp = await Employee.findOne({ userId: req.user._id });
        if (!emp) { res.status(404); throw new Error('Employee profile not found'); }
        empId = emp._id;
    }
    const loan = await Loan.create({
        ...req.body,
        employeeId: empId,
        remainingBalance: req.body.amount,
        createdBy: req.user._id,
    });
    res.status(201).json({ success: true, data: loan });
});

export const approveLoan = asyncHandler(async (req, res) => {
    const loan = await Loan.findById(req.params.id);
    if (!loan) { res.status(404); throw new Error('Loan not found'); }
    loan.status = 'active';
    loan.approvedBy = req.user._id;
    loan.approvedAt = new Date();
    await loan.save();
    await triggerPayrollSync(loan.startYear, loan.startMonth);
    res.json({ success: true, data: loan });
});

export const rejectLoan = asyncHandler(async (req, res) => {
    const loan = await Loan.findById(req.params.id);
    if (!loan) { res.status(404); throw new Error('Loan not found'); }
    loan.status = 'rejected';
    loan.rejectionReason = req.body.reason;
    await loan.save();
    res.json({ success: true, data: loan });
});

export const getAdvances = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.employeeId) filter.employeeId = req.query.employeeId;
    if (req.query.mine === 'true') {
        const emp = await Employee.findOne({ userId: req.user._id });
        if (!emp) return res.json({ success: true, data: [] });
        filter.employeeId = emp._id;
    }
    const list = await Advance.find(filter)
        .populate('employeeId', 'firstName lastName employeeCode')
        .sort({ createdAt: -1 });
    res.json({ success: true, data: list });
});

export const createAdvance = asyncHandler(async (req, res) => {
    let empId = req.body.employeeId;
    if (!empId) {
        const emp = await Employee.findOne({ userId: req.user._id });
        if (!emp) { res.status(404); throw new Error('Employee profile not found'); }
        empId = emp._id;
    }
    const adv = await Advance.create({ ...req.body, employeeId: empId, createdBy: req.user._id });
    res.status(201).json({ success: true, data: adv });
});

export const approveAdvance = asyncHandler(async (req, res) => {
    const adv = await Advance.findById(req.params.id);
    if (!adv) { res.status(404); throw new Error('Advance not found'); }
    adv.status = 'approved';
    adv.approvedBy = req.user._id;
    adv.approvedAt = new Date();
    await adv.save();
    await triggerPayrollSync(adv.deductYear, adv.deductMonth);
    res.json({ success: true, data: adv });
});

export const rejectAdvance = asyncHandler(async (req, res) => {
    const adv = await Advance.findById(req.params.id);
    if (!adv) { res.status(404); throw new Error('Advance not found'); }
    adv.status = 'rejected';
    adv.rejectionReason = req.body.reason;
    await adv.save();
    res.json({ success: true, data: adv });
});

export const getOvertime = asyncHandler(async (req, res) => {
    const filter = {};
    if (req.query.employeeId) filter.employeeId = req.query.employeeId;
    if (req.query.mine === 'true') {
        const emp = await Employee.findOne({ userId: req.user._id });
        if (!emp) return res.json({ success: true, data: [] });
        filter.employeeId = emp._id;
    }
    const list = await Overtime.find(filter)
        .populate('employeeId', 'firstName lastName employeeCode basicSalary')
        .sort({ date: -1 });
    res.json({ success: true, data: list });
});

export const createOvertime = asyncHandler(async (req, res) => {
    let empId = req.body.employeeId;
    let emp;
    if (!empId) {
        emp = await Employee.findOne({ userId: req.user._id });
        if (!emp) { res.status(404); throw new Error('Employee profile not found'); }
        empId = emp._id;
    } else {
        emp = await Employee.findById(empId);
    }

    const mult = Number(req.body.rateMultiplier || 1.5);
    const hourlyRate = Number(req.body.hourlyRate) || +(Number(emp?.basicSalary || 0) / (26 * 8)).toFixed(2);
    const amount = Number(req.body.amount) || +(Number(req.body.hours || 0) * hourlyRate * mult).toFixed(2);

    const ot = await Overtime.create({
        ...req.body,
        employeeId: empId,
        rateMultiplier: mult,
        hourlyRate,
        amount,
        createdBy: req.user._id,
    });
    res.status(201).json({ success: true, data: ot });
});

export const approveOvertime = asyncHandler(async (req, res) => {
    const ot = await Overtime.findById(req.params.id);
    if (!ot) { res.status(404); throw new Error('Overtime record not found'); }
    ot.status = 'approved';
    ot.approvedBy = req.user._id;
    ot.approvedAt = new Date();
    await ot.save();
    const d = new Date(ot.date);
    await triggerPayrollSync(d.getFullYear(), d.getMonth() + 1);
    res.json({ success: true, data: ot });
});

export const rejectOvertime = asyncHandler(async (req, res) => {
    const ot = await Overtime.findById(req.params.id);
    if (!ot) { res.status(404); throw new Error('Overtime record not found'); }
    ot.status = 'rejected';
    await ot.save();
    res.json({ success: true, data: ot });
});
