
const Enquiry = require("../models/Enquiry");
const Therapist = require("../models/Therapist");

// Create a new client enquiry
const createEnquiry = async (req, res) => {
    try {
        const { slug } = req.params;
        const { clientName, clientEmail, message } = req.body;

        if (!clientName || !clientEmail || !message) {
            return res.status(400).json({
                message: "Please fill in all required fields."
            });
        }

        if (
            typeof clientName !== "string" ||
            typeof clientEmail !== "string" ||
            typeof message !== "string"
        ) {
            return res.status(400).json({
                message: "Invalid enquiry details."
            });
        }

        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clientEmail.trim())) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        if (
            clientName.trim().length > 100 ||
            clientEmail.trim().length > 254 ||
            message.trim().length > 2000
        ) {
            return res.status(400).json({
                message: "One or more fields exceed the allowed length."
            });
        }

        const therapist = await Therapist.findOne({ slug });

        if (!therapist) {
            return res.status(404).json({
                message: "Therapist profile not found."
            });
        }

        const enquiry = await Enquiry.create({
            therapist: therapist._id,
            clientName: clientName.trim(),
            clientEmail: clientEmail.trim().toLowerCase(),
            message: message.trim()
        });

        res.status(201).json({
            message: "Your enquiry has been submitted successfully!",
            enquiryId: enquiry._id
        });

    } catch (error) {
        console.error("Create Enquiry Error:", error);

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
        console.error("Get Enquiries Error:", error);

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
                new: true,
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
        console.error("Update Enquiry Status Error:", error);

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
