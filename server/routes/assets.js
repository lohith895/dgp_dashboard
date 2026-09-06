const express = require("express");
const AssetMaster = require("../models/AssetMaster");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

/**
 * GET /api/assets
 * Retrieve asset level master records.
 * Admins get all units; Unit users get their assigned unit data.
 */
router.get("/", authenticate, async (req, res) => {
    try {
        let filter = {};

        if (req.user.accountType !== "admin") {
            const unitName = req.user.unitName;
            if (unitName) {
                filter.unitName = unitName;
            }
        }

        const assets = await AssetMaster.find(filter).sort({ unitName: 1 });
        return res.json({
            success: true,
            assets
        });
    } catch (err) {
        console.error("Fetch asset masters error:", err);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve asset master information."
        });
    }
});

/**
 * GET /api/assets/unit/:unitName
 * Retrieve asset master record for a specific unit
 */
router.get("/unit/:unitName", authenticate, async (req, res) => {
    try {
        const { unitName } = req.params;

        // If unit user, enforce unit matching
        if (req.user.accountType !== "admin" && req.user.unitName && req.user.unitName !== unitName) {
            return res.status(403).json({
                success: false,
                message: "Access denied to asset master for this unit."
            });
        }

        const asset = await AssetMaster.findOne({ unitName: unitName.trim() });
        return res.json({
            success: true,
            asset: asset || null
        });
    } catch (err) {
        console.error("Fetch single asset master error:", err);
        return res.status(500).json({
            success: false,
            message: "Error retrieving asset master details."
        });
    }
});

/**
 * POST /api/assets
 * Upsert (Create or Update) Asset Level Master Details
 */
router.post("/", authenticate, async (req, res) => {
    try {
        const {
            unitName,
            assetLocation,
            pan,
            gstin,
            tan,
            regNo,
            regCertificate,
            moa,
            aoa,
            bylaws,
            contractAgreements,
            landDocuments,
            leaseAgreement,
            landDetails,
            attachedDocument,
            attachments
        } = req.body;

        if (!unitName || !unitName.trim()) {
            return res.status(400).json({
                success: false,
                message: "Unit name is required for asset master."
            });
        }

        const targetUnitName = unitName.trim();

        // Enforce permission if unit user
        if (req.user.accountType !== "admin" && req.user.unitName && req.user.unitName !== targetUnitName) {
            return res.status(403).json({
                success: false,
                message: "You can only edit master details for your assigned unit."
            });
        }

        const locationKey = (assetLocation || "").trim();

        const updateData = {
            unitName: targetUnitName,
            assetLocation: locationKey,
            pan: (pan || "").trim(),
            gstin: (gstin || "").trim(),
            tan: (tan || "").trim(),
            regNo: (regNo || "").trim(),
            regCertificate: (regCertificate || "").trim(),
            moa: (moa || "").trim(),
            aoa: (aoa || "").trim(),
            bylaws: (bylaws || "").trim(),
            contractAgreements: (contractAgreements || "").trim(),
            landDocuments: (landDocuments || "").trim(),
            leaseAgreement: (leaseAgreement || "").trim(),
            landDetails: {
                surveyNo: (landDetails?.surveyNo || "").trim(),
                measure: (landDetails?.measure || "").trim(),
                heldBy: (landDetails?.heldBy || "").trim(),
                latitude: (landDetails?.latitude || "").trim(),
                longitude: (landDetails?.longitude || "").trim(),
                geoAddress: (landDetails?.geoAddress || "").trim(),
                geoLink: (landDetails?.geoLink || "").trim(),
                borders: {
                    north: (landDetails?.borders?.north || "").trim(),
                    south: (landDetails?.borders?.south || "").trim(),
                    east: (landDetails?.borders?.east || "").trim(),
                    west: (landDetails?.borders?.west || "").trim()
                }
            },
            attachedDocument: {
                fileName: (attachedDocument?.fileName || "").trim(),
                fileData: attachedDocument?.fileData || "",
                fileSize: Number(attachedDocument?.fileSize) || 0,
                mimeType: (attachedDocument?.mimeType || "").trim()
            },
            attachments: attachments || {},
            updatedBy: req.user.id
        };

        const asset = await AssetMaster.findOneAndUpdate(
            { unitName: targetUnitName, assetLocation: locationKey },
            { $set: updateData },
            { new: true, upsert: true, runValidators: true }
        );

        return res.json({
            success: true,
            message: "Asset Level Master Information saved successfully",
            asset
        });
    } catch (err) {
        console.error("Save asset master error:", err);
        return res.status(500).json({
            success: false,
            message: err.message || "Failed to save asset master information."
        });
    }
});

/**
 * DELETE /api/assets/:id
 * Delete asset master record (Admin or assigned Unit user)
 */
router.delete("/:id", authenticate, async (req, res) => {
    try {
        const asset = await AssetMaster.findById(req.params.id);
        if (!asset) {
            return res.status(404).json({
                success: false,
                message: "Asset master record not found."
            });
        }

        // Allow Admin or Unit user deleting their own assigned unit's record
        if (req.user.accountType !== "admin" && req.user.unitName && req.user.unitName !== asset.unitName) {
            return res.status(403).json({
                success: false,
                message: "You can only delete master details for your assigned unit."
            });
        }

        await AssetMaster.findByIdAndDelete(req.params.id);
        return res.json({
            success: true,
            message: "Asset master record deleted successfully."
        });
    } catch (err) {
        console.error("Delete asset master error:", err);
        return res.status(500).json({
            success: false,
            message: "Failed to delete asset master record."
        });
    }
});

module.exports = router;
