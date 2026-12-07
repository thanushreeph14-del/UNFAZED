const mongoose = require("mongoose");

const authSessionSchema = new mongoose.Schema(
    {
        role: {
            type: String,
            enum: ["therapist", "client"],
            required: true
        },
        accountId: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        clientId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },
        therapistId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },
        refreshTokenHash: {
            type: String,
            required: true,
            select: false
        },
        usedRefreshTokenHashes: {
            type: [
                {
                    hash: { type: String, required: true },
                    rotatedAt: { type: Date, required: true },
                    _id: false
                }
            ],
            default: [],
            select: false
        },
        expiresAt: {
            type: Date,
            required: true
        },
        revokedAt: {
            type: Date,
            default: null
        },
        lastUsedAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

authSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
authSessionSchema.index({ role: 1, accountId: 1, revokedAt: 1 });

module.exports = mongoose.model("AuthSession", authSessionSchema);
