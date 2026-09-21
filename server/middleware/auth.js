const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;

function authenticate(req, res, next) {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                success: false,
                message: "Authentication required"
            });
        }

        const token = authHeader.substring(7);

        const decoded = jwt.verify(token, JWT_SECRET);

        req.user = decoded;

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired authentication token"
        });
    }
}

function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: "Authentication required"
        });
    }

    if (
        req.user.accountType !== "admin" ||
        !["admin", "super_admin"].includes(req.user.role)
    ) {
        return res.status(403).json({
            success: false,
            message: "Administrator access required"
        });
    }

    next();
}

function requireSuperAdmin(req, res, next) {
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: "Authentication required"
        });
    }

    if (
        req.user.accountType !== "admin" ||
        req.user.role !== "super_admin"
    ) {
        return res.status(403).json({
            success: false,
            message: "Super administrator access required"
        });
    }

    next();
}

function requireBusinessUser(req, res, next) {
    if (!req.user) {
        return res.status(401).json({
            success: false,
            message: "Authentication required"
        });
    }

    if (req.user.accountType !== "business_user") {
        return res.status(403).json({
            success: false,
            message: "Business user access required"
        });
    }

    if (!req.user.businessId || !req.user.districtId) {
        return res.status(403).json({
            success: false,
            message: "Business/district assignment missing"
        });
    }

    next();
}

module.exports = {
    authenticate,
    requireAdmin,
    requireSuperAdmin,
    requireBusinessUser
};
