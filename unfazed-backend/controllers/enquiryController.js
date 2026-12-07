
const crypto = require("node:crypto");
const Enquiry = require("../models/Enquiry");
const Therapist = require("../models/Therapist");

const normalizeText = (value, allowNewlines = false) => {
    const normalized = value.normalize("NFKC");
    return allowNewlines
        ? normalized
            .replace(/\r\n?/g, "\n")
            .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
            .trim()
        : normalized
            .replace(/[\u0000-\u001f\u007f]/g, " ")
            .trim();
};

// Create a new client enquiry
const createEnquiry = async (req, res) => {
    try {
        const { slug } = req.params;
        const body = req.body && typeof req.body === "object" &&
            !Array.isArray(req.body)
            ? req.body
            : {};
        const { clientName, clientEmail, clientPhone, subject, message } = body;

        if (
            typeof clientName !== "string" ||
            typeof clientEmail !== "string" ||
            typeof subject !== "string" ||
            typeof message !== "string" ||
            !clientName.trim() ||
            !clientEmail.trim() ||
            !subject.trim() ||
            !message.trim()
        ) {
            return res.status(400).json({
                message: "Please fill in all required fields."
            });
        }

        const cleanName = normalizeText(clientName);
        const cleanEmail = normalizeText(clientEmail).toLowerCase();
        const cleanSubject = normalizeText(subject);
        const cleanMessage = normalizeText(message, true);
        const cleanPhone = clientPhone === undefined
            ? ""
            : typeof clientPhone === "string"
                ? normalizeText(clientPhone)
                : null;

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        if (
            !cleanName ||
            !cleanSubject ||
            !cleanMessage ||
            cleanName.length > 100 ||
            cleanEmail.length > 254 ||
            cleanSubject.length > 150 ||
            cleanMessage.length > 2000 ||
            cleanPhone === null ||
            cleanPhone.length > 32 ||
            (cleanPhone && !/^[+0-9().\-\s]{6,32}$/.test(cleanPhone))
        ) {
            return res.status(400).json({
                message: "Please review the enquiry details and try again."
            });
        }

        const therapist = await Therapist.findOne({
            slug,
            isPublished: true,
            $or: [
                { isActive: true },
                { isActive: { $exists: false } }
            ]
        }).select("_id");

        if (!therapist) {
            return res.status(404).json({
                message: "Therapist profile not found."
            });
        }

        const now = new Date();
        const windowMs = 10 * 60 * 1000;
        const duplicateWindow = new Date(
            Math.floor(now.getTime() / windowMs) * windowMs
        );
        const duplicateKey = crypto.createHash("sha256")
            .update(`${cleanEmail}\0${cleanSubject.toLowerCase()}\0${cleanMessage.toLowerCase()}`)
            .digest("hex");

        await Enquiry.create({
            therapist: therapist._id,
            clientName: cleanName,
            clientEmail: cleanEmail,
            clientPhone: cleanPhone,
            subject: cleanSubject,
            message: cleanMessage,
            duplicateKey,
            duplicateWindow
        });

        res.status(201).json({
            message: "Your enquiry has been submitted successfully."
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "A similar enquiry was received recently. Please wait before submitting it again."
            });
        }

        console.error("Create Enquiry Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to submit your enquiry."
        });
    }
};


// Get enquiries belonging to the logged-in therapist
const getMyEnquiries = async (req, res) => {
    try {
        const enquiries = await Enquiry.find({
            therapist: req.therapistId
        }).sort({ createdAt: -1 });

        res.status(200).json({
            message: "Enquiries fetched successfully",
            enquiries
        });

    } catch (error) {
        console.error("Get Enquiries Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to fetch enquiries"
        });
    }
};


// Update enquiry status
const updateEnquiryStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body;

        // Validate enquiry ID
        if (!Enquiry.base.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid enquiry ID."
            });
        }

        // Validate status
        const allowedStatuses = ["new", "contacted", "closed"];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                message: "Invalid status. Use new, contacted, or closed."
            });
        }

        // Update only an enquiry belonging to this therapist
        const enquiry = await Enquiry.findOneAndUpdate(
            {
                _id: id,
                therapist: req.therapistId
            },
            {
                status: status
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!enquiry) {
            return res.status(404).json({
                message: "Enquiry not found."
            });
        }

        res.status(200).json({
            message: "Enquiry status updated successfully!",
            enquiry
        });

    } catch (error) {
        console.error("Update Enquiry Status Error:", {
            name: error.name,
            code: error.code || "UNKNOWN"
        });

        res.status(500).json({
            message: "Unable to update enquiry status."
        });
    }
};


module.exports = {
    createEnquiry,
    getMyEnquiries,
    updateEnquiryStatus
};
