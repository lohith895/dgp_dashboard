require("dotenv").config();
const mongoose = require("mongoose");
const connectDatabase = require("./db/database");
const Admin = require("./models/Admin");

const ADMIN_NAME_UPDATES = [
    { email: "ig1@gmail.com", suffix: " (Zone 1)", name: "IGP - Inspector General of Police" },
    { email: "ig2@gmail.com", suffix: " (Zone 2)", name: "IGP - Inspector General of Police" },
    { email: "ig3@gmail.com", suffix: " (Zone 3)", name: "IGP - Inspector General of Police" },
    { email: "dig1@gmail.com", suffix: " (Range 1)", name: "DIGP - Deputy Inspector General of Police" },
    { email: "dig2@gmail.com", suffix: " (Range 2)", name: "DIGP - Deputy Inspector General of Police" },
    { email: "dig3@gmail.com", suffix: " (Range 3)", name: "DIGP - Deputy Inspector General of Police" }
];

async function updateAdminNames() {
    try {
        await connectDatabase();

        for (const account of ADMIN_NAME_UPDATES) {
            const result = await Admin.updateOne(
                {
                    email: account.email,
                    name: `${account.name}${account.suffix}`
                },
                { $set: { name: account.name } }
            );

            if (result.modifiedCount > 0) {
                console.log(`Updated admin name for ${account.email}`);
            }
        }
    } catch (error) {
        console.error("Failed to update admin names:", error.message);
        process.exitCode = 1;
    } finally {
        await mongoose.disconnect();
    }
}

updateAdminNames();
