
const Therapist = require("../models/Therapist");

const PUBLIC_PROFILE_FIELDS =
    "-_id name slug bio specializations languages profileImage publicEmail publicPhone";

const isValidEmail = (value) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const isValidPublicImageUrl = (value) => {
    if (!value) return true;

    try {
        const parsed = new URL(value);
        const allowedProtocol = process.env.NODE_ENV === "test"
            ? ["http:", "https:"]
            : ["https:"];

        return allowedProtocol.includes(parsed.protocol) &&
            !parsed.username &&
            !parsed.password;
    } catch {
        return false;
    }
};

const normalizeProfileList = (value, label) => {
    if (!Array.isArray(value) || value.length > 20) {
        throw new Error(`${label} must be an array of up to 20 items`);
    }

    const items = value.map((item) => {
        if (typeof item !== "string" || item.trim().length > 80) {
            throw new Error(`${label} items must be strings of 80 characters or fewer`);
        }
        return item.normalize("NFKC").trim();
    });

    return [...new Set(items.filter(Boolean))];
};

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
        console.error("Get Profile Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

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
        const body = req.body && typeof req.body === "object" &&
            !Array.isArray(req.body)
            ? req.body
            : {};
        const {
            name,
            bio,
            specializations,
            languages,
            profileImage,
            publicEmail,
            publicPhone,
            isPublished
        } = body;

        const updates = {};

        if (name !== undefined) {
            if (typeof name !== "string" || !name.trim()) {
                return res.status(400).json({
                    message: "Name cannot be empty"
                });
            }

            if (name.trim().length > 100) {
                return res.status(400).json({
                    message: "Name must be 100 characters or fewer"
                });
            }

            updates.name = name.normalize("NFKC").trim();
        }

        if (bio !== undefined) {
            if (typeof bio !== "string") {
                return res.status(400).json({
                    message: "Bio must be a string"
                });
            }

            if (bio.length > 2000) {
                return res.status(400).json({
                    message: "Bio must be 2000 characters or fewer"
                });
            }

            updates.bio = bio.normalize("NFKC").trim();
        }

        if (specializations !== undefined) {
            if (!Array.isArray(specializations)) {
                return res.status(400).json({
                    message: "Specializations must be an array"
                });
            }

            try {
                updates.specializations = normalizeProfileList(
                    specializations,
                    "Specializations"
                );
            } catch (error) {
                return res.status(400).json({ message: error.message });
            }
        }

        if (languages !== undefined) {
            if (!Array.isArray(languages)) {
                return res.status(400).json({
                    message: "Languages must be an array"
                });
            }

            try {
                updates.languages = normalizeProfileList(languages, "Languages");
            } catch (error) {
                return res.status(400).json({ message: error.message });
            }
        }

        if (profileImage !== undefined) {
            if (
                typeof profileImage !== "string" ||
                profileImage.trim().length > 2048 ||
                !isValidPublicImageUrl(profileImage.trim())
            ) {
                return res.status(400).json({
                    message: "Profile image must be a valid HTTPS URL"
                });
            }
            updates.profileImage = profileImage.trim();
        }

        if (publicEmail !== undefined) {
            if (
                typeof publicEmail !== "string" ||
                publicEmail.trim().length > 254 ||
                (publicEmail.trim() && !isValidEmail(publicEmail.trim()))
            ) {
                return res.status(400).json({
                    message: "Please provide a valid public email address"
                });
            }
            updates.publicEmail = publicEmail.trim().toLowerCase();
        }

        if (publicPhone !== undefined) {
            if (
                typeof publicPhone !== "string" ||
                publicPhone.trim().length > 32 ||
                (publicPhone.trim() &&
                    !/^[+0-9().\-\s]{6,32}$/.test(publicPhone.trim()))
            ) {
                return res.status(400).json({
                    message: "Please provide a valid public phone number"
                });
            }
            updates.publicPhone = publicPhone.trim();
        }

        if (isPublished !== undefined) {
            if (typeof isPublished !== "boolean") {
                return res.status(400).json({
                    message: "Publication status must be true or false"
                });
            }
            updates.isPublished = isPublished;
        }

        const therapist = await Therapist.findByIdAndUpdate(
            req.therapistId,
            { $set: updates },
            {
                returnDocument: "after",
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
        console.error("Update Profile Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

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
            slug: req.params.slug,
            isPublished: true,
            $or: [
                { isActive: true },
                { isActive: { $exists: false } }
            ]
        }).select(PUBLIC_PROFILE_FIELDS).lean();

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
        console.error("Public Profile Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to fetch public profile"
        });
    }
};

const getPublicTherapists = async (req, res) => {
    try {
        const therapists = await Therapist.find({
            $and: [
                { isPublished: true },
                {
                    $or: [
                        { isActive: true },
                        { isActive: { $exists: false } }
                    ]
                }
            ]
        })
            .select(PUBLIC_PROFILE_FIELDS)
            .sort({ name: 1 })
            .lean();

        res.status(200).json({
            message: "Public therapist directory fetched successfully",
            therapists
        });
    } catch (error) {
        console.error("Public Therapist Directory Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });
        res.status(500).json({
            message: "Unable to fetch the therapist directory"
        });
    }
};


// ======================================
// EXPORT ALL FUNCTIONS
// ======================================

module.exports = {
    getMyProfile,
    updateMyProfile,
    getPublicProfile,
    getPublicTherapists
};
