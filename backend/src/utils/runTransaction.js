import mongoose from 'mongoose';

let supportsTransactions = null;

async function checkTransactionSupport() {
    if (supportsTransactions !== null) return supportsTransactions;
    try {
        const admin = mongoose.connection.db.admin();
        const status = await admin.command({ hello: 1 });
        supportsTransactions = Boolean(status.setName || status.msg === 'isdbgrid');
    } catch {
        supportsTransactions = false;
    }
    return supportsTransactions;
}

/**
 * Runs a callback inside a MongoDB transaction when connected to a replica set or mongos,
 * and falls back to normal database operations (session = null) on standalone MongoDB instances.
 */
export const runTransaction = async (fn) => {
    const canUseTx = await checkTransactionSupport();
    if (!canUseTx) {
        return fn(null);
    }

    const session = await mongoose.startSession();
    try {
        let result;
        await session.withTransaction(async () => {
            result = await fn(session);
        });
        return result;
    } catch (err) {
        if (err?.message?.includes('Transaction numbers are only allowed on a replica set member or mongos')) {
            supportsTransactions = false;
            return fn(null);
        }
        throw err;
    } finally {
        session.endSession();
    }
};
