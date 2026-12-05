
const jwt = require("jsonwebtoken");
const ClientAccount = require("../models/ClientAccount");

const clientAuthMiddleware = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "Client authentication required"
            });
        }

        const token = authHeader.split(" ")[1];

        const decoded = jwt.verify(
            token,
            process.env.JWT_SECRET
        );

        if (
            decoded.role !== "client" ||
            !decoded.clientAccountId
        ) {
            return res.status(403).json({
                message: "Client access only"
            });
        }

        const account = await ClientAccount.findOne({
            _id: decoded.clientAccountId,
            client: decoded.clientId,
            therapist: decoded.therapistId,
            isActive: true
        });

        if (!account) {
            return res.status(401).json({
                message: "Client account is unavailable"
            });
        }

        req.clientAccountId = account._id;
        req.clientId = account.client;
        req.therapistId = account.therapist;

        next();

    } catch (error) {
        if (
            error.name === "JsonWebTokenError" ||
            error.name === "TokenExpiredError"
        ) {
            return res.status(401).json({
                message: "Invalid or expired client token"
            });
        }

        console.error("Client Authentication Error:", error);

        return res.status(500).json({
            message: "Client authentication failed"
        });
    }
};

module.exports = clientAuthMiddleware;
