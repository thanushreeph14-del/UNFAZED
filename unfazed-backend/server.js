
const express = require("express");
const mongoose = require("mongoose");
const dotenv = require("dotenv");
const cors = require("cors");

dotenv.config();

const app = express();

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

// CLIENT PACKAGE PURCHASE ROUTES
const clientPackagePurchaseRoutes = require(
    "./routes/clientPackagePurchaseRoutes"
);

// ==========================================
// GLOBAL MIDDLEWARE
// ==========================================

app.use(cors());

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

// ==========================================
// AUTHENTICATION ROUTES
// ==========================================

app.use("/api/auth", authRoutes);
app.use("/api/client-auth", clientAuthRoutes);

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

mongoose
    .connect(process.env.MONGO_URI)
    .then(() => {
        console.log("MongoDB Connected Successfully!");

        app.listen(PORT, () => {
            console.log(
                `UNFAZED Server running on port ${PORT}`
            );
        });
    })
    .catch((error) => {
        console.error(
            "MongoDB Connection Failed:",
            error.message
        );
    });
