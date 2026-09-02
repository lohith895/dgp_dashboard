import React from "react";
import { useAuth } from "./AuthContext";

export default function ProtectedRoute({
    children,
    allowedAccountTypes = [],
    allowedRoles = []
}) {
    const { isAuthenticated, user } = useAuth();

    if (!isAuthenticated) {
        return null;
    }

    if (
        allowedAccountTypes.length > 0 &&
        !allowedAccountTypes.includes(user.accountType)
    ) {
        return (
            <div style={{ padding: "40px" }}>
                Access denied.
            </div>
        );
    }

    if (
        allowedRoles.length > 0 &&
        !allowedRoles.includes(user.role)
    ) {
        return (
            <div style={{ padding: "40px" }}>
                Access denied.
            </div>
        );
    }

    return children;
}
