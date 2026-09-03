const mongoose = require("mongoose");

const UnitSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        code: {
            type: String,
            required: true,
            uppercase: true,
            trim: true
        },

        business: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Business",
            required: true
        },

        district: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "District",
            required: true
        },

        tallyUnitName: {
            type: String,
            required: true,
            trim: true
        },

        status: {
            type: String,
            enum: ["active", "disabled"],
            default: "active"
        }
    },
    {
        timestamps: true
    }
);

UnitSchema.index(
    { business: 1, district: 1, code: 1 },
    { unique: true }
);

module.exports = mongoose.model("Unit", UnitSchema);
