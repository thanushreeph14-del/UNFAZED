const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
    {
        therapist: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Therapist",
            required: true
        },
        client: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Client",
            required: true
        },
        sender: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        senderRole: {
            type: String,
            enum: ["therapist", "client"],
            required: true
        },
        receiver: {
            type: mongoose.Schema.Types.ObjectId,
            required: true
        },
        receiverRole: {
            type: String,
            enum: ["therapist", "client"],
            required: true
        },
        text: {
            type: String,
            required: true,
            trim: true,
            maxlength: 5000
        },
        readAt: {
            type: Date,
            default: null
        }
    },
    { timestamps: true }
);

messageSchema.index({ therapist: 1, client: 1, createdAt: -1 });
messageSchema.index({
    receiver: 1,
    receiverRole: 1,
    readAt: 1,
    createdAt: -1
});

module.exports = mongoose.model("Message", messageSchema);
