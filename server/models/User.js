const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
    {
        name: {
            type: String,
            required: true,
            trim: true
        },

        email: {
            type: String,
            required: true,
            unique: true,
            lowercase: true,
            trim: true
        },

        phone: {
            type: String,
            trim: true
        },

        passwordHash: {
            type: String,
            required: true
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

        // Specific unit assigned to this user
        unitName: {
            type: String,
            trim: true
        },

        // Units this user is specifically allowed to access
        units: [
            {
                type: mongoose.Schema.Types.ObjectId,
                ref: "Unit"
            }
        ],

        role: {
            type: String,
            enum: ["business_user"],
            default: "business_user"
        },

        status: {
            type: String,
            enum: ["active", "disabled"],
            default: "active"
        },

        lastLogin: {
            type: Date
        },

        resetPasswordToken: {
            type: String,
            default: null
        },

        resetPasswordExpires: {
            type: Date,
            default: null
        }
    },
    {
        timestamps: true
    }
);

module.exports = mongoose.model("User", userSchema);
