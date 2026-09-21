import React from "react";
import { useAuth } from "../auth/AuthContext";

export default function AdminDashboard() {
    const { user, logout } = useAuth();

    return (
        <div style={{ padding: "30px" }}>
            <div
                style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center"
                }}
            >
                <div>
                    <h1>DGP Admin Dashboard</h1>

                    <p>
                        Welcome, <strong>{user?.name}</strong>
                    </p>

                    <p>
                        Role: <strong>{user?.role}</strong>
                    </p>
                </div>

                <button onClick={logout}>
                    Logout
                </button>
            </div>

            <hr />

            <h2>Administration</h2>

            <p>
                Business, district and user management
                will be added here next.
            </p>
        </div>
    );
}
