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

        // Land Details & Location Mapping (Geo Locator)
        landDetails: {
            surveyNo: { type: String, default: "", trim: true },
            measure: { type: String, default: "", trim: true },
            heldBy: { type: String, default: "", trim: true },
            latitude: { type: String, default: "", trim: true },
            longitude: { type: String, default: "", trim: true },
            geoAddress: { type: String, default: "", trim: true },
            geoLink: { type: String, default: "", trim: true },
            borders: {
                north: { type: String, default: "", trim: true },
                south: { type: String, default: "", trim: true },
                east: { type: String, default: "", trim: true },
                west: { type: String, default: "", trim: true }
            }
        },

        // Document Attachments for Individual Fields (Max 5MB each)
        attachedDocument: {
            fileName: { type: String, default: "", trim: true },
            fileData: { type: String, default: "" },
            fileSize: { type: Number, default: 0 },
            mimeType: { type: String, default: "", trim: true }
        },

        attachments: {
            pan: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            gstin: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            tan: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            regNo: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            regCertificate: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            moa: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            aoa: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            bylaws: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            contractAgreements: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            landDocuments: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            leaseAgreement: { fileName: String, fileData: String, fileSize: Number, mimeType: String },
            landDetails: { fileName: String, fileData: String, fileSize: Number, mimeType: String }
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
