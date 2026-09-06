const mongoose = require("mongoose");

const AssetMasterSchema = new mongoose.Schema(
    {
        unitName: {
            type: String,
            required: true,
            trim: true
        },

        assetLocation: {
            type: String,
            default: "",
            trim: true
        },

        // Master Identification & Tax
        pan: { type: String, default: "", trim: true },
        gstin: { type: String, default: "", trim: true },
        tan: { type: String, default: "", trim: true },
        regNo: { type: String, default: "", trim: true },
        regCertificate: { type: String, default: "", trim: true },

        // Governance & Legal Documents
        moa: { type: String, default: "", trim: true },
        aoa: { type: String, default: "", trim: true },
        bylaws: { type: String, default: "", trim: true },
        contractAgreements: { type: String, default: "", trim: true },

        // Property & Lease Documents
        landDocuments: { type: String, default: "", trim: true },
        leaseAgreement: { type: String, default: "", trim: true },

        // Land Details & Location Mapping
        landDetails: {
            surveyNo: { type: String, default: "", trim: true },
            measure: { type: String, default: "", trim: true },
            heldBy: { type: String, default: "", trim: true },
            borders: {
                north: { type: String, default: "", trim: true },
                south: { type: String, default: "", trim: true },
                east: { type: String, default: "", trim: true },
                west: { type: String, default: "", trim: true }
            }
        },

        createdBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        },

        updatedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null
        }
    },
    {
        timestamps: true
    }
);

AssetMasterSchema.index({ unitName: 1, assetLocation: 1 }, { unique: true });

module.exports = mongoose.model("AssetMaster", AssetMasterSchema);
