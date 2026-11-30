const mongoose = require("mongoose");

async function connectDatabase() {
    try {
        const mongoUri =
            process.env.MONGODB_URI ||
            "mongodb://127.0.0.1:27017/dgp_dashboard";

        await mongoose.connect(mongoUri);

        console.log("✓ MongoDB connected");
        console.log(`  Database: ${mongoose.connection.name}`);
    } catch (error) {
        console.error("✗ MongoDB connection failed:", error.message);
        throw error;
    }
}

module.exports = connectDatabase;
