const emailService = require("../services/emailService");
const { EMAIL_PATTERN } = emailService;
const {
    createPasswordResetToken,
    resetPassword
} = require("../services/passwordResetService");
const Therapist = require("../models/Therapist");
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const { clearSessionCookies } = require(
    "../services/authSessionService"
);

const GENERIC_REQUEST_MESSAGE =
    "If an account exists for that email, password reset instructions will be sent.";
const EMAIL_UNAVAILABLE_MESSAGE =
    "Password reset email is temporarily unavailable. Please try again later.";

function normalizeEmail(value) {
    if (typeof value !== "string") return null;
    const email = value.trim().toLowerCase();
    return email.length <= 254 && EMAIL_PATTERN.test(email)
        ? email
        : null;
}

function logPasswordResetFailure(action, role, error) {
    console.error(`Password reset ${action} failed:`, {
        role,
        name: error.name || "Error",
        code: error.code || "UNKNOWN"
    });
}

function createForgotPasswordHandler(role) {
    if (!["therapist", "client"].includes(role)) {
        throw new Error("Invalid password reset role.");
    }

    return async (req, res) => {
        res.set("Cache-Control", "no-store");
        const email = normalizeEmail(req.body?.email);
        if (!email) {
            return res.status(400).json({
                message: "Enter a valid email address."
            });
        }

        try {
            emailService.buildPasswordResetUrl(role, "0".repeat(64));
        } catch (error) {
            logPasswordResetFailure("configuration", role, error);
            return res.status(503).json({
                message: EMAIL_UNAVAILABLE_MESSAGE
            });
        }

        const providerStatus = await emailService.verifyEmailConnection();
        if (!["verified", "ready_to_send"].includes(providerStatus.status)) {
            if (providerStatus.status === "not_configured") {
                console.warn(
                    "Password reset email is unavailable because no email provider is configured.",
                    { role }
                );
            }
            return res.status(503).json({
                message: EMAIL_UNAVAILABLE_MESSAGE
            });
        }
        console.info("Password reset email provider selected:", {
            role,
            provider: providerStatus.provider
        });

        try {
            const Account = role === "therapist"
                ? Therapist
                : ClientAccount;
            const accounts = await Account.find(
                role === "therapist"
                    ? { email }
                    : { email, isActive: true }
            ).select("_id name email client therapist isActive");

            const clientProfiles = role === "client" && accounts.length
                ? await Client.find({
                    _id: { $in: accounts.map((account) => account.client) },
                    status: "active"
                }).select("_id name therapist")
                : [];
            const clientsById = new Map(clientProfiles.map((client) => [
                String(client._id),
                client
            ]));

            for (const account of accounts) {
                const client = role === "client"
                    ? clientsById.get(String(account.client))
                    : null;
                const activeAccount = role === "therapist" || (
                    client &&
                    String(client.therapist) === String(account.therapist)
                );
                if (!activeAccount) continue;

                const reset = await createPasswordResetToken(
                    role,
                    account._id
                );
                const resetUrl = emailService.buildPasswordResetUrl(
                    role,
                    reset.token
                );
                const delivery = await emailService.sendPasswordResetEmail({
                    email: account.email,
                    name: role === "client" ? client.name : account.name,
                    role,
                    resetUrl
                });
                if (delivery.status !== "sent") {
                    console.error("Password reset email was not accepted:", {
                        role,
                        status: delivery.status,
                        failureCategory: delivery.failureCategory || "unknown"
                    });
                }
            }

            return res.status(202).json({
                message: GENERIC_REQUEST_MESSAGE
            });
        } catch (error) {
            logPasswordResetFailure("request", role, error);
            return res.status(202).json({
                message: GENERIC_REQUEST_MESSAGE
            });
        }
    };
}

function createResetPasswordHandler(role) {
    if (!["therapist", "client"].includes(role)) {
        throw new Error("Invalid password reset role.");
    }

    return async (req, res) => {
        res.set("Cache-Control", "no-store");
        const { token, password } = req.body || {};
        if (
            typeof token !== "string" ||
            !/^[a-f0-9]{64}$/i.test(token)
        ) {
            return res.status(400).json({
                message: "This password reset link is invalid or expired."
            });
        }
        if (
            typeof password !== "string" ||
            password.length < 8 ||
            Buffer.byteLength(password, "utf8") > 72
        ) {
            return res.status(400).json({
                message: "Password must contain at least 8 characters and be no more than 72 bytes."
            });
        }

        try {
            const updated = await resetPassword({ role, token, password });
            if (!updated) {
                return res.status(400).json({
                    message: "This password reset link is invalid or expired."
                });
            }
            clearSessionCookies(res, role);
            return res.status(200).json({
                message: "Password updated. Sign in with your new password."
            });
        } catch (error) {
            logPasswordResetFailure("submission", role, error);
            return res.status(503).json({
                message: "Password reset is temporarily unavailable. Please try again."
            });
        }
    };
}

module.exports = {
    GENERIC_REQUEST_MESSAGE,
    normalizeEmail,
    createForgotPasswordHandler,
    createResetPasswordHandler
};
