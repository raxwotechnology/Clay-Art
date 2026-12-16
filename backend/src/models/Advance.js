import mongoose from 'mongoose';

const advanceSchema = new mongoose.Schema(
    {
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
        amount: { type: Number, required: true, min: 1 },
        deductMonth: { type: Number, required: true, min: 1, max: 12 },
        deductYear: { type: Number, required: true },
        reason: { type: String, trim: true },
        status: {
            type: String,
            enum: ['pending', 'approved', 'deducted', 'rejected'],
            default: 'pending',
        },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        approvedAt: Date,
        rejectionReason: String,
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true }
);

const Advance = mongoose.model('Advance', advanceSchema);
export default Advance;
