
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const clientAccountSchema = new mongoose.Schema(
    {
        client: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Client",
            required: true,
            unique: true
        },

        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true
        },

        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true
        },

        passwordHash: {
            type: String,
            required: true,
            select: false
        },

        isVerified: {
            type: Boolean,
            default: false
        },

        isActive: {
            type: Boolean,
            default: true
        },

        consent: {
            agreed: {
                type: Boolean,
                default: false
            },

            consentTextVersion: {
                type: String,
                default: ""
            },

            consentDate: {
                type: Date,
                default: null
            },

            withdrawn: {
                type: Boolean,
                default: false
            },

            withdrawalDate: {
                type: Date,
                default: null
            },

            // Preserve every consent action
            history: [
                {
                    action: {
                        type: String,
                        enum: ["accepted", "withdrawn"],
                        required: true
                    },

                    version: {
                        type: String,
                        default: ""
                    },

                    date: {
                        type: Date,
                        default: Date.now
                    }
                }
            ]
        }
    },
    {
        timestamps: true
    }
);

// Hash client password before saving
clientAccountSchema.pre("save", async function () {
    if (!this.isModified("passwordHash")) {
        return;
    }

    this.passwordHash = await bcrypt.hash(
        this.passwordHash,
        12
    );
});

const ClientAccount = mongoose.model(
    "ClientAccount",
    clientAccountSchema
);

module.exports = ClientAccount;
