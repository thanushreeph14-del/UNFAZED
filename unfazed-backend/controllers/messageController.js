const mongoose = require("mongoose");
const Client = require("../models/Client");
const Message = require("../models/Message");
const Therapist = require("../models/Therapist");
const {
    MessageServiceError,
    createConversationMessage,
    markConversationRead
} = require("../services/messageService");

function parsePage(query) {
    const page = query.page === undefined ? 1 : Number(query.page);
    const limit = query.limit === undefined ? 30 : Number(query.limit);
    if (
        !Number.isInteger(page) ||
        page < 1 ||
        page > 10000 ||
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > 100
    ) {
        return null;
    }
    return { page, limit, skip: (page - 1) * limit };
}

function sendControllerError(res, error) {
    if (error instanceof MessageServiceError) {
        return res.status(error.statusCode).json({ message: error.message });
    }
    console.error("Message request failed:", error.name);
    return res.status(500).json({ message: "Unable to process message request" });
}

async function getTherapistConversations(req, res) {
    try {
        const clients = await Client.find({
            therapist: req.therapistId
        }).select("_id name email").sort({ name: 1 }).lean();
        const messages = await Message.aggregate([
            {
                $match: {
                    therapist: new mongoose.Types.ObjectId(req.therapistId)
                }
            },
            { $sort: { createdAt: -1, _id: -1 } },
            {
                $group: {
                    _id: "$client",
                    lastMessage: { $first: "$$ROOT" },
                    unreadCount: {
                        $sum: {
                            $cond: [
                                {
                                    $and: [
                                        { $eq: ["$receiverRole", "therapist"] },
                                        { $eq: ["$readAt", null] }
                                    ]
                                },
                                1,
                                0
                            ]
                        }
                    }
                }
            }
        ]);
        const byClient = new Map(
            messages.map((conversation) => [
                conversation._id.toString(),
                conversation
            ])
        );

        return res.status(200).json({
            conversations: clients.map((client) => {
                const conversation = byClient.get(client._id.toString());
                const lastMessage = conversation?.lastMessage;
                return {
                    clientId: client._id,
                    name: client.name,
                    email: client.email,
                    unreadCount: conversation?.unreadCount || 0,
                    lastMessage: lastMessage
                        ? {
                            text: lastMessage.text,
                            senderRole: lastMessage.senderRole,
                            createdAt: lastMessage.createdAt
                        }
                        : null
                };
            })
        });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

async function getClientConversations(req, res) {
    try {
        const [therapist, latestMessage, unreadCount] = await Promise.all([
            Therapist.findById(req.therapistId).select("name").lean(),
            Message.findOne({
                therapist: req.therapistId,
                client: req.clientId
            }).sort({ createdAt: -1, _id: -1 }).lean(),
            Message.countDocuments({
                therapist: req.therapistId,
                client: req.clientId,
                receiverRole: "client",
                receiver: req.clientId,
                readAt: null
            })
        ]);
        if (!therapist) {
            return res.status(404).json({ message: "Conversation not found" });
        }

        return res.status(200).json({
            conversations: [{
                clientId: req.clientId,
                therapistId: req.therapistId,
                name: therapist.name,
                unreadCount,
                lastMessage: latestMessage
                    ? {
                        text: latestMessage.text,
                        senderRole: latestMessage.senderRole,
                        createdAt: latestMessage.createdAt
                    }
                    : null
            }]
        });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

async function listConversationMessages({
    therapistId,
    clientId,
    query,
    res
}) {
    const pagination = parsePage(query);
    if (!pagination) {
        return res.status(400).json({
            message: "Page must be positive and limit must be between 1 and 100."
        });
    }

    const filter = { therapist: therapistId, client: clientId };
    const [descendingMessages, total] = await Promise.all([
        Message.find(filter)
            .sort({ createdAt: -1, _id: -1 })
            .skip(pagination.skip)
            .limit(pagination.limit + 1)
            .lean(),
        Message.countDocuments(filter)
    ]);
    const hasMore = descendingMessages.length > pagination.limit;
    const messages = descendingMessages
        .slice(0, pagination.limit)
        .reverse();

    return res.status(200).json({
        messages,
        pagination: {
            page: pagination.page,
            limit: pagination.limit,
            total,
            hasMore
        }
    });
}

async function getTherapistMessages(req, res) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.clientId)) {
            return res.status(400).json({ message: "Invalid client ID" });
        }
        const client = await Client.findOne({
            _id: req.params.clientId,
            therapist: req.therapistId
        }).select("_id");
        if (!client) {
            return res.status(404).json({ message: "Conversation not found" });
        }
        return await listConversationMessages({
            therapistId: req.therapistId,
            clientId: client._id,
            query: req.query,
            res
        });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

async function getClientMessages(req, res) {
    try {
        return await listConversationMessages({
            therapistId: req.therapistId,
            clientId: req.clientId,
            query: req.query,
            res
        });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

async function createTherapistMessage(req, res) {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.clientId)) {
            return res.status(400).json({ message: "Invalid client ID" });
        }
        const message = await createConversationMessage({
            therapistId: req.therapistId,
            clientId: req.params.clientId,
            senderRole: "therapist",
            senderId: req.therapistId,
            text: req.body?.text
        });
        return res.status(201).json({ message });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

async function createClientMessage(req, res) {
    try {
        const message = await createConversationMessage({
            therapistId: req.therapistId,
            clientId: req.clientId,
            senderRole: "client",
            senderId: req.clientId,
            text: req.body?.text
        });
        return res.status(201).json({ message });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

async function markRead(req, res, identity) {
    try {
        const clientId = identity.role === "therapist"
            ? req.params.clientId
            : req.clientId;
        if (!mongoose.Types.ObjectId.isValid(clientId)) {
            return res.status(400).json({ message: "Invalid client ID" });
        }
        if (identity.role === "therapist") {
            const client = await Client.findOne({
                _id: clientId,
                therapist: req.therapistId
            }).select("_id");
            if (!client) {
                return res.status(404).json({ message: "Conversation not found" });
            }
        }
        const updated = await markConversationRead({
            therapistId: req.therapistId,
            clientId,
            recipientRole: identity.role,
            recipientId: identity.role === "therapist"
                ? req.therapistId
                : req.clientId
        });
        return res.status(200).json({ updated });
    } catch (error) {
        return sendControllerError(res, error);
    }
}

const markTherapistConversationRead = (req, res) =>
    markRead(req, res, { role: "therapist" });

const markClientConversationRead = (req, res) =>
    markRead(req, res, { role: "client" });

module.exports = {
    getTherapistConversations,
    getClientConversations,
    getTherapistMessages,
    getClientMessages,
    createTherapistMessage,
    createClientMessage,
    markTherapistConversationRead,
    markClientConversationRead
};
