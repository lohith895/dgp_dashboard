/**
 * seed-admin.js
 * -------------
 * Seeds the initial Super Admin account in MongoDB.
 * Run using: node server/seed-admin.js
 */

require("dotenv").config();
const connectDatabase = require("./db/database");
const Admin = require("./models/Admin");

async function seedSuperAdmin() {
    try {
        await connectDatabase();

        const adminEmail = process.env.SUPER_ADMIN_EMAIL || "admin@dgp.com";
        const adminPassword = process.env.SUPER_ADMIN_PASSWORD || "Admin@DGP2026!";
        const adminName = process.env.SUPER_ADMIN_NAME || "System Super Admin";

        const existingAdmin = await Admin.findOne({ email: adminEmail.toLowerCase() });

        if (existingAdmin) {
            console.log(`ℹ Super Admin account (${adminEmail}) already exists.`);
        } else {
            const argon2 = require("argon2");
            const passwordHash = await argon2.hash(adminPassword);
            const superAdmin = await Admin.create({
                name: adminName,
                email: adminEmail.toLowerCase(),
                phone: "",
                designation: "Super Admin",
                passwordHash,
                role: "super_admin",
                status: "active"
            });
            console.log("✓ Super Admin created successfully!");
            console.log(`  Name:  ${superAdmin.name}`);
            console.log(`  Email: ${superAdmin.email}`);
            console.log(`  Role:  ${superAdmin.role}`);
        }

        process.exit(0);
    } catch (err) {
        console.error("✗ Failed to seed Super Admin:", err.message);
        process.exit(1);
    }
}

seedSuperAdmin();
