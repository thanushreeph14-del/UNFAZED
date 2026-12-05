
const Client = require("../models/Client");

// Get all clients belonging to the logged-in therapist
const getMyClients = async (req, res) => {
    try {
        const clients = await Client.find({
            therapist: req.therapistId
        }).sort({ createdAt: -1 });

        res.status(200).json({
            message: "Clients fetched successfully",
            clients
        });

    } catch (error) {
        console.error("Get Clients Error:", error);

        res.status(500).json({
            message: "Unable to fetch clients"
        });
    }
};


// Add a new client
const createClient = async (req, res) => {
    try {
        const { name, email, phone } = req.body;

        if (!name || !email) {
            return res.status(400).json({
                message: "Client name and email are required."
            });
        }

        if (
            typeof name !== "string" ||
            typeof email !== "string" ||
            (phone !== undefined && typeof phone !== "string")
        ) {
            return res.status(400).json({
                message: "Invalid client details."
            });
        }

        const cleanName = name.trim();
        const cleanEmail = email.trim().toLowerCase();
        const cleanPhone = (phone || "").trim();

        if (!cleanName || cleanName.length > 100) {
            return res.status(400).json({
                message: "Please enter a valid client name."
            });
        }

        if (
            cleanEmail.length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
        ) {
            return res.status(400).json({
                message: "Please enter a valid email address."
            });
        }

        if (cleanPhone.length > 30) {
            return res.status(400).json({
                message: "Phone number is too long."
            });
        }

        const client = await Client.create({
            therapist: req.therapistId,
            name: cleanName,
            email: cleanEmail,
            phone: cleanPhone
        });

        res.status(201).json({
            message: "Client added successfully!",
            client
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "A client with this email already exists."
            });
        }

        console.error("Create Client Error:", error);

        res.status(500).json({
            message: "Unable to add client."
        });
    }
};


// Update an existing client
const updateClient = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, phone, status } = req.body;

        if (!Client.base.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid client ID."
            });
        }

        const updates = {};

        if (name !== undefined) {
            if (
                typeof name !== "string" ||
                !name.trim() ||
                name.trim().length > 100
            ) {
                return res.status(400).json({
                    message: "Invalid client name."
                });
            }

            updates.name = name.trim();
        }

        if (email !== undefined) {
            if (typeof email !== "string") {
                return res.status(400).json({
                    message: "Invalid email address."
                });
            }

            const cleanEmail = email.trim().toLowerCase();

            if (
                cleanEmail.length > 254 ||
                !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)
            ) {
                return res.status(400).json({
                    message: "Please enter a valid email address."
                });
            }

            updates.email = cleanEmail;
        }

        if (phone !== undefined) {
            if (
                typeof phone !== "string" ||
                phone.trim().length > 30
            ) {
                return res.status(400).json({
                    message: "Invalid phone number."
                });
            }

            updates.phone = phone.trim();
        }

        if (status !== undefined) {
            if (!["active", "inactive"].includes(status)) {
                return res.status(400).json({
                    message: "Invalid client status."
                });
            }

            updates.status = status;
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                message: "Please provide details to update."
            });
        }

        const client = await Client.findOneAndUpdate(
            {
                _id: id,
                therapist: req.therapistId
            },
            updates,
            {
                new: true,
                runValidators: true
            }
        );

        if (!client) {
            return res.status(404).json({
                message: "Client not found."
            });
        }

        res.status(200).json({
            message: "Client updated successfully!",
            client
        });

    } catch (error) {
        if (error.code === 11000) {
            return res.status(409).json({
                message: "A client with this email already exists."
            });
        }

        console.error("Update Client Error:", error);

        res.status(500).json({
            message: "Unable to update client."
        });
    }
};


// Delete a client
const deleteClient = async (req, res) => {
    try {
        const { id } = req.params;

        if (!Client.base.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                message: "Invalid client ID."
            });
        }

        const client = await Client.findOneAndDelete({
            _id: id,
            therapist: req.therapistId
        });

        if (!client) {
            return res.status(404).json({
                message: "Client not found."
            });
        }

        res.status(200).json({
            message: "Client deleted successfully!"
        });

    } catch (error) {
        console.error("Delete Client Error:", error);

        res.status(500).json({
            message: "Unable to delete client."
        });
    }
};


module.exports = {
    getMyClients,
    createClient,
    updateClient,
    deleteClient
};
