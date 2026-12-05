
const Client = require("../models/Client");
const ClientAccount = require("../models/ClientAccount");

// Get consent details for one therapist-owned client
const getClientConsent = async (req, res) => {
    try {
        const { clientId } = req.params;

        if (!clientId || !/^[0-9a-fA-F]{24}$/.test(clientId)) {
            return res.status(400).json({
                message: "Please provide a valid client ID"
            });
        }

        // Ensure this client belongs to the logged-in therapist
        const client = await Client.findOne({
            _id: clientId,
            therapist: req.therapistId
        }).select("name email");

        if (!client) {
            return res.status(404).json({
                message: "Client not found"
            });
        }

        // Find the client's account under this therapist
        const account = await ClientAccount.findOne({
            client: client._id,
            therapist: req.therapistId
        }).select("consent email");

        if (!account) {
            return res.status(200).json({
                message: "This client has not created a portal account yet",

                client: {
                    id: client._id,
                    name: client.name,
                    email: client.email
                },

                consentStatus: null
            });
        }

        const consent = account.consent || {};

        res.status(200).json({
            message: "Client consent details fetched successfully",

            client: {
                id: client._id,
                name: client.name,
                email: client.email
            },

            consentStatus: {
                agreed: consent.agreed || false,

                version: consent.consentTextVersion || "",

                consentDate: consent.consentDate || null,

                withdrawn: consent.withdrawn || false,

                withdrawalDate: consent.withdrawalDate || null,

                history: consent.history || []
            }
        });

    } catch (error) {
        console.error("Get Client Consent Error:", error);

        res.status(500).json({
            message: "Unable to fetch client consent details"
        });
    }
};

module.exports = {
    getClientConsent
};
