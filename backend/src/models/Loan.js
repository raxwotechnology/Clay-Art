import mongoose from 'mongoose';

const loanSchema = new mongoose.Schema(
    {
        employeeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Employee', required: true },
        amount: { type: Number, required: true, min: 1 },
        monthlyInstallment: { type: Number, required: true, min: 1 },
        totalInstallments: { type: Number, default: 1 },
        paidInstallments: { type: Number, default: 0 },
        remainingBalance: { type: Number, default: 0 },
        startMonth: { type: Number, required: true, min: 1, max: 12 },
        startYear: { type: Number, required: true },
        reason: { type: String, trim: true },
        status: {
            type: String,
            enum: ['pending', 'approved', 'active', 'completed', 'rejected'],
            default: 'pending',
        },
        approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        approvedAt: Date,
        rejectionReason: String,
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    },
    { timestamps: true }
);

loanSchema.pre('save', function () {
    if (this.isNew && !this.remainingBalance) {
        this.remainingBalance = this.amount;
    }
    if (!this.totalInstallments && this.monthlyInstallment > 0) {
        this.totalInstallments = Math.ceil(this.amount / this.monthlyInstallment);
    }
});

const Loan = mongoose.model('Loan', loanSchema);
export default Loan;
