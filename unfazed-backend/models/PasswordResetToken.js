const mongoose = require("mongoose");

const passwordResetTokenSchema = new mongoose.Schema(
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
        tokenHash: {
            type: String,
            required: true,
            select: false
        },
        expiresAt: {
            type: Date,
            required: true
        }
    },
    { timestamps: true }
);

passwordResetTokenSchema.index({ tokenHash: 1 }, { unique: true });
passwordResetTokenSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 }
);

module.exports = mongoose.model(
    "PasswordResetToken",
    passwordResetTokenSchema
);
