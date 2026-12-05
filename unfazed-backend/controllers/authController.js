
const Therapist = require("../models/Therapist");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const generateSlug = require("../utils/generateSlug");

// Generate JWT token
const generateToken = (therapistId) => {
    if (!process.env.JWT_SECRET) {
        throw new Error("JWT_SECRET is missing in .env file");
    }

    return jwt.sign(
        { id: therapistId },
        process.env.JWT_SECRET,
        { expiresIn: "7d" }
    );
};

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
                message: "Email is already registered"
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

        // Generate login token
        const token = generateToken(therapist._id);

        return res.status(201).json({
            message: "Therapist registered successfully",
            token,
            therapist: {
                id: therapist._id,
                name: therapist.name,
                email: therapist.email,
                slug: therapist.slug
            }
        });

    } catch (error) {
        console.error("Registration Error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                message: "Email or profile URL already exists"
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

        // Generate login token
        const token = generateToken(therapist._id);

        return res.status(200).json({
            message: "Login successful",
            token,
            therapist: {
                id: therapist._id,
                name: therapist.name,
                email: therapist.email,
                slug: therapist.slug
            }
        });

    } catch (error) {
        console.error("Login Error:", error);

        return res.status(500).json({
            message: "Login failed"
        });
    }
};

module.exports = {
    registerTherapist,
    loginTherapist
};
