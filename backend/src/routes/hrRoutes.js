import express from 'express';
import {
    createDepartment, getDepartments, updateDepartment, deleteDepartment,
    createDesignation, getDesignations, updateDesignation, deleteDesignation,
    createEmployee, getEmployees, getEmployeeById, updateEmployee, deleteEmployee,
    createShift, getShifts, updateShift, deleteShift,
    markAttendance, getAttendance, bulkMarkAttendance,
    createLeaveRequest, getLeaveRequests, approveLeaveRequest, rejectLeaveRequest, cancelLeaveRequest,
    createHoliday, getHolidays, updateHoliday, deleteHoliday,
    createSalaryStructure, getSalaryStructures, updateSalaryStructure, deleteSalaryStructure,
} from '../controllers/hrController.js';
import {
    getMyEmployeeProfile, getManagerTeam,
    getTodayAttendance, getMyAttendance, clockIn, clockOut, startBreak, endBreak,
    getAttendancePolicies, createAttendancePolicy, updateAttendancePolicy, deleteAttendancePolicy,
    getLeavePolicies, createLeavePolicy, updateLeavePolicy, deleteLeavePolicy, getMyLeaveBalance,
    getLoans, createLoan, approveLoan, rejectLoan,
    getAdvances, createAdvance, approveAdvance, rejectAdvance,
    getOvertime, createOvertime, approveOvertime, rejectOvertime,
} from '../controllers/hrOperationsController.js';
import { protect, authorize } from '../middleware/authMiddleware.js';

const router = express.Router();
router.use(protect);

const hrOnly = authorize('admin', 'manager');

// Departments
router.route('/departments').get(getDepartments).post(hrOnly, createDepartment);
router.route('/departments/:id').put(hrOnly, updateDepartment).delete(hrOnly, deleteDepartment);

// Designations
router.route('/designations').get(getDesignations).post(hrOnly, createDesignation);
router.route('/designations/:id').put(hrOnly, updateDesignation).delete(hrOnly, deleteDesignation);

// Employees & Self-Service / Team Scope
router.get('/employees/me', getMyEmployeeProfile);
router.get('/team', getManagerTeam);
router.route('/employees').get(getEmployees).post(hrOnly, createEmployee);
router.route('/employees/:id').get(getEmployeeById).put(hrOnly, updateEmployee).delete(hrOnly, deleteEmployee);

// Shifts
router.route('/shifts').get(getShifts).post(hrOnly, createShift);
router.route('/shifts/:id').put(hrOnly, updateShift).delete(hrOnly, deleteShift);

// Attendance & Self-Service Clock-In/Out/Breaks
router.get('/attendance/today', getTodayAttendance);
router.get('/attendance/my', getMyAttendance);
router.post('/attendance/clock-in', clockIn);
router.post('/attendance/clock-out', clockOut);
router.post('/attendance/break/start', startBreak);
router.post('/attendance/break/end', endBreak);
router.route('/attendance').get(getAttendance).post(hrOnly, markAttendance);
router.post('/attendance/bulk', hrOnly, bulkMarkAttendance);

// Attendance Policies
router.route('/attendance-policies').get(getAttendancePolicies).post(hrOnly, createAttendancePolicy);
router.route('/attendance-policies/:id').put(hrOnly, updateAttendancePolicy).delete(hrOnly, deleteAttendancePolicy);

// Leave & Policies
router.get('/leaves/my-balance', getMyLeaveBalance);
router.route('/leave-policies').get(getLeavePolicies).post(hrOnly, createLeavePolicy);
router.route('/leave-policies/:id').put(hrOnly, updateLeavePolicy).delete(hrOnly, deleteLeavePolicy);
router.route('/leaves').get(getLeaveRequests).post(createLeaveRequest);
router.patch('/leaves/:id/approve', hrOnly, approveLeaveRequest);
router.patch('/leaves/:id/reject', hrOnly, rejectLeaveRequest);
router.patch('/leaves/:id/cancel', cancelLeaveRequest);

// Loans, Advances & Overtime
router.route('/loans').get(getLoans).post(createLoan);
router.patch('/loans/:id/approve', hrOnly, approveLoan);
router.patch('/loans/:id/reject', hrOnly, rejectLoan);

router.route('/advances').get(getAdvances).post(createAdvance);
router.patch('/advances/:id/approve', hrOnly, approveAdvance);
router.patch('/advances/:id/reject', rejectAdvance);

router.route('/overtime').get(getOvertime).post(createOvertime);
router.patch('/overtime/:id/approve', hrOnly, approveOvertime);
router.patch('/overtime/:id/reject', hrOnly, rejectOvertime);

// Holidays
router.route('/holidays').get(getHolidays).post(hrOnly, createHoliday);
router.route('/holidays/:id').put(hrOnly, updateHoliday).delete(hrOnly, deleteHoliday);

// Salary structures
router.route('/salary-structures').get(getSalaryStructures).post(hrOnly, createSalaryStructure);
router.route('/salary-structures/:id').put(hrOnly, updateSalaryStructure).delete(hrOnly, deleteSalaryStructure);

export default router;