
const ClientAccount = require("../models/ClientAccount");

// Current consent document version
const CONSENT_VERSION = "1.0";

// Get consent information
const getConsentInformation = async (req, res) => {
    try {
        const account = await ClientAccount.findOne({
            _id: req.clientAccountId,
            client: req.clientId,
            therapist: req.therapistId,
            isActive: true
        });

        if (!account) {
            return res.status(404).json({
                message: "Client account not found"
            });
        }

        res.status(200).json({
            message: "Consent information fetched successfully",

            consentDocument: {
                version: CONSENT_VERSION,
                title: "UNFAZED Client Consent & Privacy",

                sections: [
                    {
                        heading: "Purpose of Information Collection",
                        content:
                            "UNFAZED collects personal information shared by you to support therapy coordination and communication with your therapist."
                    },
                    {
                        heading: "Use of Personal Information",
                        content:
                            "Your information may be used for appointment management, maintaining your client profile, and supporting your therapy journey."
                    },
                    {
                        heading: "Confidentiality",
                        content:
                            "Your information is intended to remain confidential. Access may be necessary for authorized service providers or where disclosure is required by applicable law."
                    },
                    {
                        heading: "Data Storage",
                        content:
                            "Your information is stored electronically and access is restricted through account authentication and appropriate security controls."
                    },
                    {
                        heading: "Your Choice",
                        content:
                            "You may contact your therapist to ask questions or request withdrawal of consent. Withdrawal may affect services that depend on the relevant information."
                    }
                ]
            },

            consentStatus: {
                agreed: account.consent?.agreed || false,
                version: account.consent?.consentTextVersion || "",
                consentDate: account.consent?.consentDate || null,
                withdrawn: account.consent?.withdrawn || false,
                withdrawalDate: account.consent?.withdrawalDate || null,

                history: account.consent?.history || []
            }
        });

    } catch (error) {
        console.error("Get Consent Information Error:", error);

        res.status(500).json({
            message: "Unable to fetch consent information"
        });
    }
};

// Accept consent
const acceptConsent = async (req, res) => {
    try {
        const { agreed, consentTextVersion } = req.body;

        if (agreed !== true) {
            return res.status(400).json({
                message: "You must agree before submitting consent"
            });
        }

        if (consentTextVersion !== CONSENT_VERSION) {
            return res.status(400).json({
                message: "Consent document has changed. Please review the latest version."
            });
        }

        const account = await ClientAccount.findOne({
            _id: req.clientAccountId,
            client: req.clientId,
            therapist: req.therapistId,
            isActive: true
        });

        if (!account) {
            return res.status(404).json({
                message: "Client account not found"
            });
        }

        const consentDate = new Date();

        account.consent.agreed = true;
        account.consent.consentTextVersion = CONSENT_VERSION;
        account.consent.consentDate = consentDate;
        account.consent.withdrawn = false;
        account.consent.withdrawalDate = null;

        // Record acceptance in history
        account.consent.history.push({
            action: "accepted",
            version: CONSENT_VERSION,
            date: consentDate
        });

        await account.save();

        res.status(200).json({
            message: "Your consent has been recorded successfully",

            consentStatus: {
                agreed: account.consent.agreed,
                version: account.consent.consentTextVersion,
                consentDate: account.consent.consentDate,
                withdrawn: account.consent.withdrawn,
                history: account.consent.history
            }
        });

    } catch (error) {
        console.error("Accept Consent Error:", error);

        res.status(500).json({
            message: "Unable to record your consent"
        });
    }
};

// Withdraw consent
const withdrawConsent = async (req, res) => {
    try {
        const account = await ClientAccount.findOne({
            _id: req.clientAccountId,
            client: req.clientId,
            therapist: req.therapistId,
            isActive: true
        });

        if (!account) {
            return res.status(404).json({
                message: "Client account not found"
            });
        }

        if (!account.consent?.agreed || account.consent?.withdrawn) {
            return res.status(400).json({
                message: "There is no active consent to withdraw"
            });
        }

        const withdrawalDate = new Date();

        account.consent.withdrawn = true;
        account.consent.withdrawalDate = withdrawalDate;

        // Record withdrawal in history
        account.consent.history.push({
            action: "withdrawn",
            version: account.consent.consentTextVersion,
            date: withdrawalDate
        });

        await account.save();

        res.status(200).json({
            message: "Your consent withdrawal has been recorded",

            consentStatus: {
                agreed: account.consent.agreed,
                withdrawn: account.consent.withdrawn,
                consentDate: account.consent.consentDate,
                withdrawalDate: account.consent.withdrawalDate,
                history: account.consent.history
            }
        });

    } catch (error) {
        console.error("Withdraw Consent Error:", error);

        res.status(500).json({
            message: "Unable to withdraw consent"
        });
    }
};

module.exports = {
    getConsentInformation,
    acceptConsent,
    withdrawConsent
};
