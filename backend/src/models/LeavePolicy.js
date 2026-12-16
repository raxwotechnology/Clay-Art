import mongoose from 'mongoose';

const leavePolicySchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', default: null },
        departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
        employmentType: {
            type: String,
            enum: ['all', 'permanent', 'contract', 'probation', 'intern', 'part_time', 'consultant'],
            default: 'all',
        },
        quotas: {
            annual: { type: Number, default: 14 },
            sick: { type: Number, default: 7 },
            casual: { type: Number, default: 7 },
            half_day: { type: Number, default: 12 },
            short_leave: { type: Number, default: 24 },
            unpaid: { type: Number, default: 0 },
            maternity: { type: Number, default: 84 },
            paternity: { type: Number, default: 3 },
        },
        excessLeaveDeduction: { type: Boolean, default: true },
        unusedLeaveEncashment: { type: Boolean, default: false },
        isDefault: { type: Boolean, default: false },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
);

const LeavePolicy = mongoose.model('LeavePolicy', leavePolicySchema);
export default LeavePolicy;
