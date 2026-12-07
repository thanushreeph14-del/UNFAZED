const mongoose = require("mongoose");
const Client = require("../models/Client");
const Message = require("../models/Message");
const {
    emitToConversation
} = require("./realtimeService");
const {
    notifyMessageReceived
} = require("./notificationService");

class MessageServiceError extends Error {
    constructor(message, statusCode) {
        super(message);
        this.statusCode = statusCode;
    }
}

async function createConversationMessage({
    therapistId,
    clientId,
    senderRole,
    senderId,
    text
}) {
    if (
        !mongoose.Types.ObjectId.isValid(therapistId) ||
        !mongoose.Types.ObjectId.isValid(clientId)
    ) {
        throw new MessageServiceError("Invalid conversation", 400);
    }

    if (typeof text !== "string" || !text.trim() || text.trim().length > 5000) {
        throw new MessageServiceError(
            "Message text must contain 1 to 5000 characters.",
            400
        );
    }

    if (!["therapist", "client"].includes(senderRole)) {
        throw new MessageServiceError("Invalid sender role", 403);
    }

    const client = await Client.findOne({
        _id: clientId,
        therapist: therapistId,
        status: "active"
    }).select("_id therapist");
    if (!client) {
        throw new MessageServiceError("Conversation not found", 404);
    }

    const senderIsValid = senderRole === "therapist"
        ? senderId.toString() === therapistId.toString()
        : senderId.toString() === clientId.toString();
    if (!senderIsValid) {
        throw new MessageServiceError("Conversation not found", 404);
    }

    const receiverRole = senderRole === "therapist" ? "client" : "therapist";
    const receiver = receiverRole === "therapist" ? therapistId : clientId;
    const message = await Message.create({
        therapist: therapistId,
        client: clientId,
        sender: senderId,
        senderRole,
        receiver,
        receiverRole,
        text: text.trim()
    });

    await notifyMessageReceived(message);
    emitToConversation(
        therapistId.toString(),
        clientId.toString(),
        "message:new",
        message.toObject()
    );
    return message;
}

async function markConversationRead({
    therapistId,
    clientId,
    recipientRole,
    recipientId
}) {
    const result = await Message.updateMany(
        {
            therapist: therapistId,
            client: clientId,
            receiverRole: recipientRole,
            receiver: recipientId,
            readAt: null
        },
        { $set: { readAt: new Date() } }
    );
    if (result.modifiedCount > 0) {
        emitToConversation(
            therapistId.toString(),
            clientId.toString(),
            "message:read",
            {
                readerRole: recipientRole,
                readerId: recipientId.toString(),
                readAt: new Date()
            }
        );
    }
    return result.modifiedCount;
}

module.exports = {
    MessageServiceError,
    createConversationMessage,
    markConversationRead
};
