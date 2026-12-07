const mongoose = require("mongoose");
const { Server } = require("socket.io");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const Therapist = require("../models/Therapist");
const {
    createConversationMessage,
    markConversationRead
} = require("./messageService");
const {
    configureRealtime,
    conversationRoom,
    userRoom,
    sessionRoom
} = require("./realtimeService");
const {
    authenticateAccessToken
} = require("./authSessionService");

const { getAllowedOrigins } = require("../config/cors");

function getSocketToken(socket) {
    const token = socket.handshake.auth?.token;
    return typeof token === "string" && token ? token : null;
}

async function authenticateSocket(socket, next) {
    try {
        const token = getSocketToken(socket);
        if (!token || !process.env.JWT_SECRET) {
            return next(new Error("Authentication required"));
        }
        const { decoded, session } = await authenticateAccessToken(token);

        if (decoded.role === "client") {
            if (
                !mongoose.Types.ObjectId.isValid(decoded.clientAccountId) ||
                !mongoose.Types.ObjectId.isValid(decoded.clientId) ||
                !mongoose.Types.ObjectId.isValid(decoded.therapistId)
            ) {
                return next(new Error("Authentication required"));
            }
            const account = await ClientAccount.findOne({
                _id: decoded.clientAccountId,
                client: decoded.clientId,
                therapist: decoded.therapistId,
                isActive: true
            }).select("_id");
            if (!account) return next(new Error("Authentication required"));
            const client = await Client.exists({
                _id: decoded.clientId,
                therapist: decoded.therapistId,
                status: "active"
            });
            if (!client) return next(new Error("Authentication required"));

            socket.data.identity = {
                role: "client",
                userId: decoded.clientId.toString(),
                accountId: account._id.toString(),
                clientId: decoded.clientId.toString(),
                therapistId: decoded.therapistId.toString(),
                sessionId: session._id.toString()
            };
        } else if (decoded.role === "therapist") {
            if (!mongoose.Types.ObjectId.isValid(decoded.id)) {
                return next(new Error("Authentication required"));
            }
            const therapist = await Therapist.exists({ _id: decoded.id });
            if (!therapist) return next(new Error("Authentication required"));
            socket.data.identity = {
                role: "therapist",
                userId: decoded.id.toString(),
                sessionId: session._id.toString()
            };
        } else {
            return next(new Error("Authentication required"));
        }
        socket.data.accessTokenExpiresAt = decoded.exp * 1000;
        return next();
    } catch (error) {
        return next(new Error("Authentication required"));
    }
}

async function authorizeConversation(identity, payload = {}) {
    if (!payload || typeof payload !== "object") return null;
    if (identity.role === "therapist") {
        if (!mongoose.Types.ObjectId.isValid(payload.clientId)) return null;
        const client = await Client.findOne({
            _id: payload.clientId,
            therapist: identity.userId
        }).select("_id therapist");
        if (!client) return null;
        return {
            therapistId: identity.userId,
            clientId: client._id.toString()
        };
    }

    if (
        (payload.clientId && payload.clientId.toString() !== identity.clientId) ||
        (payload.therapistId &&
            payload.therapistId.toString() !== identity.therapistId)
    ) {
        return null;
    }
    const client = await Client.findOne({
        _id: identity.clientId,
        therapist: identity.therapistId,
        status: "active"
    }).select("_id");
    if (!client) return null;
    return {
        therapistId: identity.therapistId,
        clientId: client._id.toString()
    };
}

function acknowledge(callback, response) {
    if (typeof callback === "function") callback(response);
}

function initializeSocketServer(httpServer, allowedOrigins = getAllowedOrigins()) {
    const io = new Server(httpServer, {
        cors: {
            origin: allowedOrigins,
            credentials: true
        }
    });
    io.use(authenticateSocket);
    configureRealtime(io);

    io.on("connection", (socket) => {
        const identity = socket.data.identity;
        const disconnectAtExpiry = setTimeout(
            () => socket.disconnect(true),
            Math.max(0, socket.data.accessTokenExpiresAt - Date.now())
        );
        socket.once("disconnect", () => clearTimeout(disconnectAtExpiry));
        socket.join(sessionRoom(identity.sessionId));
        socket.join(userRoom(
            identity.role,
            identity.role === "client" ? identity.accountId : identity.userId
        ));
        socket.data.activeConversations = new Map();

        socket.on("conversation:join", async (payload, callback) => {
            try {
                const conversation = await authorizeConversation(identity, payload);
                if (!conversation) {
                    return acknowledge(callback, {
                        ok: false,
                        message: "Conversation not found"
                    });
                }
                const room = conversationRoom(
                    conversation.therapistId,
                    conversation.clientId
                );
                await socket.join(room);
                socket.data.activeConversations.set(room, conversation);
                return acknowledge(callback, { ok: true });
            } catch (error) {
                return acknowledge(callback, {
                    ok: false,
                    message: "Unable to join conversation"
                });
            }
        });

        socket.on("message:send", async (payload = {}, callback) => {
            try {
                const conversation = await authorizeConversation(identity, payload);
                if (!conversation) {
                    return acknowledge(callback, {
                        ok: false,
                        message: "Conversation not found"
                    });
                }
                const room = conversationRoom(
                    conversation.therapistId,
                    conversation.clientId
                );
                if (!socket.data.activeConversations.has(room)) {
                    return acknowledge(callback, {
                        ok: false,
                        message: "Join the conversation before sending."
                    });
                }
                const message = await createConversationMessage({
                    ...conversation,
                    senderRole: identity.role,
                    senderId: identity.role === "therapist"
                        ? identity.userId
                        : identity.clientId,
                    text: payload.text
                });
                return acknowledge(callback, {
                    ok: true,
                    message: message.toObject()
                });
            } catch (error) {
                return acknowledge(callback, {
                    ok: false,
                    message: error.statusCode
                        ? error.message
                        : "Unable to send message"
                });
            }
        });

        const emitTyping = (isTyping) => async (payload = {}) => {
            const conversation = await authorizeConversation(identity, payload);
            if (!conversation) return;
            const room = conversationRoom(
                conversation.therapistId,
                conversation.clientId
            );
            if (!socket.data.activeConversations.has(room)) return;
            socket.to(room).emit("typing:update", {
                role: identity.role,
                isTyping
            });
        };
        socket.on("typing:start", emitTyping(true));
        socket.on("typing:stop", emitTyping(false));

        socket.on("conversation:read", async (payload = {}, callback) => {
            try {
                const conversation = await authorizeConversation(identity, payload);
                if (!conversation) {
                    return acknowledge(callback, {
                        ok: false,
                        message: "Conversation not found"
                    });
                }
                const room = conversationRoom(
                    conversation.therapistId,
                    conversation.clientId
                );
                if (!socket.data.activeConversations.has(room)) {
                    return acknowledge(callback, {
                        ok: false,
                        message: "Join the conversation before marking it read."
                    });
                }
                const updated = await markConversationRead({
                    ...conversation,
                    recipientRole: identity.role,
                    recipientId: identity.userId
                });
                return acknowledge(callback, { ok: true, updated });
            } catch (error) {
                return acknowledge(callback, {
                    ok: false,
                    message: "Unable to update read status"
                });
            }
        });
    });

    return io;
}

module.exports = {
    initializeSocketServer,
    authenticateSocket,
    authorizeConversation
};
