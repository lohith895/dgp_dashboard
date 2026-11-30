require("dotenv").config();

const argon2 = require("argon2");
const mongoose = require("mongoose");

const connectDatabase = require("./db/database");
const Admin = require("./models/Admin");

async function createAdmin() {
    try {
        await connectDatabase();

        const email = "admin@dgp.local";
        const password = "ChangeMe@123";

        const existingAdmin = await Admin.findOne({ email });

        if (existingAdmin) {
            console.log("⚠ Admin already exists:", email);
            process.exit(0);
        }

        const passwordHash = await argon2.hash(password);

        const admin = await Admin.create({
            name: "DGP Super Admin",
            email,
            phone: "",
            passwordHash,
            role: "super_admin",
            status: "active"
        });

        console.log("====================================");
        console.log("✓ ADMIN CREATED");
        console.log("====================================");
        console.log("Email:", admin.email);
        console.log("Password:", password);
        console.log("Role:", admin.role);
        console.log("ID:", admin._id.toString());
        console.log("====================================");

        await mongoose.connection.close();
        process.exit(0);

    } catch (error) {
        console.error("✗ Failed to create admin:");
        console.error(error);

        try {
            await mongoose.connection.close();
        } catch { }

        process.exit(1);
    }
}

createAdmin();