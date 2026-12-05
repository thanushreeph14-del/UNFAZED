
const Package = require("../models/Package");
const ClientAccount = require("../models/ClientAccount");

// GET ACTIVE PACKAGES FOR THE LOGGED-IN CLIENT
const getAvailableClientPackages = async (req, res) => {
    try {
        // Find the authenticated client's account
        const clientAccount = await ClientAccount.findOne({
            _id: req.clientAccountId,
            client: req.clientId,
            therapist: req.therapistId,
            isActive: true
        });

        if (!clientAccount) {
            return res.status(404).json({
                message: "Client account not found"
            });
        }

        // Fetch active packages belonging to this client's therapist
        const packages = await Package.find({
            therapist: clientAccount.therapist,
            isActive: true
        })
            .select("name description price sessions validityDays")
            .sort({ createdAt: -1 });

        return res.status(200).json({
            message: "Available packages fetched successfully",
            packages
        });

    } catch (error) {
        console.error("Get Client Packages Error:", error);

        return res.status(500).json({
            message: "Unable to fetch available packages"
        });
    }
};

module.exports = {
    getAvailableClientPackages
};
