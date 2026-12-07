let io;

function configureRealtime(socketServer) {
    io = socketServer;
}

function conversationRoom(therapistId, clientId) {
    return `conversation:${therapistId}:${clientId}`;
}

function userRoom(role, userId) {
    return `user:${role}:${userId}`;
}

function sessionRoom(sessionId) {
    return `session:${sessionId}`;
}

function emitToConversation(therapistId, clientId, event, payload) {
    if (!io) return;
    io.to(conversationRoom(therapistId, clientId)).emit(event, payload);
}

function emitToUser(role, userId, event, payload) {
    if (!io) return;
    io.to(userRoom(role, userId)).emit(event, payload);
}

function disconnectUser(role, userId) {
    if (!io) return;
    io.in(userRoom(role, userId)).disconnectSockets(true);
}

function disconnectSession(sessionId) {
    if (!io) return;
    io.in(sessionRoom(sessionId)).disconnectSockets(true);
}

module.exports = {
    configureRealtime,
    conversationRoom,
    userRoom,
    sessionRoom,
    emitToConversation,
    emitToUser,
    disconnectUser,
    disconnectSession
};
