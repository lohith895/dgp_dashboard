const mongoose = require("mongoose");

const AdminSchema = new mongoose.Schema(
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
            default: "",
            trim: true
        },

        designation: {
            type: String,
            enum: ["DGP", "IGP", "DIGP", "DG", "IG", "DIG", "Super Admin", ""],
            default: function () {
                return this.role === "super_admin" ? "Super Admin" : "DGP";
            },
            trim: true
        },

        passwordHash: {
            type: String,
            required: true
        },

        role: {
            type: String,
            enum: ["super_admin", "admin"],
            default: "admin"
        },

        status: {
            type: String,
            enum: ["active", "disabled"],
            default: "active"
        },

        lastLogin: {
            type: Date,
            default: null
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

module.exports = mongoose.model("Admin", AdminSchema);
