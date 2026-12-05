
const crypto = require("crypto");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const ClientAccount = require("../models/ClientAccount");
const ClientInvitation = require("../models/ClientInvitation");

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
                message: "A client account already exists"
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
            { new: true }
        );

        if (!acceptedInvitation) {
            await ClientAccount.deleteOne({ _id: account._id });

            return res.status(400).json({
                message: "Invitation could not be accepted. Please try again."
            });
        }

        res.status(201).json({
            message: "Client account created successfully. You can now log in."
        });

    } catch (error) {
        console.error("Client Registration Error:", error);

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

        if (!passwordMatch) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const clientToken = jwt.sign(
            {
                clientAccountId: account._id,
                clientId: account.client,
                therapistId: account.therapist,
                role: "client"
            },
            process.env.JWT_SECRET,
            { expiresIn: "7d" }
        );

        res.status(200).json({
            message: "Client login successful",
            token: clientToken,
            client: {
                id: account.client,
                email: account.email
            }
        });

    } catch (error) {
        console.error("Client Login Error:", error);

        res.status(500).json({
            message: "Unable to log in"
        });
    }
};

module.exports = {
    registerClient,
    loginClient
};
