
const Therapist = require("../models/Therapist");

// ======================================
// 1. GET LOGGED-IN THERAPIST PROFILE
// ======================================

const getMyProfile = async (req, res) => {
    try {
        const therapist = await Therapist.findById(req.therapistId);

        if (!therapist) {
            return res.status(404).json({
                message: "Therapist not found"
            });
        }

        res.status(200).json({
            message: "Profile fetched successfully",
            therapist
        });

    } catch (error) {
        console.error("Get Profile Error:", error);

        res.status(500).json({
            message: "Unable to fetch profile"
        });
    }
};


// ======================================
// 2. UPDATE THERAPIST PROFILE
// ======================================

const updateMyProfile = async (req, res) => {
    try {
        const {
            name,
            bio,
            specializations,
            languages
        } = req.body;

        const updates = {};

        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim()) {
                return res.status(400).json({
                    message: "Name cannot be empty"
                });
            }

            updates.name = name.trim();
        }

        if (bio !== undefined) {
            if (typeof bio !== "string") {
                return res.status(400).json({
                    message: "Bio must be a string"
                });
            }

            updates.bio = bio;
        }

        if (specializations !== undefined) {
            if (!Array.isArray(specializations)) {
                return res.status(400).json({
                    message: "Specializations must be an array"
                });
            }

            updates.specializations = specializations;
        }

        if (languages !== undefined) {
            if (!Array.isArray(languages)) {
                return res.status(400).json({
                    message: "Languages must be an array"
                });
            }

            updates.languages = languages;
        }

        const therapist = await Therapist.findByIdAndUpdate(
            req.therapistId,
            { $set: updates },
            {
                new: true,
                runValidators: true
            }
        );

        if (!therapist) {
            return res.status(404).json({
                message: "Therapist not found"
            });
        }

        res.status(200).json({
            message: "Profile updated successfully",
            therapist
        });

    } catch (error) {
        console.error("Update Profile Error:", error);

        res.status(500).json({
            message: "Unable to update profile"
        });
    }
};


// ======================================
// 3. GET PUBLIC THERAPIST PROFILE
// ======================================

const getPublicProfile = async (req, res) => {
    try {
        const therapist = await Therapist.findOne({
            slug: req.params.slug
        }).select("name slug bio specializations languages");

        if (!therapist) {
            return res.status(404).json({
                message: "Therapist profile not found"
            });
        }

        res.status(200).json({
            message: "Public profile fetched successfully",
            therapist
        });

    } catch (error) {
        console.error("Public Profile Error:", error);

        res.status(500).json({
            message: "Unable to fetch public profile"
        });
    }
};


// ======================================
// EXPORT ALL FUNCTIONS
// ======================================

module.exports = {
    getMyProfile,
    updateMyProfile,
    getPublicProfile
};
