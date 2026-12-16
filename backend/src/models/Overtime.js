import mongoose from 'mongoose';

const overtimeSchema = new mongoose.Schema(
    {
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
        date: { type: Date, required: true },
        hours: { type: Number, required: true, min: 0.25 },
        rateMultiplier: { type: Number, default: 1.5 },
        hourlyRate: { type: Number, default: 0 },
        amount: { type: Number, default: 0 },
        reason: { type: String, trim: true },
        status: {
            type: String,
            enum: ['pending', 'approved', 'rejected'],
            default: 'pending',
        },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        approvedAt: Date,
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true }
);

const Overtime = mongoose.model('Overtime', overtimeSchema);
export default Overtime;
