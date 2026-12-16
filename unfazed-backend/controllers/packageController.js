
const Package = require("../models/Package");

// CREATE PACKAGE
const createPackage = async (req, res) => {
    try {
        const {
            name,
            description,
            price,
            sessions,
            validityDays
        } = req.body;

        if (
            !name?.trim() ||
            !description?.trim() ||
            price === undefined ||
            sessions === undefined ||
            validityDays === undefined
        ) {
            return res.status(400).json({
                message: "Please provide all package details"
            });
        }

        const parsedPrice = Number(price);
        const parsedSessions = Number(sessions);
        const parsedValidity = Number(validityDays);

        if (
            !Number.isFinite(parsedPrice) ||
            parsedPrice < 0 ||
            !Number.isInteger(parsedSessions) ||
            parsedSessions < 1 ||
            !Number.isInteger(parsedValidity) ||
            parsedValidity < 1
        ) {
            return res.status(400).json({
                message: "Please provide valid price, sessions and validity"
            });
        }

        const existingPackage = await Package.findOne({
            therapist: req.therapistId,
            name: name.trim()
        });

        if (existingPackage) {
            return res.status(409).json({
                message: "A package with this name already exists"
            });
        }

        const newPackage = await Package.create({
            therapist: req.therapistId,
            name: name.trim(),
            description: description.trim(),
            price: parsedPrice,
            sessions: parsedSessions,
            validityDays: parsedValidity
        });

        res.status(201).json({
            message: "Package created successfully",
            package: newPackage
        });

    } catch (error) {
        console.error("Create Package Error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                message: "A package with this name already exists"
            });
        }

        res.status(500).json({
            message: "Unable to create package"
        });
    }
};

// GET ALL PACKAGES FOR LOGGED-IN THERAPIST
const getMyPackages = async (req, res) => {
    try {
        const packages = await Package.find({
            therapist: req.therapistId
        }).sort({ createdAt: -1 });

        res.status(200).json({
            message: "Packages fetched successfully",
            packages
        });

    } catch (error) {
        console.error("Get Packages Error:", error);

        res.status(500).json({
            message: "Unable to fetch packages"
        });
    }
};

// UPDATE PACKAGE
const updatePackage = async (req, res) => {
    try {
        const { packageId } = req.params;

        if (!/^[0-9a-fA-F]{24}$/.test(packageId)) {
            return res.status(400).json({
                message: "Invalid package ID"
            });
        }

        const allowedFields = [
            "name",
            "description",
            "price",
            "sessions",
            "validityDays",
            "isActive"
        ];

        const updates = {};

        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        if (Object.keys(updates).length === 0) {
            return res.status(400).json({
                message: "No valid fields provided for update"
            });
        }

        if (updates.name !== undefined) {
            if (
                typeof updates.name !== "string" ||
                !updates.name.trim() ||
                updates.name.trim().length > 100
            ) {
                return res.status(400).json({
                    message: "Please provide a valid package name"
                });
            }

            updates.name = updates.name.trim();
        }

        if (updates.description !== undefined) {
            if (
                typeof updates.description !== "string" ||
                !updates.description.trim() ||
                updates.description.trim().length > 1000
            ) {
                return res.status(400).json({
                    message: "Please provide a valid description"
                });
            }

            updates.description = updates.description.trim();
        }

        if (updates.price !== undefined) {
            updates.price = Number(updates.price);

            if (
                !Number.isFinite(updates.price) ||
                updates.price < 0
            ) {
                return res.status(400).json({
                    message: "Please provide a valid price"
                });
            }
        }

        if (updates.sessions !== undefined) {
            updates.sessions = Number(updates.sessions);

            if (
                !Number.isInteger(updates.sessions) ||
                updates.sessions < 1
            ) {
                return res.status(400).json({
                    message: "Sessions must be a positive whole number"
                });
            }
        }

        if (updates.validityDays !== undefined) {
            updates.validityDays = Number(updates.validityDays);

            if (
                !Number.isInteger(updates.validityDays) ||
                updates.validityDays < 1
            ) {
                return res.status(400).json({
                    message: "Validity must be a positive whole number"
                });
            }
        }

        if (
            updates.isActive !== undefined &&
            typeof updates.isActive !== "boolean"
        ) {
            return res.status(400).json({
                message: "Invalid package status"
            });
        }

        const updatedPackage = await Package.findOneAndUpdate(
            {
                _id: packageId,
                therapist: req.therapistId
            },
            {
                $set: updates
            },
            {
                returnDocument: "after",
                runValidators: true
            }
        );

        if (!updatedPackage) {
            return res.status(404).json({
                message: "Package not found"
            });
        }

        res.status(200).json({
            message: "Package updated successfully",
            package: updatedPackage
        });

    } catch (error) {
        console.error("Update Package Error:", error);

        if (error.code === 11000) {
            return res.status(409).json({
                message: "A package with this name already exists"
            });
        }

        res.status(500).json({
            message: "Unable to update package"
        });
    }
};

// DELETE PACKAGE
const deletePackage = async (req, res) => {
    try {
        const { packageId } = req.params;

        if (!/^[0-9a-fA-F]{24}$/.test(packageId)) {
            return res.status(400).json({
                message: "Invalid package ID"
            });
        }

        const deletedPackage = await Package.findOneAndDelete({
            _id: packageId,
            therapist: req.therapistId
        });

        if (!deletedPackage) {
            return res.status(404).json({
                message: "Package not found"
            });
        }

        res.status(200).json({
            message: "Package deleted successfully"
        });

    } catch (error) {
        console.error("Delete Package Error:", error);

        res.status(500).json({
            message: "Unable to delete package"
        });
    }
};

module.exports = {
    createPackage,
    getMyPackages,
    updatePackage,
    deletePackage
};
