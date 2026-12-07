const bcrypt = require("bcryptjs");
const crypto = require("crypto");
const mongoose = require("mongoose");

const AuthSession = require("../models/AuthSession");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const PasswordResetToken = require("../models/PasswordResetToken");
const Therapist = require("../models/Therapist");
const { disconnectSession } = require("./realtimeService");

const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
const PASSWORD_HASH_ROUNDS = 12;

function hashResetToken(token) {
    return crypto.createHash("sha256").update(token).digest("hex");
}

function isValidRole(role) {
    return role === "therapist" || role === "client";
}

async function createPasswordResetToken(role, accountId) {
    if (!isValidRole(role) || !mongoose.Types.ObjectId.isValid(accountId)) {
        throw new Error("Invalid password reset identity.");
    }

    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS);
    await PasswordResetToken.create({
        role,
        accountId,
        tokenHash: hashResetToken(token),
        expiresAt
    });

    return { token, expiresAt };
}

async function resetPassword({ role, token, password }) {
    if (
        !isValidRole(role) ||
        typeof token !== "string" ||
        !/^[a-f0-9]{64}$/i.test(token)
    ) {
        return false;
    }

    const tokenHash = hashResetToken(token);
    const now = new Date();
    const tokenExists = await PasswordResetToken.exists({
        role,
        tokenHash,
        expiresAt: { $gt: now }
    });
    if (!tokenExists) return false;

    const passwordHash = await bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
    const session = await mongoose.startSession();
    let resetSucceeded = false;
    let revokedSessionIds = [];

    try {
        await session.withTransaction(async () => {
            revokedSessionIds = [];
            resetSucceeded = false;

            const resetRecord = await PasswordResetToken.findOneAndDelete(
                {
                    role,
                    tokenHash,
                    expiresAt: { $gt: new Date() }
                },
                { session }
            );
            if (!resetRecord) return;

            await PasswordResetToken.deleteMany(
                { role, accountId: resetRecord.accountId },
                { session }
            );

            const Account = role === "therapist"
                ? Therapist
                : ClientAccount;
            const account = await Account.findById(resetRecord.accountId)
                .session(session);
            if (!account || (role === "client" && !account.isActive)) return;

            if (role === "client") {
                const activeClient = await Client.exists({
                    _id: account.client,
                    therapist: account.therapist,
                    status: "active"
                }).session(session);
                if (!activeClient) return;
            }

            const passwordUpdate = await Account.updateOne(
                { _id: account._id },
                { $set: { passwordHash } },
                { session, runValidators: true }
            );
            if (passwordUpdate.matchedCount !== 1) return;

            const activeSessions = await AuthSession.find({
                role,
                accountId: account._id,
                revokedAt: null
            }).select("_id").session(session);
            revokedSessionIds = activeSessions.map(
                (authSession) => authSession._id.toString()
            );
            await AuthSession.updateMany(
                {
                    role,
                    accountId: account._id,
                    revokedAt: null
                },
                {
                    $set: {
                        revokedAt: new Date(),
                        refreshTokenHash: null
                    }
                },
                { session }
            );
            resetSucceeded = true;
        }, {
            readPreference: "primary",
            readConcern: { level: "snapshot" },
            writeConcern: { w: "majority" }
        });
    } finally {
        await session.endSession();
    }

    if (resetSucceeded) {
        for (const sessionId of revokedSessionIds) {
            disconnectSession(sessionId);
        }
    }
    return resetSucceeded;
}

module.exports = {
    PASSWORD_RESET_TTL_MS,
    hashResetToken,
    createPasswordResetToken,
    resetPassword
};
