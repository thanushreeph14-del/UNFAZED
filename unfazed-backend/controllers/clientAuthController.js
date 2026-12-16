
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");
const ClientInvitation = require("../models/ClientInvitation");
const {
    notifyInvitationAccepted
} = require("../services/notificationService");
const {
    cookieNames,
    readCookie,
    revokeRefreshToken,
    createLoginSession
} = require("../services/authSessionService");
const {
    notifySuccessfulLogin
} = require("../services/loginNotificationService");

// CLIENT REGISTRATION
const registerClient = async (req, res) => {
    try {
        const { token, password } = req.body;

        if (!token || !/^[a-f0-9]{64}$/i.test(token)) {
            return res.status(400).json({
                message: "Invalid invitation token"
            });
        }

        if (!password || password.length < 8) {
            return res.status(400).json({
                message: "Password must contain at least 8 characters"
            });
        }

        const tokenHash = crypto
            .createHash("sha256")
            .update(token)
            .digest("hex");

        const invitation = await ClientInvitation.findOne({
            tokenHash,
            status: "pending",
            expiresAt: { $gt: new Date() }
        }).select("+tokenHash");

        if (!invitation) {
            return res.status(400).json({
                message: "Invitation is invalid, expired, or already used"
            });
        }

        const existingAccount = await ClientAccount.findOne({
            client: invitation.client
        });

        if (existingAccount) {
            return res.status(409).json({
                message: "Unable to complete registration with the provided details"
            });
        }

        const account = await ClientAccount.create({
            client: invitation.client,
            therapist: invitation.therapist,
            email: invitation.email,
            passwordHash: password,
            isVerified: true,
            isActive: true
        });

        // Mark invitation as accepted
        const acceptedInvitation = await ClientInvitation.findOneAndUpdate(
            {
                _id: invitation._id,
                status: "pending",
                expiresAt: { $gt: new Date() }
            },
            {
                $set: {
                    status: "accepted",
                    acceptedAt: new Date()
                }
            },
            { returnDocument: "after" }
        );

        if (!acceptedInvitation) {
            await ClientAccount.deleteOne({ _id: account._id });

            return res.status(400).json({
                message: "Invitation could not be accepted. Please try again."
            });
        }

        await notifyInvitationAccepted(acceptedInvitation);

        res.status(201).json({
            message: "Client account created successfully. You can now log in."
        });

    } catch (error) {
        console.error("Client Registration Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to register client"
        });
    }
};

// CLIENT LOGIN
const loginClient = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        const account = await ClientAccount.findOne({
            email: email.trim().toLowerCase(),
            isActive: true
        }).select("+passwordHash");

        if (!account) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const passwordMatch = await bcrypt.compare(
            password,
            account.passwordHash
        );

        const activeClient = passwordMatch
            ? await Client.exists({
                _id: account.client,
                therapist: account.therapist,
                status: "active"
            })
            : false;

        if (!passwordMatch || !activeClient) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const previousRefresh = readCookie(
            req,
            cookieNames("client").refresh
        );
        if (previousRefresh) {
            await revokeRefreshToken("client", previousRefresh);
        }
        const access = await createLoginSession(res, {
            role: "client",
            accountId: account._id,
            clientId: account.client,
            therapistId: account.therapist
        });
        void notifySuccessfulLogin({
            email: account.email,
            role: "client",
            loginAt: new Date(),
            userAgent: req.get?.("user-agent") ||
                req.headers?.["user-agent"]
        });

        res.status(200).json({
            message: "Client login successful",
            token: access.token,
            expiresIn: access.expiresIn,
            client: {
                id: account.client,
                email: account.email
            }
        });

    } catch (error) {
        console.error("Client Login Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to log in"
        });
    }
};

module.exports = {
    registerClient,
    loginClient
};
