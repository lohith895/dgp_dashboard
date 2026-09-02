const mongoose = require("mongoose");

const AuditLogSchema = new mongoose.Schema(
    {
        event: {
            type: String,
            required: true
        },

        level: {
            type: String,
            enum: ["INFO", "WARN", "ERROR"],
            default: "INFO"
        },

        userId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },

        accountType: {
            type: String,
            enum: ["admin", "business_user", "system"],
            default: "system"
        },

        businessId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },

        districtId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null
        },

        details: {
            type: mongoose.Schema.Types.Mixed,
            default: {}
        },

        ip: {
            type: String,
            default: null
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model("AuditLog", AuditLogSchema);
