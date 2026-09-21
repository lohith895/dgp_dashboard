const mongoose = require("mongoose");

const DistrictSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        code: {
            type: String,
            required: true,
            unique: true,
            uppercase: true,
            trim: true
        },

        business: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Business",
            required: true
        },

        tallyUnitNames: {
            type: [String],
            default: []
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

module.exports = mongoose.model("District", DistrictSchema);
