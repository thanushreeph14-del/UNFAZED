const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { after, test } = require("node:test");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const AuthSession = require("../models/AuthSession");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const ClientPackagePurchase = require("../models/ClientPackagePurchase");
const Appointment = require("../models/Appointment");
const appointmentScheduleService = require("../services/appointmentScheduleService");
const {
    getAllowedOrigins,
    isAllowedOrigin
} = require("../config/cors");
const {
    validateRuntimeEnvironment
} = require("../config/validateEnvironment");
const clientAuthMiddleware = require("../middleware/clientAuthMiddleware");
const {
    authenticateSocket,
    authorizeConversation
} = require("../services/socketService");
const {
    configureRealtime,
    disconnectUser
} = require("../services/realtimeService");

const originalEnvironment = { ...process.env };
const originalClientAccountFindOne = ClientAccount.findOne;
const originalClientExists = Client.exists;
const originalClientFindOne = Client.findOne;
const originalPurchaseFindOne = ClientPackagePurchase.findOne;
const originalAppointmentFindOne = Appointment.findOne;
const originalAppointmentFindOneAndUpdate = Appointment.findOneAndUpdate;
const originalWithAppointmentScheduleLock =
    appointmentScheduleService.withAppointmentScheduleLock;
const originalBcryptCompare = bcrypt.compare;
const originalConsoleError = console.error;
const originalAuthSessionFindOne = AuthSession.findOne;

process.env.JWT_SECRET = "synthetic-security-audit-secret";
process.env.RAZORPAY_KEY_ID = "rzp_test_synthetic";
process.env.RAZORPAY_KEY_SECRET = "synthetic-security-audit-secret";
process.env.AUTH_JWT_ISSUER = "unfazed-api";
process.env.AUTH_JWT_AUDIENCE = "unfazed-web";

const therapistId = "64b000000000000000000001";
const clientId = "64b000000000000000000002";
const accountId = "64b000000000000000000003";
const sessionId = "64b000000000000000000004";
const clientSession = {
    _id: new mongoose.Types.ObjectId(sessionId),
    role: "client",
    accountId: new mongoose.Types.ObjectId(accountId),
    clientId: new mongoose.Types.ObjectId(clientId),
    therapistId: new mongoose.Types.ObjectId(therapistId),
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
    revokedAt: null
};
const clientToken = jwt.sign({
    clientAccountId: accountId,
    clientId,
    therapistId,
    role: "client",
    sid: sessionId,
    tokenUse: "access"
}, process.env.JWT_SECRET, {
    expiresIn: "5m",
    issuer: "unfazed-api",
    audience: "unfazed-web",
    subject: accountId
});
AuthSession.findOne = async () => clientSession;
const razorpay = require("../config/razorpay");
const {
    verifyRazorpayPayment
} = require("../controllers/razorpayController");
const {
    updateAppointmentStatus
} = require("../controllers/appointmentController");
const { loginClient } = require("../controllers/clientAuthController");

after(() => {
    process.env = originalEnvironment;
    ClientAccount.findOne = originalClientAccountFindOne;
    Client.exists = originalClientExists;
    Client.findOne = originalClientFindOne;
    ClientPackagePurchase.findOne = originalPurchaseFindOne;
    Appointment.findOne = originalAppointmentFindOne;
    Appointment.findOneAndUpdate = originalAppointmentFindOneAndUpdate;
    appointmentScheduleService.withAppointmentScheduleLock =
        originalWithAppointmentScheduleLock;
    bcrypt.compare = originalBcryptCompare;
    AuthSession.findOne = originalAuthSessionFindOne;
    console.error = originalConsoleError;
    configureRealtime(null);
});

function createResponse() {
    return {
        statusCode: null,
        body: null,
        status(code) {
            this.statusCode = code;
            return this;
        },
        json(body) {
            this.body = body;
            return this;
        }
    };
}

test("CORS accepts only configured origins and requires production configuration", () => {
    const allowed = getAllowedOrigins({
        NODE_ENV: "production",
        CORS_ALLOWED_ORIGINS:
            "https://app.example.test/path, https://admin.example.test"
    });

    assert.deepEqual(allowed, [
        "https://app.example.test",
        "https://admin.example.test"
    ]);
    assert.equal(isAllowedOrigin("https://app.example.test", allowed), true);
    assert.equal(isAllowedOrigin("https://other.example.test", allowed), false);
    assert.equal(isAllowedOrigin(undefined, allowed), true);
    assert.throws(
        () => getAllowedOrigins({ NODE_ENV: "production" }),
        /CORS_ALLOWED_ORIGINS or FRONTEND_URL/
    );
});

test("runtime validation rejects missing credentials and the sample production JWT secret", () => {
    assert.throws(
        () => validateRuntimeEnvironment({ NODE_ENV: "development" }),
        /MONGO_URI, JWT_SECRET/
    );
    assert.throws(
        () => validateRuntimeEnvironment({
            NODE_ENV: "production",
            MONGO_URI: "mongodb://database.example.test/app",
            JWT_SECRET: " replace_with_a_long_random_secret "
        }),
        /non-placeholder value/
    );
    assert.doesNotThrow(() => validateRuntimeEnvironment({
        NODE_ENV: "production",
        MONGO_URI: "mongodb://database.example.test/app",
        JWT_SECRET: "synthetic-production-secret-with-32-plus-characters"
    }));
});

test("inactive or deleted clients cannot use their existing bearer token", async () => {
    ClientAccount.findOne = async () => ({
        _id: accountId,
        client: clientId,
        therapist: therapistId
    });
    Client.exists = async (filter) => {
        assert.deepEqual(filter, {
            _id: clientId,
            therapist: therapistId,
            status: "active"
        });
        return null;
    };

    const req = {
        headers: { authorization: `Bearer ${clientToken}` }
    };
    const res = createResponse();
    let passed = false;

    await clientAuthMiddleware(req, res, () => {
        passed = true;
    });

    assert.equal(passed, false);
    assert.equal(res.statusCode, 401);
    assert.equal(res.body.message, "Client account is unavailable");
});

test("inactive clients cannot log in or establish an authorized socket conversation", async () => {
    ClientAccount.findOne = () => ({
        select: async () => ({
            _id: accountId,
            client: clientId,
            therapist: therapistId,
            email: "client@example.test",
            passwordHash: "synthetic-hash"
        })
    });
    Client.exists = async () => null;
    Client.findOne = (filter) => ({
        select: async () => {
            assert.deepEqual(filter, {
                _id: clientId,
                therapist: therapistId,
                status: "active"
            });
            return null;
        }
    });
    bcrypt.compare = async () => true;

    const loginResponse = createResponse();
    await loginClient(
        {
            body: {
                email: "client@example.test",
                password: "synthetic-password"
            }
        },
        loginResponse
    );
    assert.equal(loginResponse.statusCode, 401);
    assert.equal(loginResponse.body.message, "Invalid email or password");

    const socket = {
        handshake: { auth: { token: clientToken } },
        data: {}
    };
    let socketError;
    await authenticateSocket(socket, (error) => {
        socketError = error;
    });
    assert.equal(socketError.message, "Authentication required");

    const conversation = await authorizeConversation({
        role: "client",
        clientId,
        therapistId
    }, { clientId, therapistId });
    assert.equal(conversation, null);
});

test("client portal revocation disconnects existing client sockets", () => {
    let disconnectedRoom;
    let forceDisconnect;
    configureRealtime({
        in(room) {
            return {
                disconnectSockets(force) {
                    disconnectedRoom = room;
                    forceDisconnect = force;
                }
            };
        }
    });

    disconnectUser("client", accountId);

    assert.equal(disconnectedRoom, `user:client:${accountId}`);
    assert.equal(forceDisconnect, true);
    configureRealtime(null);
});

test("reopening a cancelled appointment is rejected when it overlaps", async () => {
    const appointmentId = "64b000000000000000000005";
    const start = new Date(Date.now() + 60 * 60 * 1000);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    let updateCalled = false;

    appointmentScheduleService.withAppointmentScheduleLock =
        async (currentTherapistId, operation) => {
            assert.equal(currentTherapistId, therapistId);
            return operation({});
        };
    Appointment.findOne = (filter) => {
        const existing = filter._id === appointmentId;
        if (!existing) {
            assert.deepEqual(filter, {
                _id: { $ne: appointmentId },
                therapist: therapistId,
                status: { $ne: "cancelled" },
                appointmentDate: { $lt: end },
                endDate: { $gt: start }
            });
        }
        const result = existing
            ? {
                status: "cancelled",
                appointmentDate: start,
                endDate: end
            }
            : { _id: "overlapping-appointment" };
        return {
            session() {
                return this;
            },
            select: async () => result,
            then(resolve, reject) {
                return Promise.resolve(result).then(resolve, reject);
            }
        };
    };
    Appointment.findOneAndUpdate = async () => {
        updateCalled = true;
    };

    const res = createResponse();
    await updateAppointmentStatus(
        {
            params: { id: appointmentId },
            body: { status: "scheduled" },
            therapistId
        },
        res
    );

    assert.equal(res.statusCode, 409);
    assert.equal(updateCalled, false);
});

test("payment provider errors are not returned or logged to the caller", async () => {
    const purchaseId = "64b000000000000000000004";
    const orderId = "order_synthetic";
    const paymentId = "payment_synthetic";
    const secretProviderDetail = "synthetic-provider-secret-detail";
    const signature = crypto
        .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
        .update(`${orderId}|${paymentId}`)
        .digest("hex");

    ClientPackagePurchase.findOne = async () => ({
        _id: purchaseId,
        status: "pending",
        paymentOrderId: orderId,
        packageSnapshot: { price: 100 }
    });
    razorpay.payments.fetch = async () => {
        throw new Error(secretProviderDetail);
    };

    const logs = [];
    console.error = (...args) => logs.push(args);
    const res = createResponse();
    await verifyRazorpayPayment(
        {
            body: {
                purchaseId,
                razorpay_order_id: orderId,
                razorpay_payment_id: paymentId,
                razorpay_signature: signature
            }
        },
        res
    );

    assert.equal(res.statusCode, 500);
    assert.equal(
        res.body.message,
        "Payment verification or invoice generation needs attention"
    );
    assert.equal(Object.prototype.hasOwnProperty.call(res.body, "error"), false);
    assert.doesNotMatch(JSON.stringify(logs), new RegExp(secretProviderDetail));
});
