require("dotenv").config({ quiet: true });

const crypto = require("crypto");
const mongoose = require("mongoose");
const { io } = require("socket.io-client");
const Appointment = require("../models/Appointment");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const ClientInvitation = require("../models/ClientInvitation");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Message = require("../models/Message");
const Notification = require("../models/Notification");
const Package = require("../models/Package");
const Subscription = require("../models/Subscription");
const Therapist = require("../models/Therapist");
const {
    notifyMessageReceived,
    notifyPaymentCaptured
} = require("../services/notificationService");
const {
    processSessionReminders
} = require("../services/notificationScheduler");

const base = process.env.UNFAZED_API_URL || "http://127.0.0.1:5000/api";
const socketOrigin = base.replace(/\/api\/?$/, "");
const password = `Dummy-${crypto.randomBytes(10).toString("hex")}!`;
const stamp = crypto.randomBytes(7).toString("hex");
const therapistIds = [];
const results = [];
const openSockets = [];

function record(name, passed, detail = "") {
    results.push({ name, passed });
    console.log(`${passed ? "PASS" : "FAIL"} - ${name}${detail ? `: ${detail}` : ""}`);
}

async function request(method, path, body, token) {
    const headers = {
        Origin: process.env.FRONTEND_URL || "http://localhost:5173"
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const response = await fetch(`${base}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = null;
    try {
        data = await response.json();
    } catch {
        data = null;
    }
    return { status: response.status, data };
}

async function registerTherapist(label) {
    const response = await request("POST", "/auth/register", {
        name: `Messaging Test ${label}`,
        email: `${label}-${stamp}@example.test`,
        password
    });
    const id = response.data?.therapist?.id;
    if (id) therapistIds.push(id);
    return { ...response, token: response.data?.token };
}

async function createClient(therapistToken, label) {
    return request("POST", "/clients", {
        name: `Dummy Messaging Client ${label}`,
        email: `message-client-${label}-${stamp}@example.test`
    }, therapistToken);
}

async function activateClientPortal(therapistToken, client, label) {
    const invitationResponse = await request(
        "POST",
        "/client-invitations",
        { clientId: client._id },
        therapistToken
    );
    if (invitationResponse.status !== 201) {
        throw new Error("Unable to create disposable client invitation");
    }
    const invitationToken = new URL(
        invitationResponse.data.invitationLink
    ).pathname.split("/").pop();
    const registration = await request("POST", "/client-auth/register", {
        token: invitationToken,
        password
    });
    if (registration.status !== 201) {
        throw new Error("Unable to activate disposable client portal");
    }
    const login = await request("POST", "/client-auth/login", {
        email: client.email,
        password
    });
    if (login.status !== 200 || !login.data?.token) {
        throw new Error(`Unable to authenticate disposable client ${label}`);
    }
    return { token: login.data.token, clientId: client._id };
}

async function getNotifications(role, token) {
    return request(
        "GET",
        `/notifications/${role}?page=1&limit=100`,
        undefined,
        token
    );
}

async function connectSocket(token) {
    return new Promise((resolve, reject) => {
        const socket = io(socketOrigin, {
            auth: { token },
            transports: ["websocket"],
            reconnection: false,
            timeout: 5000
        });
        const timer = setTimeout(() => {
            socket.disconnect();
            reject(new Error("Socket connection timed out"));
        }, 7000);
        socket.once("connect", () => {
            clearTimeout(timer);
            openSockets.push(socket);
            resolve(socket);
        });
        socket.once("connect_error", (error) => {
            clearTimeout(timer);
            socket.disconnect();
            reject(error);
        });
    });
}

function emitWithAck(socket, event, payload) {
    return new Promise((resolve) => {
        socket.timeout(5000).emit(event, payload, (error, response) => {
            resolve(error ? { ok: false, message: error.message } : response);
        });
    });
}

function waitForEvent(socket, event, timeout = 5000) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
            socket.off(event, handler);
            reject(new Error(`Timed out waiting for ${event}`));
        }, timeout);
        const handler = (payload) => {
            clearTimeout(timer);
            resolve(payload);
        };
        socket.once(event, handler);
    });
}

async function cleanup() {
    if (!process.env.MONGO_URI) return;
    if (mongoose.connection.readyState === 0) {
        await mongoose.connect(process.env.MONGO_URI);
    }
    if (!therapistIds.length) {
        await mongoose.disconnect();
        return;
    }
    const ids = therapistIds.map((id) => new mongoose.Types.ObjectId(id));
    const accountIds = await ClientAccount.find({
        therapist: { $in: ids }
    }).distinct("_id");
    const recipientIds = [...ids, ...accountIds];

    await Notification.deleteMany({ recipient: { $in: recipientIds } });
    await Message.deleteMany({ therapist: { $in: ids } });
    await Appointment.deleteMany({ therapist: { $in: ids } });
    await ClientPackagePurchase.deleteMany({ therapist: { $in: ids } });
    await Package.deleteMany({ therapist: { $in: ids } });
    await ClientInvitation.deleteMany({ therapist: { $in: ids } });
    await ClientAccount.deleteMany({ therapist: { $in: ids } });
    await Client.deleteMany({ therapist: { $in: ids } });
    await Subscription.deleteMany({ therapist: { $in: ids } });
    await Therapist.deleteMany({ _id: { $in: ids } });
    await mongoose.disconnect();
}

async function main() {
    try {
        if (!process.env.MONGO_URI) {
            throw new Error("MONGO_URI is required for disposable integration tests");
        }
        await mongoose.connect(process.env.MONGO_URI);

        const [therapistA, therapistB] = await Promise.all([
            registerTherapist("message-a"),
            registerTherapist("message-b")
        ]);
        if (
            therapistA.status !== 201 ||
            therapistB.status !== 201 ||
            !therapistA.token ||
            !therapistB.token
        ) {
            throw new Error(
                `Unable to register disposable therapists (${therapistA.status}, ${therapistB.status})`
            );
        }
        record("Disposable therapist registration", true);

        const [clientAResponse, clientBResponse] = await Promise.all([
            createClient(therapistA.token, "a"),
            createClient(therapistB.token, "b")
        ]);
        if (clientAResponse.status !== 201 || clientBResponse.status !== 201) {
            throw new Error("Unable to create disposable clients");
        }
        const clientA = clientAResponse.data.client;
        const clientB = clientBResponse.data.client;
        const clientAAuth = await activateClientPortal(
            therapistA.token,
            clientA,
            "a"
        );
        const clientBAuth = await activateClientPortal(
            therapistB.token,
            clientB,
            "b"
        );
        const clientAAccount = await ClientAccount.findOne({
            client: clientA._id,
            therapist: therapistA.data.therapist.id
        }).select("_id");
        record("Client portals authenticate through existing invitation flow", true);

        const therapistMessage = await request(
            "POST",
            `/messages/therapist/${clientA._id}`,
            { text: "Synthetic therapist greeting" },
            therapistA.token
        );
        const therapistMessageId = therapistMessage.data?.message?._id;
        record(
            "Therapist can send a private message to their client",
            therapistMessage.status === 201 &&
                therapistMessage.data?.message?.senderRole === "therapist" &&
                !therapistMessage.data.message.readAt
        );

        const clientMessage = await request(
            "POST",
            "/messages/client",
            { text: "Synthetic client reply" },
            clientAAuth.token
        );
        record(
            "Client can reply to their assigned therapist",
            clientMessage.status === 201 &&
                clientMessage.data?.message?.senderRole === "client" &&
                clientMessage.data?.message?.receiverRole === "therapist"
        );

        const emptyMessage = await request(
            "POST",
            `/messages/therapist/${clientA._id}`,
            { text: "   " },
            therapistA.token
        );
        const longMessage = await request(
            "POST",
            `/messages/therapist/${clientA._id}`,
            { text: "x".repeat(5001) },
            therapistA.token
        );
        record(
            "Empty and oversized messages are rejected",
            emptyMessage.status === 400 && longMessage.status === 400
        );

        const therapistCrossAccess = await request(
            "GET",
            `/messages/therapist/${clientA._id}`,
            undefined,
            therapistB.token
        );
        const therapistForeignClient = await request(
            "GET",
            `/messages/therapist/${clientB._id}`,
            undefined,
            therapistA.token
        );
        const clientCrossAccess = await request(
            "GET",
            `/messages/client?clientId=${clientB._id}`,
            undefined,
            clientAAuth.token
        );
        const clientRoleDenied = await request(
            "GET",
            `/messages/therapist/${clientA._id}`,
            undefined,
            clientAAuth.token
        );
        const therapistClientEndpoint = await request(
            "GET",
            "/messages/client",
            undefined,
            therapistA.token
        );
        const therapistClientNotifications = await request(
            "GET",
            "/notifications/client",
            undefined,
            therapistA.token
        );
        const clientTherapistNotifications = await request(
            "GET",
            "/notifications/therapist",
            undefined,
            clientAAuth.token
        );
        record(
            "Cross-therapist, cross-client, and cross-role access is denied",
            therapistCrossAccess.status === 404 &&
                therapistForeignClient.status === 404 &&
                clientCrossAccess.status === 200 &&
                clientCrossAccess.data?.messages?.every(
                    (message) => message.client === clientA._id
                ) &&
                clientRoleDenied.status === 403 &&
                therapistClientEndpoint.status === 403 &&
                therapistClientNotifications.status === 403 &&
                clientTherapistNotifications.status === 403
        );

        let paginationMessages = true;
        for (let index = 1; index <= 4; index += 1) {
            const response = await request(
                "POST",
                `/messages/therapist/${clientA._id}`,
                { text: `Synthetic page message ${index}` },
                therapistA.token
            );
            paginationMessages = paginationMessages && response.status === 201;
        }
        const pageOne = await request(
            "GET",
            `/messages/therapist/${clientA._id}?page=1&limit=2`,
            undefined,
            therapistA.token
        );
        const pageTwo = await request(
            "GET",
            `/messages/therapist/${clientA._id}?page=2&limit=2`,
            undefined,
            therapistA.token
        );
        record(
            "Message history paginates without duplicate records",
            paginationMessages &&
                pageOne.status === 200 &&
                pageTwo.status === 200 &&
                pageOne.data.messages.length === 2 &&
                pageTwo.data.messages.length === 2 &&
                pageOne.data.pagination.hasMore &&
                !pageOne.data.messages.some((message) =>
                    pageTwo.data.messages.some((other) => other._id === message._id)
                )
        );
        const editMessage = await request(
            "PUT",
            `/messages/therapist/${clientA._id}`,
            { text: "Attempted edit" },
            therapistA.token
        );
        const deleteMessage = await request(
            "DELETE",
            `/messages/therapist/${clientA._id}`,
            undefined,
            therapistA.token
        );
        record(
            "Message editing and deletion are not exposed",
            editMessage.status === 404 && deleteMessage.status === 404
        );

        const therapistConversations = await request(
            "GET",
            "/messages/therapist/conversations",
            undefined,
            therapistA.token
        );
        const unreadBeforeRead = therapistConversations.data?.conversations?.find(
            (item) => item.clientId === clientA._id
        )?.unreadCount;
        const readTherapist = await request(
            "PATCH",
            `/messages/therapist/${clientA._id}/read`,
            undefined,
            therapistA.token
        );
        const clientRead = await request(
            "PATCH",
            "/messages/client/read",
            undefined,
            clientAAuth.token
        );
        const unreadMessages = await Message.countDocuments({
            therapist: therapistA.data.therapist.id,
            client: clientA._id,
            readAt: null
        });
        record(
            "Unread message counts and participant read status update correctly",
            unreadBeforeRead > 0 &&
                readTherapist.status === 200 &&
                clientRead.status === 200 &&
                unreadMessages === 0
        );

        const invitationNotifications = await getNotifications(
            "therapist",
            therapistA.token
        );
        const clientNotifications = await getNotifications(
            "client",
            clientAAuth.token
        );
        const clientBNotifications = await getNotifications(
            "client",
            clientBAuth.token
        );
        record(
            "New-message and invitation-accepted notifications are created for the correct recipient",
            invitationNotifications.status === 200 &&
                invitationNotifications.data.notifications.some(
                    (item) => item.type === "invitation_accepted"
                ) &&
                invitationNotifications.data.notifications.some(
                    (item) => item.type === "new_message"
                ) &&
                clientNotifications.status === 200 &&
                clientNotifications.data.notifications.some(
                    (item) => item.type === "new_message"
                ) &&
                clientBNotifications.data.notifications.length === 0
        );
        const therapistNotificationPage = await request(
            "GET",
            "/notifications/therapist?page=1&limit=1",
            undefined,
            therapistA.token
        );
        record(
            "Notification results support pagination",
            therapistNotificationPage.status === 200 &&
                therapistNotificationPage.data.notifications.length === 1 &&
                therapistNotificationPage.data.pagination.hasMore
        );

        const beforeDuplicate = await Notification.countDocuments({
            recipient: clientAAccount._id,
            recipientRole: "client",
            type: "new_message"
        });
        const storedMessage = await Message.findById(therapistMessageId);
        await notifyMessageReceived(storedMessage);
        await notifyMessageReceived(storedMessage);
        const afterDuplicate = await Notification.countDocuments({
            recipient: clientAAccount._id,
            recipientRole: "client",
            type: "new_message"
        });
        record(
            "Retrying a message notification does not create duplicates",
            afterDuplicate === beforeDuplicate
        );

        const clientNotification = clientNotifications.data.notifications.find(
            (item) => item.type === "new_message"
        );
        const forbiddenRead = await request(
            "PATCH",
            `/notifications/client/${clientNotification._id}/read`,
            undefined,
            clientBAuth.token
        );
        const markOne = await request(
            "PATCH",
            `/notifications/client/${clientNotification._id}/read`,
            undefined,
            clientAAuth.token
        );
        const markAll = await request(
            "PATCH",
            "/notifications/client/read-all",
            undefined,
            clientAAuth.token
        );
        const unreadCount = await request(
            "GET",
            "/notifications/client/unread-count",
            undefined,
            clientAAuth.token
        );
        const deleteNotification = await request(
            "DELETE",
            `/notifications/client/${clientNotification._id}`,
            undefined,
            clientAAuth.token
        );
        record(
            "Notification ownership, mark-one, mark-all, unread count, and delete work",
            forbiddenRead.status === 404 &&
                markOne.status === 200 &&
                markAll.status === 200 &&
                unreadCount.status === 200 &&
                unreadCount.data.unreadCount === 0 &&
                deleteNotification.status === 200
        );

        const beforeBookingNotifications = await Notification.countDocuments({
            recipientRole: "client",
            recipient: clientAAccount._id,
            type: "appointment_booked"
        });
        const beforeTherapistBookingNotifications =
            await Notification.countDocuments({
                recipientRole: "therapist",
                recipient: therapistA.data.therapist.id,
                type: "appointment_booked"
            });
        const futureStart = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000);
        const futureEnd = new Date(futureStart.getTime() + 60 * 60 * 1000);
        const appointmentResponse = await request(
            "POST",
            "/appointments",
            {
                clientId: clientA._id,
                appointmentDate: futureStart.toISOString(),
                endDate: futureEnd.toISOString()
            },
            therapistA.token
        );
        const appointmentId = appointmentResponse.data?.appointment?._id;
        const bookingCount = await Notification.countDocuments({
            recipientRole: "client",
            recipient: clientAAccount._id,
            type: "appointment_booked"
        });
        const therapistBookingCount = await Notification.countDocuments({
            recipientRole: "therapist",
            recipient: therapistA.data.therapist.id,
            type: "appointment_booked"
        });
        const failedBooking = await request(
            "POST",
            "/appointments",
            {
                clientId: clientA._id,
                appointmentDate: new Date(Date.now() - 60000).toISOString(),
                endDate: new Date(Date.now() + 60000).toISOString()
            },
            therapistA.token
        );
        const countAfterFailedBooking = await Notification.countDocuments({
            recipientRole: "client",
            recipient: clientAAccount._id,
            type: "appointment_booked"
        });
        const therapistCountAfterFailedBooking =
            await Notification.countDocuments({
                recipientRole: "therapist",
                recipient: therapistA.data.therapist.id,
                type: "appointment_booked"
            });
        record(
            "Appointment booking notifies both participants only after success",
            appointmentResponse.status === 201 &&
                bookingCount === beforeBookingNotifications + 1 &&
                therapistBookingCount ===
                    beforeTherapistBookingNotifications + 1 &&
                failedBooking.status === 400 &&
                countAfterFailedBooking === bookingCount &&
                therapistCountAfterFailedBooking === therapistBookingCount,
            JSON.stringify({
                bookingStatus: appointmentResponse.status,
                failedBookingStatus: failedBooking.status,
                before: beforeBookingNotifications,
                afterBooking: bookingCount,
                afterFailure: countAfterFailedBooking,
                therapistBefore: beforeTherapistBookingNotifications,
                therapistAfterBooking: therapistBookingCount,
                therapistAfterFailure: therapistCountAfterFailedBooking
            })
        );

        const rescheduledStart = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000);
        const rescheduledEnd = new Date(rescheduledStart.getTime() + 60 * 60 * 1000);
        const rescheduled = await request(
            "PUT",
            `/appointments/${appointmentId}`,
            {
                appointmentDate: rescheduledStart.toISOString(),
                endDate: rescheduledEnd.toISOString()
            },
            therapistA.token
        );
        const cancelled = await request(
            "PATCH",
            `/appointments/${appointmentId}/status`,
            { status: "cancelled" },
            therapistA.token
        );
        const appointmentEventCount = await Notification.countDocuments({
            recipientRole: "client",
            recipient: clientAAccount._id,
            relatedResourceId: appointmentId,
            type: {
                $in: ["appointment_rescheduled", "appointment_cancelled"]
            }
        });
        record(
            "Reschedule and cancellation notifications follow successful updates",
            rescheduled.status === 200 &&
                cancelled.status === 200 &&
                appointmentEventCount === 2
        );

        const reminderStart = new Date(Date.now() + 60 * 60 * 1000);
        const reminderEnd = new Date(reminderStart.getTime() + 60 * 60 * 1000);
        const reminderAppointment = await Appointment.create({
            therapist: therapistA.data.therapist.id,
            client: clientA._id,
            appointmentDate: reminderStart,
            endDate: reminderEnd,
            status: "scheduled"
        });
        await processSessionReminders();
        const reminderCount = await Notification.countDocuments({
            relatedResourceId: reminderAppointment._id,
            type: "session_reminder"
        });
        await processSessionReminders();
        const repeatedReminderCount = await Notification.countDocuments({
            relatedResourceId: reminderAppointment._id,
            type: "session_reminder"
        });
        record(
            "Session reminders are delivered to both participants once",
            reminderCount === 2 && repeatedReminderCount === reminderCount
        );

        const packageRecord = await Package.create({
            therapist: therapistA.data.therapist.id,
            name: `Dummy Payment Package ${stamp}`,
            description: "Synthetic notification test package",
            price: 99,
            sessions: 1,
            validityDays: 30,
            isActive: true
        });
        const clientAccount = await ClientAccount.findOne({
            client: clientA._id,
            therapist: therapistA.data.therapist.id
        });
        const purchase = await ClientPackagePurchase.create({
            therapist: therapistA.data.therapist.id,
            client: clientA._id,
            clientAccount: clientAccount._id,
            package: packageRecord._id,
            packageSnapshot: {
                name: packageRecord.name,
                description: packageRecord.description,
                price: 99,
                sessions: 1,
                validityDays: 30
            },
            totalSessions: 1,
            remainingSessions: 1,
            status: "pending"
        });
        const beforePendingNotification = await Notification.countDocuments({
            relatedResourceId: purchase._id,
            type: "payment_captured"
        });
        await notifyPaymentCaptured(purchase);
        purchase.status = "paid";
        purchase.paymentId = `pay_test_${stamp}`;
        purchase.paymentVerifiedAt = new Date();
        await purchase.save();
        await notifyPaymentCaptured(purchase);
        await notifyPaymentCaptured(purchase);
        const paymentNotificationCount = await Notification.countDocuments({
            relatedResourceId: purchase._id,
            type: "payment_captured"
        });
        record(
            "Payment notifications require captured status and deduplicate retries",
            beforePendingNotification === 0 && paymentNotificationCount === 2
        );

        const existingAppointments = await request(
            "GET",
            "/appointments",
            undefined,
            therapistA.token
        );
        const existingInvoices = await request(
            "GET",
            "/invoices",
            undefined,
            therapistA.token
        );
        const existingSubscription = await request(
            "GET",
            "/subscription",
            undefined,
            therapistA.token
        );
        const existingPaymentHistory = await request(
            "GET",
            "/client-package-purchases/therapist-history",
            undefined,
            therapistA.token
        );
        const invalidOrder = await request(
            "POST",
            "/razorpay/create-order",
            { purchaseId: "invalid" },
            clientAAuth.token
        );
        const incompleteVerification = await request(
            "POST",
            "/razorpay/verify-payment",
            {},
            clientAAuth.token
        );
        record(
            "Appointment, invoice, subscription, payment-history, and Razorpay validation routes remain reachable",
            existingAppointments.status === 200 &&
                existingInvoices.status === 200 &&
                existingSubscription.status === 200 &&
                existingPaymentHistory.status === 200 &&
                invalidOrder.status === 400 &&
                incompleteVerification.status === 400
        );

        const therapistSocket = await connectSocket(therapistA.token);
        const clientSocket = await connectSocket(clientAAuth.token);
        const therapistJoin = await emitWithAck(
            therapistSocket,
            "conversation:join",
            { clientId: clientA._id }
        );
        const therapistForeignJoin = await emitWithAck(
            therapistSocket,
            "conversation:join",
            { clientId: clientB._id }
        );
        const clientForeignJoin = await emitWithAck(
            clientSocket,
            "conversation:join",
            {
                clientId: clientB._id,
                therapistId: therapistB.data.therapist.id
            }
        );
        const clientJoin = await emitWithAck(
            clientSocket,
            "conversation:join",
            { clientId: clientA._id }
        );
        const realtimeMessage = waitForEvent(clientSocket, "message:new");
        const socketSend = await emitWithAck(
            therapistSocket,
            "message:send",
            { clientId: clientA._id, text: "Synthetic socket delivery" }
        );
        const deliveredMessage = await realtimeMessage;
        record(
            "Socket rooms authenticate participants and deliver messages in real time",
            therapistJoin.ok &&
                clientJoin.ok &&
                !therapistForeignJoin.ok &&
                !clientForeignJoin.ok &&
                socketSend.ok &&
                deliveredMessage.text === "Synthetic socket delivery"
        );

        let invalidSocketRejected = false;
        try {
            await connectSocket("invalid-dummy-token");
        } catch {
            invalidSocketRejected = true;
        }
        record("Socket connections reject invalid JWTs", invalidSocketRejected);
    } catch (error) {
        record(
            "Messaging and notification integration execution",
            false,
            error.cause?.code
                ? `${error.message} (${error.cause.code})`
                : error.message
        );
    } finally {
        for (const socket of openSockets) socket.disconnect();
        try {
            await cleanup();
        } catch (error) {
            record("Disposable messaging data cleanup", false, error.message);
            if (mongoose.connection.readyState) await mongoose.disconnect();
        }
    }

    const failed = results.filter((result) => !result.passed);
    console.log(`\nMessaging/notification integration summary: ${results.length - failed.length}/${results.length} passed`);
    if (failed.length) process.exitCode = 1;
}

main();
