/**
 * seed-7-admins.js
 * ----------------
 * Seeds the 7 specific Police Admin accounts:
 * - 1 DG  : dgp@gmail.com
 * - 3 IG  : ig1@gmail.com, ig2@gmail.com, ig3@gmail.com
 * - 3 DIG : dig1@gmail.com, dig2@gmail.com, dig3@gmail.com
 * Common Password: 12345678
 */

require("dotenv").config();
const argon2 = require("argon2");
const connectDatabase = require("./db/database");
const Admin = require("./models/Admin");

const ADMIN_ACCOUNTS = [
    // 1 DGP Member
    {
        name: "DGP - Director General of Police",
        email: "dgp@gmail.com",
        phone: "9876543210",
        designation: "DGP"
    },
    // 3 IGP Members
    {
        name: "IGP - Inspector General of Police (Zone 1)",
        email: "ig1@gmail.com",
        phone: "9876543211",
        designation: "IGP"
    },
    {
        name: "IGP - Inspector General of Police (Zone 2)",
        email: "ig2@gmail.com",
        phone: "9876543212",
        designation: "IGP"
    },
    {
        name: "IGP - Inspector General of Police (Zone 3)",
        email: "ig3@gmail.com",
        phone: "9876543213",
        designation: "IGP"
    },
    // 3 DIGP Members
    {
        name: "DIGP - Deputy Inspector General of Police (Range 1)",
        email: "dig1@gmail.com",
        phone: "9876543214",
        designation: "DIGP"
    },
    {
        name: "DIGP - Deputy Inspector General of Police (Range 2)",
        email: "dig2@gmail.com",
        phone: "9876543215",
        designation: "DIGP"
    },
    {
        name: "DIGP - Deputy Inspector General of Police (Range 3)",
        email: "dig3@gmail.com",
        phone: "9876543216",
        designation: "DIGP"
    }
];

const COMMON_PASSWORD = "12345678";

async function seed7Admins() {
    try {
        await connectDatabase();

        console.log("🔄 Hashing common password...");
        const passwordHash = await argon2.hash(COMMON_PASSWORD);

        console.log("🔄 Seeding 7 Admin accounts...");

        for (const account of ADMIN_ACCOUNTS) {
            const existing = await Admin.findOne({ email: account.email.toLowerCase() });

            if (existing) {
                existing.name = account.name;
                existing.phone = account.phone;
                existing.designation = account.designation;
                existing.passwordHash = passwordHash;
                existing.role = "admin";
                existing.status = "active";
                await existing.save();
                console.log(`  ✓ Updated Admin: ${account.designation} — ${account.email}`);
            } else {
                await Admin.create({
                    name: account.name,
                    email: account.email.toLowerCase(),
                    phone: account.phone,
                    designation: account.designation,
                    passwordHash: passwordHash,
                    role: "admin",
                    status: "active"
                });
                console.log(`  ✓ Created Admin: ${account.designation} — ${account.email}`);
            }
        }

        console.log("\n✅ All 7 Admin Accounts (1 DGP, 3 IGP, 3 DIGP) seeded successfully!");
        console.log("🔑 Common Password for all accounts: 12345678");

        process.exit(0);
    } catch (err) {
        console.error("✗ Failed to seed 7 Admins:", err.message);
        process.exit(1);
    }
}

seed7Admins();
