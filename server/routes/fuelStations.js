const express = require("express");
const FuelStation = require("../models/FuelStation");
const { authenticate } = require("../middleware/auth");

const router = express.Router();

/**
 * GET /api/fuel-stations
 * Retrieve all fuel stations, filtered by unit permissions if applicable.
 */
router.get("/", authenticate, async (req, res) => {
    try {
        let filter = {};

        if (req.user && req.user.accountType !== "admin" && req.user.role !== "admin") {
            const unitName = req.user.unitName;
            if (unitName) {
                filter.unitName = unitName;
            }
        }

        const stations = await FuelStation.find(filter).sort({ unitName: 1, assetName: 1, stationName: 1 });
        return res.json({
            success: true,
            stations
        });
    } catch (err) {
        console.error("Fetch fuel stations error:", err);
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve fuel stations."
        });
    }
});

/**
 * GET /api/fuel-stations/unit/:unitName
 */
router.get("/unit/:unitName", authenticate, async (req, res) => {
    try {
        const { unitName } = req.params;
        const stations = await FuelStation.find({ unitName: unitName.trim() }).sort({ assetName: 1, stationName: 1 });
        return res.json({
            success: true,
            stations
        });
    } catch (err) {
        console.error("Fetch fuel stations by unit error:", err);
        return res.status(500).json({
            success: false,
            message: "Error retrieving unit fuel stations."
        });
    }
});

/**
 * POST /api/fuel-stations
 * Create or update a fuel station record
 */
router.post("/", authenticate, async (req, res) => {
    try {
        const {
            id,
            unitName,
            brandName,
            assetName,
            stationName,
            stationCode,
            stationType,
            fuelTypes,
            nozzlesCount,
            capacityLiters,
            dealerName,
            licenseNumber,
            status,
            latitude,
            longitude,
            address,
            notes
        } = req.body;

        if (!unitName || !unitName.trim()) {
            return res.status(400).json({ success: false, message: "Unit name is required." });
        }
        if (!assetName || !assetName.trim()) {
            return res.status(400).json({ success: false, message: "Asset name is required." });
        }
        if (!stationName || !stationName.trim()) {
            return res.status(400).json({ success: false, message: "Station name is required." });
        }

        const stationData = {
            unitName: unitName.trim(),
            brandName: (brandName || "HPCL").trim(),
            assetName: assetName.trim(),
            assetName: assetName.trim(),
            stationName: stationName.trim(),
            stationCode: (stationCode || "").trim(),
            stationType: stationType || "Retail Outlet (RO)",
            fuelTypes: Array.isArray(fuelTypes) ? fuelTypes : [],
            nozzlesCount: Number(nozzlesCount) || 4,
            capacityLiters: Number(capacityLiters) || 20000,
            dealerName: (dealerName || "").trim(),
            licenseNumber: (licenseNumber || "").trim(),
            status: status || "Active",
            latitude: (latitude || "").trim(),
            longitude: (longitude || "").trim(),
            address: (address || "").trim(),
            notes: (notes || "").trim(),
            updatedBy: req.user ? req.user.id : null
        };

        let station;
        if (id) {
            station = await FuelStation.findByIdAndUpdate(id, { $set: stationData }, { new: true, runValidators: true });
        } else {
            station = new FuelStation(stationData);
            await station.save();
        }

        return res.json({
            success: true,
            message: "Fuel station saved successfully.",
            station
        });
    } catch (err) {
        console.error("Save fuel station error:", err);
        return res.status(500).json({
            success: false,
            message: err.message || "Failed to save fuel station."
        });
    }
});

/**
 * DELETE /api/fuel-stations/:id
 */
router.delete("/:id", authenticate, async (req, res) => {
    try {
        await FuelStation.findByIdAndDelete(req.params.id);
        return res.json({
            success: true,
            message: "Fuel station record deleted successfully."
        });
    } catch (err) {
        console.error("Delete fuel station error:", err);
        return res.status(500).json({
            success: false,
            message: "Failed to delete fuel station."
        });
    }
});

module.exports = router;
