const mongoose = require("mongoose");
const ClientAccount = require("../models/ClientAccount");
const Client = require("../models/Client");
const {
    authenticateAccessToken
} = require("../services/authSessionService");

const clientAuthMiddleware = async (req, res, next) => {
    const authHeader = req.headers.authorization;
    const match = typeof authHeader === "string"
        ? /^Bearer ([^\s]+)$/i.exec(authHeader)
        : null;
    if (!match) {
        return res.status(401).json({
            message: "Client authentication required"
        });
    }

    try {
        const { decoded, session } = await authenticateAccessToken(
            match[1],
            "client"
        );
        if (
            !mongoose.Types.ObjectId.isValid(decoded.clientAccountId) ||
            !mongoose.Types.ObjectId.isValid(decoded.clientId) ||
            !mongoose.Types.ObjectId.isValid(decoded.therapistId)
        ) {
            return res.status(401).json({
                message: "Invalid, expired, or revoked client token"
            });
        }

        const account = await ClientAccount.findOne({
            _id: session.accountId,
            client: session.clientId,
            therapist: session.therapistId,
            isActive: true
        });
        if (!account) {
            return res.status(401).json({
                message: "Client account is unavailable"
            });
        }

        const client = await Client.exists({
            _id: account.client,
            therapist: account.therapist,
            status: "active"
        });
        if (!client) {
            return res.status(401).json({
                message: "Client account is unavailable"
            });
        }

        req.clientAccountId = account._id;
        req.clientId = account.client;
        req.therapistId = account.therapist;
        req.authSession = session;
        req.authRole = decoded.role;
        return next();
    } catch (error) {
        if (error.code === "ROLE_MISMATCH") {
            return res.status(403).json({
                message: "Client access only"
            });
        }
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError" ||
            error.code === "INVALID_TOKEN" ||
            error.code === "SESSION_UNAVAILABLE" ||
            error.code === "SESSION_IDENTITY_MISMATCH"
        ) {
            return res.status(401).json({
                message: "Invalid or expired client token"
            });
        }

        console.error("Client authentication failed:", {
            name: error.name || "Error",
            code: error.code || "UNKNOWN"
        });
        return res.status(500).json({
            message: "Client authentication failed"
        });
    }
};

module.exports = clientAuthMiddleware;
