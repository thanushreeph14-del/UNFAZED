
const Therapist = require("../models/Therapist");
const bcrypt = require("bcryptjs");
const generateSlug = require("../utils/generateSlug");
const Subscription = require("../models/Subscription");
const {
    cookieNames,
    readCookie,
    revokeRefreshToken,
    createLoginSession
} = require("../services/authSessionService");
const {
    notifySuccessfulLogin
} = require("../services/loginNotificationService");

const DUPLICATE_THERAPIST_EMAIL_MESSAGE =
    "An account with this email is already registered. Please log in or use a different email.";

// REGISTER THERAPIST
const registerTherapist = async (req, res) => {
    try {
        const { name, email, password } = req.body;

        // Check required fields
        if (!name || !email || !password) {
            return res.status(400).json({
                message: "Name, email and password are required"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must contain at least 8 characters"
            });
        }

        // Check whether email already exists
        const existingTherapist = await Therapist.findOne({
            email: email.trim().toLowerCase()
        });

        if (existingTherapist) {
            return res.status(409).json({
                message: DUPLICATE_THERAPIST_EMAIL_MESSAGE
            });
        }

        // Hash password securely
        const passwordHash = await bcrypt.hash(password, 12);

        // Generate unique public profile slug
        const slug = await generateSlug(name);

        // Create therapist account
        const therapist = await Therapist.create({
            name,
            email: email.trim().toLowerCase(),
            passwordHash,
            slug
        });

        try {
            await Subscription.create({
                therapist: therapist._id,
                tier: "free",
                status: "active",
                billingCycle: "none",
                activeClientCount: 0
            });
        } catch (subscriptionError) {
            await Therapist.deleteOne({ _id: therapist._id });
            throw subscriptionError;
        }

        const previousRefresh = readCookie(
            req,
            cookieNames("therapist").refresh
        );
        if (previousRefresh) {
            await revokeRefreshToken("therapist", previousRefresh);
        }
        const access = await createLoginSession(res, {
            role: "therapist",
            accountId: therapist._id
        });

        return res.status(201).json({
            message: "Therapist registered successfully",
            token: access.token,
            expiresIn: access.expiresIn,
            therapist: {
                id: therapist._id,
                name: therapist.name,
                email: therapist.email,
                slug: therapist.slug
            }
        });

    } catch (error) {
        console.error("Registration Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        if (error.code === 11000 && error.keyPattern?.email === 1) {
            return res.status(409).json({
                message: DUPLICATE_THERAPIST_EMAIL_MESSAGE
            });
        }

        if (error.code === 11000) {
            return res.status(409).json({
                message: "Unable to register with the provided details"
            });
        }

        return res.status(500).json({
            message: "Registration failed"
        });
    }
};

// LOGIN THERAPIST
const loginTherapist = async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                message: "Email and password are required"
            });
        }

        // Find therapist and include password hash
        const therapist = await Therapist.findOne({
            email: email.trim().toLowerCase()
        }).select("+passwordHash");

        if (!therapist) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        // Compare entered password with stored hash
        const isPasswordCorrect = await bcrypt.compare(
            password,
            therapist.passwordHash
        );

        if (!isPasswordCorrect) {
            return res.status(401).json({
                message: "Invalid email or password"
            });
        }

        const previousRefresh = readCookie(
            req,
            cookieNames("therapist").refresh
        );
        if (previousRefresh) {
            await revokeRefreshToken("therapist", previousRefresh);
        }
        const access = await createLoginSession(res, {
            role: "therapist",
            accountId: therapist._id
        });
        void notifySuccessfulLogin({
            email: therapist.email,
            name: therapist.name,
            role: "therapist",
            loginAt: new Date(),
            userAgent: req.get?.("user-agent") ||
                req.headers?.["user-agent"]
        });

        return res.status(200).json({
            message: "Login successful",
            token: access.token,
            expiresIn: access.expiresIn,
            therapist: {
                id: therapist._id,
                name: therapist.name,
                email: therapist.email,
                slug: therapist.slug
            }
        });

    } catch (error) {
        console.error("Login Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        return res.status(500).json({
            message: "Login failed"
        });
    }
};

module.exports = {
    registerTherapist,
    loginTherapist
};
