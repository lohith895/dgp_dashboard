const mongoose = require("mongoose");

const fuelStationSchema = new mongoose.Schema(
    {
        unitName: {
            type: String,
            required: true,
            trim: true,
            index: true
        },
        brandName: {
            type: String,
            trim: true,
            default: "HPCL",
            index: true
        },
        assetName: {
            type: String,
            required: true,
            trim: true,
            index: true
        },
        stationName: {
            type: String,
            required: true,
            trim: true
        },
        stationCode: {
            type: String,
            trim: true,
            default: ""
        },
        stationType: {
            type: String,
            required: true,
            enum: [
                "COCO",
                "DOCO",
                "DODO",
                "Retail Outlet (RO)",
                "EV Charging Hub",
                "CNG Station",
                "Auto LPG Dispenser",
                "Bio-Fuel Outlet",
                "Commercial Depot"
            ],
            default: "Retail Outlet (RO)"
        },
        fuelTypes: [{
            type: String
        }],
        nozzlesCount: {
            type: Number,
            default: 4
        },
        capacityLiters: {
            type: Number,
            default: 20000
        },
        dealerName: {
            type: String,
            default: ""
        },
        licenseNumber: {
            type: String,
            default: ""
        },
        status: {
            type: String,
            enum: ["Active", "Under Maintenance", "Upcoming", "Inactive"],
            default: "Active"
        },
        latitude: {
            type: String,
            default: ""
        },
        longitude: {
            type: String,
            default: ""
        },
        address: {
            type: String,
            default: ""
        },
        notes: {
            type: String,
            default: ""
        },
        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User"
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model("FuelStation", fuelStationSchema);
