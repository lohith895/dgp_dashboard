const express = require("express");
const argon2 = require("argon2");

const Business = require("../models/Business");
const District = require("../models/District");
const User = require("../models/User");
const Unit = require("../models/Unit");

const {
    authenticate,
    requireAdmin
} = require("../middleware/auth");

const router = express.Router();

/*
 * All routes in this file require an authenticated admin.
 */
router.use(authenticate);
router.use(requireAdmin);


/* =====================================================
   BUSINESSES
   ===================================================== */

/**
 * GET /api/admin/businesses
 */
router.get("/businesses", async (req, res) => {
    try {
        const businesses = await Business.find()
            .sort({ name: 1 })
            .lean();

        res.json({
            success: true,
            businesses
        });

    } catch (error) {
        console.error("Get businesses error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to load businesses"
        });
    }
});


/**
 * POST /api/admin/businesses
 */
router.post("/businesses", async (req, res) => {
    try {
        const {
            name,
            code,
            email,
            phone
        } = req.body;

        if (!name || !code) {
            return res.status(400).json({
                success: false,
                message: "Business name and code are required"
            });
        }

        const existing = await Business.findOne({
            code: code.trim().toUpperCase()
        });

        if (existing) {
            return res.status(409).json({
                success: false,
                message: "Business code already exists"
            });
        }

        const business = await Business.create({
            name: name.trim(),
            code: code.trim().toUpperCase(),
            email: email?.trim().toLowerCase() || "",
            phone: phone?.trim() || ""
        });

        res.status(201).json({
            success: true,
            message: "Business created successfully",
            business
        });

    } catch (error) {
        console.error("Create business error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create business"
        });
    }
});


/* =====================================================
   DISTRICTS
   ===================================================== */

/**
 * GET /api/admin/districts
 */
router.get("/districts", async (req, res) => {
    try {
        const districts = await District.find()
            .populate("business", "name code")
            .sort({ name: 1 })
            .lean();

        res.json({
            success: true,
            districts
        });

    } catch (error) {
        console.error("Get districts error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to load districts"
        });
    }
});


/**
 * POST /api/admin/districts
 */
router.post("/districts", async (req, res) => {
    try {
        const {
            name,
            code,
            businessId,
            tallyUnitNames
        } = req.body;

        if (!name || !code || !businessId) {
            return res.status(400).json({
                success: false,
                message:
                    "District name, code and business are required"
            });
        }

        const business = await Business.findById(businessId);

        if (!business) {
            return res.status(404).json({
                success: false,
                message: "Business not found"
            });
        }

        const existing = await District.findOne({
            code: code.trim().toUpperCase()
        });

        if (existing) {
            return res.status(409).json({
                success: false,
                message: "District code already exists"
            });
        }

        const district = await District.create({
            name: name.trim(),
            code: code.trim().toUpperCase(),
            business: business._id,
            tallyUnitNames: Array.isArray(tallyUnitNames)
                ? tallyUnitNames
                : []
        });

        const populatedDistrict =
            await District.findById(district._id)
                .populate("business", "name code");

        res.status(201).json({
            success: true,
            message: "District created successfully",
            district: populatedDistrict
        });

    } catch (error) {
        console.error("Create district error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create district"
        });
    }
});


/* =====================================================
   BUSINESS USERS
   ===================================================== */

/**
 * GET /api/admin/users
 */
router.get("/users", async (req, res) => {
    try {
        const users = await User.find()
            .select("-passwordHash")
            .populate("business", "name code")
            .populate("district", "name code")
            .sort({ name: 1 })
            .lean();

        res.json({
            success: true,
            users
        });

    } catch (error) {
        console.error("Get users error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to load users"
        });
    }
});


/**
 * POST /api/admin/users
 */
router.post("/users", async (req, res) => {
    try {
        const {
            name,
            email,
            phone,
            password,
            businessId,
            districtId
        } = req.body;

        if (
            !name ||
            !email ||
            !password ||
            !businessId ||
            !districtId
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Name, email, password, business and district are required"
            });
        }

        const normalizedEmail =
            email.trim().toLowerCase();

        const existing = await User.findOne({
            email: normalizedEmail
        });

        if (existing) {
            return res.status(409).json({
                success: false,
                message: "User email already exists"
            });
        }

        const business =
            await Business.findById(businessId);

        if (!business) {
            return res.status(404).json({
                success: false,
                message: "Business not found"
            });
        }

        const district =
            await District.findById(districtId);

        if (!district) {
            return res.status(404).json({
                success: false,
                message: "District not found"
            });
        }

        /*
         * Security check:
         *
         * The selected district MUST belong
         * to the selected business.
         */
        if (
            district.business.toString() !==
            business._id.toString()
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Selected district does not belong to the selected business"
            });
        }

        const passwordHash =
            await argon2.hash(password);

        const user = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            phone: phone?.trim() || "",
            passwordHash,
            business: business._id,
            district: district._id,
            role: "business_user",
            status: "active"
        });

        const safeUser =
            await User.findById(user._id)
                .select("-passwordHash")
                .populate("business", "name code")
                .populate("district", "name code");

        res.status(201).json({
            success: true,
            message: "Business user created successfully",
            user: safeUser
        });

    } catch (error) {
        console.error("Create business user error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create business user"
        });
    }
});


/* =====================================================
   UNITS
   ===================================================== */

/**
 * GET /api/admin/units
 */
router.get("/units", async (req, res) => {
    try {
        const units = await Unit.find()
            .populate("business", "name code")
            .populate("district", "name code")
            .sort({ name: 1 })
            .lean();

        res.json({
            success: true,
            units
        });

    } catch (error) {
        console.error("Get units error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to load units"
        });
    }
});


/**
 * POST /api/admin/units
 */
router.post("/units", async (req, res) => {
    try {
        const {
            name,
            code,
            businessId,
            districtId,
            tallyUnitName
        } = req.body;

        if (
            !name ||
            !code ||
            !businessId ||
            !districtId ||
            !tallyUnitName
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Name, code, business, district and Tally unit name are required"
            });
        }

        const business =
            await Business.findById(businessId);

        if (!business) {
            return res.status(404).json({
                success: false,
                message: "Business not found"
            });
        }

        const district =
            await District.findById(districtId);

        if (!district) {
            return res.status(404).json({
                success: false,
                message: "District not found"
            });
        }

        /*
         * Security / relationship validation:
         *
         * District must belong to the selected business.
         */
        if (
            district.business.toString() !==
            business._id.toString()
        ) {
            return res.status(400).json({
                success: false,
                message:
                    "Selected district does not belong to selected business"
            });
        }

        const normalizedCode =
            code.trim().toUpperCase();

        const existing =
            await Unit.findOne({
                business: business._id,
                district: district._id,
                code: normalizedCode
            });

        if (existing) {
            return res.status(409).json({
                success: false,
                message:
                    "Unit code already exists for this district"
            });
        }

        const unit = await Unit.create({
            name: name.trim(),
            code: normalizedCode,
            business: business._id,
            district: district._id,
            tallyUnitName: tallyUnitName.trim(),
            status: "active"
        });

        const safeUnit =
            await Unit.findById(unit._id)
                .populate("business", "name code")
                .populate("district", "name code");

        res.status(201).json({
            success: true,
            message: "Unit created successfully",
            unit: safeUnit
        });

    } catch (error) {
        console.error("Create unit error:", error);

        res.status(500).json({
            success: false,
            message: "Failed to create unit"
        });
    }
});


/* =====================================================
   UNIT USER MANAGEMENT (For DG / IG / DIG Admins)
   ===================================================== */

/**
 * GET /api/admin/available-units
 * Returns list of unique unit names available in Tally data and DB
 */
router.get("/available-units", async (req, res) => {
    try {
        const dbUnits = await Unit.find().select("name tallyUnitName").lean();
        const unitNamesSet = new Set();

        dbUnits.forEach(u => {
            if (u.tallyUnitName) unitNamesSet.add(u.tallyUnitName);
            if (u.name) unitNamesSet.add(u.name);
        });

        if (req.app.locals.cachedData && req.app.locals.cachedData.meta && req.app.locals.cachedData.meta.units) {
            req.app.locals.cachedData.meta.units.forEach(u => unitNamesSet.add(u));
        }

        const sortedUnits = [...unitNamesSet]
            .filter(u => u && String(u).trim().toUpperCase() !== "CITY POLICE SERVICE STATION")
            .sort();

        res.json({
            success: true,
            units: sortedUnits
        });
    } catch (error) {
        console.error("Get available units error:", error);
        res.status(500).json({ success: false, message: "Failed to load available units" });
    }
});

async function getOrCreateDistrictAndUnit(cleanUnitName, businessId) {
    let district = await District.findOne({
        name: { $regex: new RegExp("^" + cleanUnitName.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&") + "$", "i") }
    });

    if (!district) {
        let baseCode = cleanUnitName.replace(/[^a-zA-Z0-9]/g, "").toUpperCase().slice(0, 10) || "DIST";
        let code = baseCode;
        let counter = 1;
        while (await District.findOne({ code })) {
            code = `${baseCode.slice(0, 7)}_${counter++}`;
        }

        district = await District.create({
            name: cleanUnitName,
            code,
            business: businessId,
            tallyUnitNames: [cleanUnitName]
        });
    }

    let unitObj = await Unit.findOne({
        tallyUnitName: { $regex: new RegExp("^" + cleanUnitName.replace(/[-\/\\^$*+?.()|[\]{}]/g, "\\$&") + "$", "i") }
    });

    if (!unitObj) {
        let baseUnitCode = (district.code + "_UNIT").slice(0, 15);
        let unitCode = baseUnitCode;
        let uCounter = 1;
        while (await Unit.findOne({ business: businessId, district: district._id, code: unitCode })) {
            unitCode = `${baseUnitCode.slice(0, 12)}_${uCounter++}`;
        }

        unitObj = await Unit.create({
            name: cleanUnitName,
            code: unitCode,
            business: businessId,
            district: district._id,
            tallyUnitName: cleanUnitName
        });
    }

    return { district, unitObj };
}

/**
 * POST /api/admin/create-unit-user
 * Allows Admin (DG/IG/DIG) to create credentials for an individual unit (e.g. "NTR District")
 */
router.post("/create-unit-user", async (req, res) => {
    try {
        const { name, email, phone, unitName, password } = req.body;

        if (!name || !email || !unitName || !password) {
            return res.status(400).json({
                success: false,
                message: "Full Name, Email, Unit Name, and Password are required"
            });
        }

        const normalizedEmail = email.trim().toLowerCase();

        const existing = await User.findOne({ email: normalizedEmail });
        if (existing) {
            return res.status(409).json({
                success: false,
                message: "User email already exists"
            });
        }

        let business = await Business.findOne();
        if (!business) {
            business = await Business.create({
                name: "DGP Police Department",
                code: "DGP_MAIN",
                email: "info@dgp.gov.in"
            });
        }

        const cleanUnitName = unitName.trim();
        const { district, unitObj } = await getOrCreateDistrictAndUnit(cleanUnitName, business._id);

        const passwordHash = await argon2.hash(password);

        const newUser = await User.create({
            name: name.trim(),
            email: normalizedEmail,
            phone: phone?.trim() || "",
            passwordHash,
            business: business._id,
            district: district._id,
            unitName: cleanUnitName,
            units: [unitObj._id],
            role: "business_user",
            status: "active"
        });

        res.status(201).json({
            success: true,
            message: `Unit user for "${cleanUnitName}" created successfully!`,
            user: {
                id: newUser._id,
                name: newUser.name,
                email: newUser.email,
                unitName: newUser.unitName,
                role: newUser.role
            }
        });

    } catch (error) {
        console.error("Create unit user error:", error);
        res.status(500).json({
            success: false,
            message: error.message || "Failed to create unit user"
        });
    }
});

/**
 * GET /api/admin/unit-users
 * Returns list of all unit user logins
 */
router.get("/unit-users", async (req, res) => {
    try {
        const users = await User.find({ role: "business_user" })
            .select("-passwordHash")
            .sort({ createdAt: -1 })
            .lean();

        res.json({
            success: true,
            users
        });
    } catch (error) {
        res.status(500).json({ success: false, message: "Failed to load unit users" });
    }
});

/**
 * PUT /api/admin/unit-users/:id
 * Updates an existing unit user's details (Name, Email, Phone, Unit Name, Password)
 */
router.put("/unit-users/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const { name, email, phone, unitName, password } = req.body;

        const user = await User.findById(id);
        if (!user) {
            return res.status(404).json({ success: false, message: "Unit user not found" });
        }

        if (name && name.trim()) user.name = name.trim();
        if (email && email.trim()) {
            const normalizedEmail = email.trim().toLowerCase();
            const existing = await User.findOne({ email: normalizedEmail, _id: { $ne: id } });
            if (existing) {
                return res.status(409).json({ success: false, message: "Email is already taken by another user" });
            }
            user.email = normalizedEmail;
        }
        if (phone !== undefined) user.phone = phone.trim();

        if (unitName && unitName.trim()) {
            const cleanUnitName = unitName.trim();
            user.unitName = cleanUnitName;

            let business = await Business.findOne();
            if (!business) {
                business = await Business.create({
                    name: "DGP Police Department",
                    code: "DGP_MAIN",
                    email: "info@dgp.gov.in"
                });
            }

            const { district, unitObj } = await getOrCreateDistrictAndUnit(cleanUnitName, business._id);

            user.business = business._id;
            user.district = district._id;
            user.units = [unitObj._id];
        }

        if (password && password.trim()) {
            if (password.trim().length < 8) {
                return res.status(400).json({ success: false, message: "Password must be minimum 8 characters long" });
            }
            user.passwordHash = await argon2.hash(password.trim());
        }

        await user.save();

        res.json({
            success: true,
            message: `Unit user details updated successfully!`,
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone,
                unitName: user.unitName
            }
        });

    } catch (error) {
        console.error("Update unit user error:", error);
        res.status(500).json({ success: false, message: error.message || "Failed to update unit user" });
    }
});

/**
 * DELETE /api/admin/unit-users/:id
 * Deletes a unit user account
 */
router.delete("/unit-users/:id", async (req, res) => {
    try {
        const { id } = req.params;
        const user = await User.findByIdAndDelete(id);

        if (!user) {
            return res.status(404).json({ success: false, message: "Unit user not found" });
        }

        res.json({
            success: true,
            message: `Unit credentials for "${user.name}" (${user.email}) deleted successfully.`
        });
    } catch (error) {
        console.error("Delete unit user error:", error);
        res.status(500).json({ success: false, message: "Failed to delete unit user" });
    }
});

module.exports = router;
