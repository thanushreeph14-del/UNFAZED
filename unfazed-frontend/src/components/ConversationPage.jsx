import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, MessageCircle, Send, UserRound } from "lucide-react";
import {
    getMessageConversations,
    getConversationMessages,
    markConversationMessagesRead,
    sendConversationMessage
} from "../services/messageService";
import { connectAuthenticatedSocket } from "../services/authSession";

function messagePayload(role, conversation) {
    if (role === "client") {
        return {
            clientId: conversation.clientId,
            therapistId: conversation.therapistId
        };
    }
    return { clientId: conversation.clientId };
}

function mergeMessages(messages, incoming) {
    if (messages.some((message) => message._id === incoming._id)) {
        return messages;
    }
    return [...messages, incoming].sort(
        (left, right) => new Date(left.createdAt) - new Date(right.createdAt)
    );
}

function ConversationPage({ role }) {
    const isClient = role === "client";
    const dashboardPath = isClient ? "/client-dashboard" : "/dashboard";
    const [conversations, setConversations] = useState([]);
    const [selectedConversation, setSelectedConversation] = useState(null);
    const [messages, setMessages] = useState([]);
    const [draft, setDraft] = useState("");
    const [typing, setTyping] = useState(false);
    const [socketConnected, setSocketConnected] = useState(false);
    const [loadingConversations, setLoadingConversations] = useState(true);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [loadingOlder, setLoadingOlder] = useState(false);
    const [sending, setSending] = useState(false);
    const [hasMore, setHasMore] = useState(false);
    const [error, setError] = useState("");
    const [conversationError, setConversationError] = useState("");
    const socketRef = useRef(null);
    const activeConversationRef = useRef(null);
    const typingTimerRef = useRef(null);
    const messagesEndRef = useRef(null);
    const messagePageRef = useRef(1);

    const loadConversations = useCallback(async () => {
        try {
            const result = await getMessageConversations(role);
            setConversations(
                [...result].sort((a, b) =>
                    new Date(b.lastMessage?.createdAt || 0) -
                    new Date(a.lastMessage?.createdAt || 0)
                )
            );
            setConversationError("");
            return result;
        } catch (requestError) {
            setConversationError(requestError.message);
            return null;
        } finally {
            setLoadingConversations(false);
        }
    }, [role]);

    useEffect(() => {
        let cancelled = false;
        const loadInitialConversations = async () => {
            try {
                const result = await getMessageConversations(role);
                if (cancelled) return;
                setConversations(
                    [...result].sort((a, b) =>
                        new Date(b.lastMessage?.createdAt || 0) -
                        new Date(a.lastMessage?.createdAt || 0)
                    )
                );
                setConversationError("");
            } catch (requestError) {
                if (!cancelled) {
                    setConversationError(requestError.message);
                }
            } finally {
                if (!cancelled) setLoadingConversations(false);
            }
        };
        loadInitialConversations();
        return () => {
            cancelled = true;
        };
    }, [role]);

    useEffect(() => {
        let cancelled = false;
        let socket;
        const connect = async () => {
            try {
                socket = await connectAuthenticatedSocket(role, {
                    reconnection: true,
                    autoConnect: false
                });
                if (cancelled) {
                    socket.disconnect();
                    return;
                }
                socketRef.current = socket;
                const joinActiveConversation = () => {
                    setSocketConnected(true);
                    const active = activeConversationRef.current;
                    if (active) {
                        socket.emit(
                            "conversation:join",
                            messagePayload(role, active)
                        );
                    }
                };

                socket.on("connect", joinActiveConversation);
                socket.on("disconnect", () => setSocketConnected(false));
                socket.on("connect_error", () => setSocketConnected(false));
                socket.on("message:new", (message) => {
                    const active = activeConversationRef.current;
                    if (!active || message.client !== active.clientId) {
                        loadConversations();
                        return;
                    }
                    setMessages((current) => mergeMessages(current, message));
                    if (message.receiverRole === role) {
                        markConversationMessagesRead(role, active.clientId)
                            .then(() => {
                                socket.emit(
                                    "conversation:read",
                                    messagePayload(role, active)
                                );
                                setConversations((current) =>
                                    current.map((item) =>
                                        item.clientId === active.clientId
                                            ? { ...item, unreadCount: 0 }
                                            : item
                                    )
                                );
                            })
                            .catch((requestError) =>
                                setError(requestError.message)
                            );
                    }
                });
                socket.on("typing:update", (event) => {
                    setTyping(Boolean(event.isTyping && event.role !== role));
                });
                socket.on("message:read", (event) => {
                    if (event.readerRole !== role) {
                        setMessages((current) =>
                            current.map((message) =>
                                message.senderRole === role
                                    ? { ...message, readAt: event.readAt }
                                    : message
                            )
                        );
                    }
                });
                socket.connect();
            } catch (requestError) {
                if (!cancelled) {
                    setSocketConnected(false);
                    setError(requestError.message);
                }
            }
        };
        connect();
        return () => {
            cancelled = true;
            if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
            activeConversationRef.current = null;
            socket?.disconnect();
            socketRef.current = null;
        };
    }, [loadConversations, role]);

    useEffect(() => {
        if (!selectedConversation) return undefined;
        let cancelled = false;
        activeConversationRef.current = selectedConversation;
        messagePageRef.current = 1;
        const socket = socketRef.current;
        if (socket?.connected) {
            socket.emit(
                "conversation:join",
                messagePayload(role, selectedConversation),
                (result) => {
                    if (!result?.ok && !cancelled) {
                        setError(result?.message || "Unable to join conversation");
                    }
                }
            );
        }

        getConversationMessages(
            role,
            selectedConversation.clientId,
            1,
            30
        )
            .then(async (result) => {
                if (cancelled) return;
                setMessages(result.messages);
                setHasMore(result.pagination.hasMore);
                await markConversationMessagesRead(
                    role,
                    selectedConversation.clientId
                );
                if (cancelled) return;
                setConversations((current) =>
                    current.map((item) =>
                        item.clientId === selectedConversation.clientId
                            ? { ...item, unreadCount: 0 }
                            : item
                    )
                );
            })
            .catch((requestError) => {
                if (!cancelled) setError(requestError.message);
            })
            .finally(() => {
                if (!cancelled) setLoadingMessages(false);
            });

        return () => {
            cancelled = true;
            activeConversationRef.current = null;
            setTyping(false);
        };
    }, [role, selectedConversation]);

    useEffect(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    const loadOlderMessages = async () => {
        if (!selectedConversation || loadingOlder || !hasMore) return;
        setLoadingOlder(true);
        try {
            const nextPage = messagePageRef.current + 1;
            const result = await getConversationMessages(
                role,
                selectedConversation.clientId,
                nextPage,
                30
            );
            messagePageRef.current = nextPage;
            setMessages((current) =>
                [...result.messages, ...current].filter(
                    (message, index, list) =>
                        list.findIndex((entry) => entry._id === message._id) === index
                )
            );
            setHasMore(result.pagination.hasMore);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoadingOlder(false);
        }
    };

    const handleDraftChange = (event) => {
        const value = event.target.value;
        setDraft(value);
        const active = activeConversationRef.current;
        const socket = socketRef.current;
        if (!active || !socket?.connected) return;
        const payload = messagePayload(role, active);
        socket.emit(value.trim() ? "typing:start" : "typing:stop", payload);
        if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
        if (value.trim()) {
            typingTimerRef.current = setTimeout(() => {
                socket.emit("typing:stop", payload);
            }, 1200);
        }
    };

    const handleSend = async (event) => {
        event.preventDefault();
        if (!selectedConversation || !draft.trim() || sending) return;
        setSending(true);
        setError("");
        try {
            const result = await sendConversationMessage(
                role,
                selectedConversation.clientId,
                draft
            );
            setMessages((current) => mergeMessages(current, result.message));
            setDraft("");
            socketRef.current?.emit(
                "typing:stop",
                messagePayload(role, selectedConversation)
            );
            await loadConversations();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSending(false);
        }
    };

    const handleSelectConversation = (conversation) => {
        setMessages([]);
        setLoadingMessages(true);
        setError("");
        setSelectedConversation(conversation);
    };

    return (
        <main className="messaging-page">
            <header className="messaging-page-header">
                <Link to={dashboardPath} className="messaging-back-link">
                    <ArrowLeft size={17} /> Dashboard
                </Link>
                <div>
                    <p className="messaging-eyebrow">PRIVATE CONVERSATIONS</p>
                    <h1>Messages</h1>
                </div>
            </header>

            {error && <div className="messaging-alert">{error}</div>}
            <section className="messaging-layout">
                <aside className="conversation-sidebar">
                    <div className="conversation-sidebar-heading">
                        <h2>Conversations</h2>
                        <span>{conversations.length}</span>
                    </div>
                    {loadingConversations ? (
                        <p className="messaging-muted">Loading conversations…</p>
                    ) : conversationError ? (
                        <div className="messaging-inline-error">
                            {conversationError}
                            <button type="button" onClick={loadConversations}>
                                Retry
                            </button>
                        </div>
                    ) : conversations.length === 0 ? (
                        <p className="messaging-muted">
                            No client conversations are available yet.
                        </p>
                    ) : (
                        <div className="conversation-list">
                            {conversations.map((conversation) => (
                                <button
                                    type="button"
                                    key={conversation.clientId}
                                    className={`conversation-list-item ${
                                        selectedConversation?.clientId === conversation.clientId
                                            ? "selected"
                                            : ""
                                    }`}
                                    onClick={() => handleSelectConversation(conversation)}
                                >
                                    <span className="conversation-avatar">
                                        <UserRound size={18} />
                                    </span>
                                    <span className="conversation-preview">
                                        <strong>{conversation.name}</strong>
                                        <small>
                                            {conversation.lastMessage?.text ||
                                                (isClient
                                                    ? "Start a private conversation"
                                                    : conversation.email)}
                                        </small>
                                    </span>
                                    {conversation.unreadCount > 0 && (
                                        <span className="message-unread-badge">
                                            {conversation.unreadCount}
                                        </span>
                                    )}
                                </button>
                            ))}
                        </div>
                    )}
                </aside>

                <section className="conversation-panel">
                    {selectedConversation ? (
                        <>
                            <header className="conversation-header">
                                <span className="conversation-avatar">
                                    <UserRound size={19} />
                                </span>
                                <div>
                                    <h2>{selectedConversation.name}</h2>
                                    <small>Private, secure conversation</small>
                                </div>
                                <span
                                    className={`connection-indicator ${
                                        socketConnected ? "connected" : "offline"
                                    }`}
                                >
                                    <i />
                                    {socketConnected ? "Live updates" : "Offline"}
                                </span>
                            </header>

                            <div className="message-history">
                                {hasMore && (
                                    <button
                                        type="button"
                                        className="load-older-button"
                                        disabled={loadingOlder}
                                        onClick={loadOlderMessages}
                                    >
                                        {loadingOlder ? "Loading…" : "Load older messages"}
                                    </button>
                                )}
                                {loadingMessages ? (
                                    <p className="messaging-muted">Loading messages…</p>
                                ) : messages.length === 0 ? (
                                    <div className="message-empty-state">
                                        <MessageCircle size={28} />
                                        <p>Start the conversation with a message.</p>
                                    </div>
                                ) : (
                                    messages.map((message) => {
                                        const ownMessage = message.senderRole === role;
                                        return (
                                            <article
                                                key={message._id}
                                                className={`message-bubble ${
                                                    ownMessage ? "sent" : "received"
                                                }`}
                                            >
                                                <p>{message.text}</p>
                                                <time dateTime={message.createdAt}>
                                                    {new Date(message.createdAt).toLocaleString(
                                                        "en-IN",
                                                        {
                                                            hour: "2-digit",
                                                            minute: "2-digit",
                                                            day: "numeric",
                                                            month: "short"
                                                        }
                                                    )}
                                                </time>
                                            </article>
                                        );
                                    })
                                )}
                                {typing && (
                                    <p className="typing-indicator">
                                        {selectedConversation.name} is typing…
                                    </p>
                                )}
                                <div ref={messagesEndRef} />
                            </div>

                            <form className="message-compose" onSubmit={handleSend}>
                                <textarea
                                    value={draft}
                                    onChange={handleDraftChange}
                                    placeholder="Write a private message…"
                                    maxLength={5000}
                                    rows={2}
                                    aria-label="Message"
                                />
                                <button
                                    type="submit"
                                    disabled={sending || !draft.trim()}
                                    aria-label="Send message"
                                >
                                    <Send size={18} />
                                    <span>{sending ? "Sending…" : "Send"}</span>
                                </button>
                            </form>
                        </>
                    ) : (
                        <div className="message-empty-state">
                            <MessageCircle size={36} />
                            <h2>Select a conversation</h2>
                            <p>Choose a client to view and send private messages.</p>
                        </div>
                    )}
                </section>
            </section>
        </main>
    );
}

export default ConversationPage;
