require("dotenv").config();

const connectDatabase = require("./db/database");

const Admin = require("./models/Admin");
const Business = require("./models/Business");
const District = require("./models/District");
const User = require("./models/User");
const TallyConnection = require("./models/TallyConnection");
const AuditLog = require("./models/AuditLog");

async function test() {
    try {
        await connectDatabase();

        console.log("✓ Admin model loaded");
        console.log("✓ Business model loaded");
        console.log("✓ District model loaded");
        console.log("✓ User model loaded");
        console.log("✓ TallyConnection model loaded");
        console.log("✓ AuditLog model loaded");

        console.log("\n✓ All DGP MongoDB models loaded successfully");

        process.exit(0);
    } catch (error) {
        console.error("\n✗ Model test failed:");
        console.error(error);
        process.exit(1);
    }
}

test();