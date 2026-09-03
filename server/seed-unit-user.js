/**
 * seed-unit-user.js
 * Creates a sample Unit user credential for "NTR District"
 */

require("dotenv").config();
const argon2 = require("argon2");
const connectDatabase = require("./db/database");
const Business = require("./models/Business");
const District = require("./models/District");
const Unit = require("./models/Unit");
const User = require("./models/User");

async function seedNTRUnitUser() {
    try {
        await connectDatabase();

        const unitName = "NTR District";
        const email = "ntr@gmail.com";
        const password = "12345678";

        let business = await Business.findOne();
        if (!business) {
            business = await Business.create({
                name: "DGP Police Department",
                code: "DGP_MAIN",
                email: "info@dgp.gov.in"
            });
        }

        let district = await District.findOne({ name: unitName });
        if (!district) {
            district = await District.create({
                name: unitName,
                code: "NTR_DIST",
                business: business._id,
                tallyUnitNames: [unitName]
            });
        }

        let unitObj = await Unit.findOne({ tallyUnitName: unitName });
        if (!unitObj) {
            unitObj = await Unit.create({
                name: unitName,
                code: "NTR_UNIT",
                business: business._id,
                district: district._id,
                tallyUnitName: unitName
            });
        }

        const passwordHash = await argon2.hash(password);

        let user = await User.findOne({ email: email.toLowerCase() });
        if (user) {
            user.name = "NTR District Officer";
            user.passwordHash = passwordHash;
            user.unitName = unitName;
            user.business = business._id;
            user.district = district._id;
            user.units = [unitObj._id];
            user.status = "active";
            await user.save();
            console.log(`✓ Updated Unit User account for "${unitName}": ${email}`);
        } else {
            user = await User.create({
                name: "NTR District Officer",
                email: email.toLowerCase(),
                phone: "9876543299",
                passwordHash,
                business: business._id,
                district: district._id,
                unitName: unitName,
                units: [unitObj._id],
                role: "business_user",
                status: "active"
            });
            console.log(`✓ Created Unit User account for "${unitName}": ${email}`);
        }

        console.log("\n✅ Credentials ready for testing:");
        console.log(`   Email:    ${email}`);
        console.log(`   Password: ${password}`);
        console.log(`   Assigned Unit: ${unitName}`);

        process.exit(0);
    } catch (err) {
        console.error("✗ Failed to seed unit user:", err.message);
        process.exit(1);
    }
}

seedNTRUnitUser();
