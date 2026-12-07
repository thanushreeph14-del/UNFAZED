const mongoose = require("mongoose");
const AppointmentScheduleLock = require("../models/AppointmentScheduleLock");

const TRANSACTION_OPTIONS = {
    readPreference: "primary",
    readConcern: { level: "snapshot" },
    writeConcern: { w: "majority" }
};

async function ensureScheduleLock(therapistId) {
    try {
        await AppointmentScheduleLock.updateOne(
            { _id: therapistId },
            { $setOnInsert: { version: 0 } },
            { upsert: true }
        );
    } catch (error) {
        if (error.code !== 11000) throw error;

        const existingLock = await AppointmentScheduleLock.exists({
            _id: therapistId
        });
        if (!existingLock) throw error;
    }
}

async function withAppointmentScheduleLock(therapistId, operation) {
    await ensureScheduleLock(therapistId);

    const session = await mongoose.startSession();
    try {
        let result;
        await session.withTransaction(async () => {
            const lockResult = await AppointmentScheduleLock.updateOne(
                { _id: therapistId },
                { $inc: { version: 1 } },
                { session }
            );
            if (lockResult.matchedCount !== 1) {
                throw new Error("Appointment schedule lock is unavailable");
            }

            result = await operation(session);
        }, TRANSACTION_OPTIONS);
        return result;
    } finally {
        await session.endSession();
    }
}

module.exports = {
    withAppointmentScheduleLock
};
