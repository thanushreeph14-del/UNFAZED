
const mongoose = require("mongoose");

const clientSchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true
        },

        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100
        },

        email: {
            type: String,
            required: true,
            lowercase: true,
            trim: true,
            maxlength: 254
        },

        phone: {
            type: String,
            trim: true,
            default: ""
        },

        status: {
            type: String,
            enum: ["active", "inactive"],
            default: "active"
        }

    },
    {
        timestamps: true
    }
);

// Prevent duplicate client email records
// under the same therapist.
clientSchema.index(
    { therapist: 1, email: 1 },
    { unique: true }
);
clientSchema.index({ therapist: 1, createdAt: 1 });
clientSchema.index({ therapist: 1, status: 1 });

const Client = mongoose.model("Client", clientSchema);

module.exports = Client;
