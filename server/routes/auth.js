const express = require("express");
const argon2 = require("argon2");
const jwt = require("jsonwebtoken");

const Admin = require("../models/Admin");
const User = require("../models/User");

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET) {
    throw new Error("JWT_SECRET is not configured in .env");
}

/**
 * POST /api/auth/login
 *
 * Supports:
 * - Admin login
 * - Business user login
 *
 * Business users are linked to a specific
 * Business + District in MongoDB.
 */
router.post("/login", async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                success: false,
                message: "Email and password are required"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // -----------------------------------------
        // 1. Check Admin
        // -----------------------------------------

        const admin = await Admin.findOne({
            email: normalizedEmail
        });

        if (admin) {
            if (admin.status !== "active") {
                return res.status(403).json({
                    success: false,
                    message: "This account is disabled"
                });
            }

            const passwordValid = await argon2.verify(
                admin.passwordHash,
                password
            );

            if (!passwordValid) {
                return res.status(401).json({
                    success: false,
                    message: "Invalid email or password"
                });
            }

            await Admin.updateOne(
                { _id: admin._id },
                { $set: { lastLogin: new Date() } }
            );

            const token = jwt.sign(
                {
                    id: admin._id.toString(),
                    accountType: "admin",
                    role: admin.role,
                    designation: admin.designation || (admin.role === "super_admin" ? "Super Admin" : "DGP")
                },
                JWT_SECRET,
                {
                    expiresIn: process.env.JWT_EXPIRES_IN || "8h"
                }
            );

            return res.json({
                success: true,
                message: "Admin login successful",
                token,
                user: {
                    id: admin._id,
                    name: admin.name,
                    email: admin.email,
                    role: admin.role,
                    designation: admin.designation || (admin.role === "super_admin" ? "Super Admin" : "DGP"),
                    accountType: "admin"
                }
            });
        }

        // -----------------------------------------
        // 2. Check Business User
        // -----------------------------------------

        const user = await User.findOne({
            email: normalizedEmail
        })
            .populate("business")
            .populate("district");

        if (!user) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        if (user.status !== "active") {
            return res.status(403).json({
                success: false,
                message: "This account is disabled"
            });
        }

        const passwordValid = await argon2.verify(
            user.passwordHash,
            password
        );

        if (!passwordValid) {
            return res.status(401).json({
                success: false,
                message: "Invalid email or password"
            });
        }

        if (!user.business || !user.district) {
            return res.status(403).json({
                success: false,
                message: "This account has not been assigned to a district"
            });
        }

        await User.updateOne(
            { _id: user._id },
            { $set: { lastLogin: new Date() } }
        );

        const token = jwt.sign(
            {
                id: user._id.toString(),
                accountType: "business_user",
                role: user.role,
                businessId: user.business ? user.business._id.toString() : null,
                districtId: user.district ? user.district._id.toString() : null,
                unitName: user.unitName || null
            },
            JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "8h"
            }
        );

        return res.json({
            success: true,
            message: "Login successful",
            token,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                accountType: "business_user",
                unitName: user.unitName || null,

                business: user.business ? {
                    id: user.business._id,
                    name: user.business.name,
                    code: user.business.code
                } : null,

                district: user.district ? {
                    id: user.district._id,
                    name: user.district.name,
                    code: user.district.code
                } : null
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        return res.status(500).json({
            success: false,
            message: "Login failed"
        });
    }
});

const DESIGNATION_LIMITS = {
    DGP: 1,
    IGP: 3,
    DIGP: 3,
    DG: 1,
    IG: 3,
    DIG: 3
};

/**
 * GET /api/auth/designation-counts
 * Returns current registered admin count & limits for DGP, IGP, and DIGP ranks.
 */
router.get("/designation-counts", async (req, res) => {
    try {
        const dgpCount = await Admin.countDocuments({ designation: { $in: ["DGP", "DG"] } });
        const igpCount = await Admin.countDocuments({ designation: { $in: ["IGP", "IG"] } });
        const digpCount = await Admin.countDocuments({ designation: { $in: ["DIGP", "DIG"] } });

        const counts = {
            DGP: dgpCount,
            IGP: igpCount,
            DIGP: digpCount,
            DG: dgpCount,
            IG: igpCount,
            DIG: digpCount
        };

        return res.json({
            success: true,
            counts,
            limits: DESIGNATION_LIMITS
        });
    } catch (error) {
        return res.status(500).json({
            success: false,
            message: "Failed to retrieve designation counts"
        });
    }
});

/**
 * POST /api/auth/register-admin
 *
 * Registration endpoint specifically for Admin officers (DGP, IGP, DIGP).
 * Restricted to 7 total members (DGP: 1, IGP: 3, DIGP: 3).
 */
router.post("/register-admin", async (req, res) => {
    try {
        const { name, email, phone, designation, password } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({ success: false, message: "Full Name is required." });
        }

        if (!email || !email.trim()) {
            return res.status(400).json({ success: false, message: "Email is required." });
        }

        if (!phone || !phone.trim()) {
            return res.status(400).json({ success: false, message: "Phone number is required." });
        }

        let targetDesignation = designation ? designation.trim().toUpperCase() : "";
        if (targetDesignation === "DG") targetDesignation = "DGP";
        if (targetDesignation === "IG") targetDesignation = "IGP";
        if (targetDesignation === "DIG") targetDesignation = "DIGP";

        if (!["DGP", "IGP", "DIGP"].includes(targetDesignation)) {
            return res.status(400).json({ success: false, message: "Designation must be DGP, IGP, or DIGP." });
        }

        // Enforce Quota Limits (DGP: 1, IGP: 3, DIGP: 3)
        const maxAllowed = DESIGNATION_LIMITS[targetDesignation] || 0;
        const currentCount = await Admin.countDocuments({
            designation: targetDesignation === "DGP" ? { $in: ["DGP", "DG"] } :
                         targetDesignation === "IGP" ? { $in: ["IGP", "IG"] } :
                         { $in: ["DIGP", "DIG"] }
        });

        if (currentCount >= maxAllowed) {
            return res.status(400).json({
                success: false,
                message: `Registration quota for ${targetDesignation} has been reached (${currentCount}/${maxAllowed}). No more ${targetDesignation} registrations allowed.`
            });
        }

        if (!password || password.length < 8) {
            return res.status(400).json({ success: false, message: "Password must be minimum 8 characters." });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Check if admin already exists
        const existingAdmin = await Admin.findOne({ email: normalizedEmail });
        if (existingAdmin) {
            return res.status(400).json({ success: false, message: "An admin account with this email already exists." });
        }

        // Hash password
        const passwordHash = await argon2.hash(password);

        // Create Admin user
        const newAdmin = await Admin.create({
            name: name.trim(),
            email: normalizedEmail,
            phone: phone.trim(),
            designation: targetDesignation,
            passwordHash,
            role: "admin",
            status: "active"
        });

        // Sign token for direct login
        const token = jwt.sign(
            {
                id: newAdmin._id.toString(),
                accountType: "admin",
                role: newAdmin.role,
                designation: newAdmin.designation
            },
            JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "8h"
            }
        );

        return res.json({
            success: true,
            message: "Admin registration successful",
            token,
            user: {
                id: newAdmin._id,
                name: newAdmin.name,
                email: newAdmin.email,
                phone: newAdmin.phone,
                designation: newAdmin.designation,
                role: newAdmin.role,
                accountType: "admin"
            }
        });

    } catch (error) {
        console.error("Admin registration error:", error);
        return res.status(500).json({
            success: false,
            message: error.message || "Registration failed"
        });
    }
});

/**
 * POST /api/auth/forgot-password & /api/auth/forget-password
 * Triggers password reset email for registered Admin (DG, IG, DIG) or Unit user
 */
router.post(["/forgot-password", "/forget-password"], async (req, res) => {
    try {
        const { email } = req.body;

        if (!email || !email.trim()) {
            return res.status(400).json({
                success: false,
                message: "Please enter your registered email address."
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        // Check Admin model first, then User model
        let account = await Admin.findOne({ email: normalizedEmail });
        let isAccountAdmin = true;

        if (!account) {
            account = await User.findOne({ email: normalizedEmail });
            isAccountAdmin = false;
        }

        if (!account) {
            return res.status(404).json({
                success: false,
                message: `No registered account found with email address: "${normalizedEmail}". Please check your email or contact system admin.`
            });
        }

        // Generate reset token (expires in 1 hour)
        const crypto = require("crypto");
        const { sendPasswordResetEmail } = require("../utils/emailService");

        const resetToken = crypto.randomBytes(32).toString("hex");
        account.resetPasswordToken = resetToken;
        account.resetPasswordExpires = Date.now() + 3600000; // 1 hour
        await account.save();

        // Dispatch Email
        const emailResult = await sendPasswordResetEmail(normalizedEmail, resetToken, account.name);

        return res.json({
            success: true,
            message: `Password reset instructions sent to ${normalizedEmail}. Please check your inbox / spam folder.`,
            token: resetToken,
            emailSent: emailResult.success
        });

    } catch (error) {
        console.error("Forgot password error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to process password reset request."
        });
    }
});

/**
 * POST /api/auth/reset-password
 * Resets password using token
 */
router.post("/reset-password", async (req, res) => {
    try {
        const { token, newPassword } = req.body;

        if (!token || !newPassword) {
            return res.status(400).json({
                success: false,
                message: "Reset token and new password are required."
            });
        }

        if (newPassword.length < 8) {
            return res.status(400).json({
                success: false,
                message: "New password must be minimum 8 characters long."
            });
        }

        // Find Admin or User with matching valid token
        let account = await Admin.findOne({
            resetPasswordToken: token,
            resetPasswordExpires: { $gt: Date.now() }
        });

        if (!account) {
            account = await User.findOne({
                resetPasswordToken: token,
                resetPasswordExpires: { $gt: Date.now() }
            });
        }

        if (!account) {
            return res.status(400).json({
                success: false,
                message: "Invalid or expired password reset link. Please request a new link."
            });
        }

        // Update Password
        account.passwordHash = await argon2.hash(newPassword);
        account.resetPasswordToken = null;
        account.resetPasswordExpires = null;
        await account.save();

        return res.json({
            success: true,
            message: "Password reset successful! You can now sign in with your new password."
        });

    } catch (error) {
        console.error("Reset password error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to reset password."
        });
    }
});

module.exports = router;
