import mongoose from 'mongoose';

const attendancePolicySchema = new mongoose.Schema(
    {
        name: { type: String, required: true, trim: true },
        departmentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Department', default: null },
        workStartTime: { type: String, default: '08:30' }, // HH:mm
        workEndTime: { type: String, default: '17:30' },   // HH:mm
        expectedDailyHours: { type: Number, default: 8 },
        lateGraceMinutes: { type: Number, default: 15 },
        halfDayThresholdHours: { type: Number, default: 4 },
        overtimeEligible: { type: Boolean, default: true },
        latePenaltyDeductionPerDay: { type: Number, default: 0 },
        absentDeductionPerDay: { type: Number, default: 0 },
        isDefault: { type: Boolean, default: false },
        isActive: { type: Boolean, default: true },
    },
    { timestamps: true }
);

const AttendancePolicy = mongoose.model('AttendancePolicy', attendancePolicySchema);
export default AttendancePolicy;
