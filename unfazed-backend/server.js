
const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");
const http = require("http");
const {
    getAllowedOrigins,
    isAllowedOrigin
} = require("./config/cors");
const { validateRuntimeEnvironment } = require("./config/validateEnvironment");
const { getTrustedProxyAddresses } = require("./config/proxyTrust");
const { initializeRateLimiters } = require("./middleware/rateLimiters");
const emailService = require("./services/emailService");
const googleOAuthRoutes = require("./routes/googleOAuthRoutes");

dotenv.config();
validateRuntimeEnvironment();

const app = express();
const allowedOrigins = getAllowedOrigins();
app.set("trust proxy", getTrustedProxyAddresses());

// ==========================================
// IMPORT ALL ROUTES
// ==========================================

const authRoutes = require("./routes/authRoutes");
const therapistRoutes = require("./routes/therapistRoutes");
const enquiryRoutes = require("./routes/enquiryRoutes");
const clientRoutes = require("./routes/clientRoutes");
const clientIntakeRoutes = require("./routes/clientIntakeRoutes");
const appointmentRoutes = require("./routes/appointmentRoutes");
const clientInvitationRoutes = require("./routes/clientInvitationRoutes");
const clientAuthRoutes = require("./routes/clientAuthRoutes");
const clientPortalRoutes = require("./routes/clientPortalRoutes");
const clientConsentRoutes = require("./routes/clientConsentRoutes");
const therapistConsentRoutes = require("./routes/therapistConsentRoutes");
const packageRoutes = require("./routes/packageRoutes");
const razorpayRoutes = require("./routes/razorpayRoutes");
const razorpayWebhookRoutes = require("./routes/razorpayWebhookRoutes");
const invoiceRoutes = require("./routes/invoiceRoutes");
const availabilityRoutes = require("./routes/availabilityRoutes");
const sessionNoteRoutes = require("./routes/sessionNoteRoutes");
const subscriptionRoutes = require("./routes/subscriptionRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");
const messageRoutes = require("./routes/messageRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const { initializeSocketServer } = require("./services/socketService");
const {
    startSessionReminderScheduler,
    validateNotificationSchedulerConfig
} = require("./services/notificationScheduler");
if (process.env.DISABLE_SESSION_REMINDER_SCHEDULER !== "true") {
    validateNotificationSchedulerConfig();
}

// CLIENT PACKAGE PURCHASE ROUTES
const clientPackagePurchaseRoutes = require(
    "./routes/clientPackagePurchaseRoutes"
);

// ==========================================
// GLOBAL MIDDLEWARE
// ==========================================

app.disable("x-powered-by");
app.use(cors({
    origin: (origin, callback) => {
        callback(null, isAllowedOrigin(origin, allowedOrigins));
    },
    credentials: true
}));

app.use(
    express.json({
        verify: (req, res, buf) => {
            req.rawBody = Buffer.from(buf);
        }
    })
);

// ==========================================
// HEALTH CHECK
// ==========================================

app.get("/", (req, res) => {
    res.status(200).json({
        success: true,
        message: "UNFAZED Backend Server is Running!"
    });
});

app.get("/api/health", (req, res) => {
    res.status(200).json({
        success: true,
        status: "ok",
        database:
            mongoose.connection.readyState === 1
                ? "connected"
                : "disconnected"
    });
});

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);
app.use("/api/client-auth", clientAuthRoutes);
app.use("/api/email/google", googleOAuthRoutes);

// ==========================================
// THERAPIST ROUTES
// ==========================================

app.use("/api/therapists", therapistRoutes);
app.use("/api/enquiries", enquiryRoutes);
app.use("/api/therapist-consent", therapistConsentRoutes);

// ==========================================
// AVAILABILITY ROUTES
// ==========================================

app.use("/api/availability", availabilityRoutes);
app.use("/api/session-notes", sessionNoteRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/notifications", notificationRoutes);

// ==========================================
// CLIENT MANAGEMENT ROUTES
// ==========================================

app.use("/api/clients", clientRoutes);
app.use("/api/client-intake", clientIntakeRoutes);
app.use("/api/client-invitations", clientInvitationRoutes);
app.use("/api/client-portal", clientPortalRoutes);
app.use("/api/client-portal/consent", clientConsentRoutes);

// ==========================================
// APPOINTMENT ROUTES
// ==========================================

app.use("/api/appointments", appointmentRoutes);

// ==========================================
// PACKAGE ROUTES
// ==========================================

app.use("/api/packages", packageRoutes);

app.use(
    "/api/client-package-purchases",
    clientPackagePurchaseRoutes
);

// ==========================================
// RAZORPAY PAYMENT ROUTES
// ==========================================

app.use("/api/razorpay/webhook", razorpayWebhookRoutes);
app.use("/api/razorpay", razorpayRoutes);

// ==========================================
// INVOICE ROUTES
// ==========================================

app.use("/api/invoices", invoiceRoutes);

// ==========================================
// DATABASE CONNECTION AND SERVER START
// ==========================================

const PORT = process.env.PORT || 5000;
const httpServer = http.createServer(app);
initializeSocketServer(httpServer, allowedOrigins);

initializeRateLimiters()
    .then(() => mongoose.connect(process.env.MONGO_URI))
    .then(() => {
        console.log("MongoDB Connected Successfully!");

        httpServer.listen(PORT, () => {
            console.log(
                `UNFAZED Server running on port ${PORT}`
            );
            emailService.verifyEmailConnection().then((result) => {
                if (result.status === "verified") {
                    console.log(
                        "Email provider authentication verified (not a delivery test):",
                        { provider: result.provider }
                    );
                } else if (result.status === "ready_to_send") {
                    console.log(
                        "Email provider is configured; authentication is checked when sending.",
                        { provider: result.provider }
                    );
                } else if (result.status === "not_configured") {
                    console.warn(
                        "No email provider is configured; password reset emails are unavailable."
                    );
                } else {
                    console.error(
                        "Email provider is unavailable; password reset emails may fail.",
                        { provider: result.provider || "unknown" }
                    );
                }
            }).catch((error) => {
                console.error("Email provider startup check failed:", {
                    name: error.name,
                    code: error.code || "UNKNOWN"
                });
            });
            if (process.env.DISABLE_SESSION_REMINDER_SCHEDULER !== "true") {
                startSessionReminderScheduler();
            }
        });
    })
    .catch((error) => {
        console.error(
            "Server startup failed:",
            {
                name: error.name,
                code: error.code || "UNKNOWN"
            }
        );
        process.exit(1);
    });
