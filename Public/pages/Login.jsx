import React, { useState, useEffect } from "react";
import { useAuth } from "../auth/AuthContext";

export default function Login() {
    const { login } = useAuth();

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [showPassword, setShowPassword] = useState(false);

    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // Modal state for "forgot" and "register"
    const [modalType, setModalType] = useState(null); // 'forgot' | 'register' | null
    const [modalEmail, setModalEmail] = useState("");
    const [modalNotice, setModalNotice] = useState("");

    // Admin Register state (DGP, IGP, DIGP only)
    const [regName, setRegName] = useState("");
    const [regDesignation, setRegDesignation] = useState("DGP");
    const [regEmail, setRegEmail] = useState("");
    const [regPhone, setRegPhone] = useState("");
    const [regPassword, setRegPassword] = useState("");
    const [regConfirmPassword, setRegConfirmPassword] = useState("");
    const [showRegPassword, setShowRegPassword] = useState(false);
    const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);
    const [regError, setRegError] = useState("");
    const [regSubmitting, setRegSubmitting] = useState(false);

    // Designation counts & quota limits (DGP: 1, IGP: 3, DIGP: 3)
    const [desigCounts, setDesigCounts] = useState({ DGP: 0, IGP: 0, DIGP: 0 });
    const [desigLimits, setDesigLimits] = useState({ DGP: 1, IGP: 3, DIGP: 3 });
    const [loadingCounts, setLoadingCounts] = useState(false);

    async function handleOpenRegister() {
        closeModal();
        setModalType("register");
        try {
            setLoadingCounts(true);
            const res = await fetch("/api/auth/designation-counts");
            const data = await res.json();
            if (data.success && data.counts && data.limits) {
                setDesigCounts(data.counts);
                setDesigLimits(data.limits);

                const dgpFull = (data.counts.DGP ?? data.counts.DG ?? 0) >= (data.limits.DGP ?? data.limits.DG ?? 1);
                const igpFull = (data.counts.IGP ?? data.counts.IG ?? 0) >= (data.limits.IGP ?? data.limits.IG ?? 3);
                const digpFull = (data.counts.DIGP ?? data.counts.DIG ?? 0) >= (data.limits.DIGP ?? data.limits.DIG ?? 3);

                if (dgpFull && !igpFull) setRegDesignation("IGP");
                else if (dgpFull && igpFull && !digpFull) setRegDesignation("DIGP");
                else if (!dgpFull) setRegDesignation("DGP");
            }
        } catch (e) {
            console.error("Failed to load designation counts", e);
        } finally {
            setLoadingCounts(false);
        }
    }

    async function handleSubmit(event) {
        event.preventDefault();

        setError("");

        if (!email.trim() || !password) {
            setError("Please enter email and password.");
            return;
        }

        try {
            setSubmitting(true);

            const response = await fetch("/api/auth/login", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    email: email.trim(),
                    password
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                throw new Error(
                    data.message || "Login failed"
                );
            }

            login(data);

        } catch (err) {
            setError(err.message || "Unable to login.");
        } finally {
            setSubmitting(false);
        }
    }

    const [forgotError, setForgotError] = useState("");
    const [forgotSubmitting, setForgotSubmitting] = useState(false);
    const [sentEmailSuccess, setSentEmailSuccess] = useState(false);
    const [resetToken, setResetToken] = useState(null);
    const [newPassword, setNewPassword] = useState("");
    const [confirmNewPassword, setConfirmNewPassword] = useState("");
    const [loginNotice, setLoginNotice] = useState("");

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const tokenFromUrl = params.get("resetToken");
        if (tokenFromUrl) {
            setResetToken(tokenFromUrl);
            setModalType("reset_token_form");
        }
    }, []);

    async function handleForgotSubmit(e) {
        e.preventDefault();
        setForgotError("");
        setModalNotice("");
        setSentEmailSuccess(false);

        if (!modalEmail.trim()) {
            setForgotError("Please enter your registered email address.");
            return;
        }

        try {
            setForgotSubmitting(true);
            const res = await fetch("/api/auth/forgot-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ email: modalEmail.trim() })
            });

            const data = await res.json();

            if (!res.ok || !data.success) {
                setForgotError(data.message || "Failed to process request.");
                return;
            }

            setResetToken(data.token || null);
            setModalNotice(`Password reset link sent to ${modalEmail.trim()}! Please check your registered email inbox / spam folder.`);
            setSentEmailSuccess(true);

        } catch (err) {
            setForgotError("Error connecting to server. Please try again.");
        } finally {
            setForgotSubmitting(false);
        }
    }

    async function handleResetPasswordSubmit(e) {
        e.preventDefault();
        setForgotError("");

        if (!newPassword || newPassword.length < 8) {
            setForgotError("New password must be minimum 8 characters long.");
            return;
        }

        if (newPassword !== confirmNewPassword) {
            setForgotError("Passwords do not match.");
            return;
        }

        try {
            setForgotSubmitting(true);
            const res = await fetch("/api/auth/reset-password", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ token: resetToken, newPassword })
            });

            const data = await res.json();

            if (!res.ok || !data.success) {
                setForgotError(data.message || "Failed to reset password.");
                return;
            }

            // Remove resetToken from URL
            window.history.replaceState({}, document.title, window.location.pathname);
            setLoginNotice("✓ Password reset successful! Please sign in with your new password.");
            setPassword(newPassword); // Auto-fill for convenience
            closeModal();

        } catch (err) {
            setForgotError("Error connecting to server. Please try again.");
        } finally {
            setForgotSubmitting(false);
        }
    }

    async function handleRegisterSubmit(e) {
        e.preventDefault();
        setRegError("");

        if (!regName.trim() || !regEmail.trim() || !regPhone.trim() || !regPassword) {
            setRegError("Please fill in all required fields.");
            return;
        }

        if (!["DGP", "IGP", "DIGP", "DG", "IG", "DIG"].includes(regDesignation)) {
            setRegError("Please select a valid Designation (DGP, IGP, or DIGP).");
            return;
        }

        if (regPassword.length < 8) {
            setRegError("Password must be minimum 8 characters long.");
            return;
        }

        if (regPassword !== regConfirmPassword) {
            setRegError("Passwords do not match.");
            return;
        }

        // Check Quotas or server attempt
        const maxLimit = desigLimits[regDesignation] || (regDesignation === "DGP" ? desigLimits.DG : regDesignation === "IGP" ? desigLimits.IG : desigLimits.DIG) || 0;
        const currentCount = desigCounts[regDesignation] || (regDesignation === "DGP" ? desigCounts.DG : regDesignation === "IGP" ? desigCounts.IG : desigCounts.DIG) || 0;
        if (currentCount >= maxLimit) {
            setModalType("unable_register");
            return;
        }

        try {
            setRegSubmitting(true);

            const response = await fetch("/api/auth/register-admin", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    name: regName.trim(),
                    email: regEmail.trim(),
                    phone: regPhone.trim(),
                    designation: regDesignation,
                    password: regPassword
                })
            });

            const data = await response.json();

            if (!response.ok || !data.success) {
                setModalType("unable_register");
                return;
            }

            // Successfully registered & signed token returned
            login(data);

        } catch (err) {
            setModalType("unable_register");
        } finally {
            setRegSubmitting(false);
        }
    }

    function closeModal() {
        setModalType(null);
        setModalEmail("");
        setRegName("");
        setRegDesignation("DGP");
        setRegEmail("");
        setRegPhone("");
        setRegPassword("");
        setRegConfirmPassword("");
        setRegError("");
        setModalNotice("");
        setForgotError("");
        setResetToken(null);
        setNewPassword("");
        setConfirmNewPassword("");
        setSentEmailSuccess(false);

        if (window.location.search) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }

    const dgpFull = (desigCounts.DGP ?? desigCounts.DG ?? 0) >= (desigLimits.DGP ?? desigLimits.DG ?? 1);
    const igpFull = (desigCounts.IGP ?? desigCounts.IG ?? 0) >= (desigLimits.IGP ?? desigLimits.IG ?? 3);
    const digpFull = (desigCounts.DIGP ?? desigCounts.DIG ?? 0) >= (desigLimits.DIGP ?? desigLimits.DIG ?? 3);
    const allSlotsFull = dgpFull && igpFull && digpFull;

    return (
        <div
            style={{
                minHeight: "100vh",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                background: "#f5f7fb",
                padding: "20px"
            }}
        >
            <div
                style={{
                    width: "100%",
                    maxWidth: "420px",
                    background: "#ffffff",
                    padding: "36px",
                    borderRadius: "14px",
                    boxShadow: "0 8px 30px rgba(0,0,0,0.08)"
                }}
            >
                <div style={{ marginBottom: "28px" }}>
                    <h1
                        style={{
                            margin: 0,
                            fontSize: "28px"
                        }}
                    >
                        APP Finance Dashboard
                    </h1>

                    <p
                        style={{
                            marginTop: "8px",
                            color: "#667085"
                        }}
                    >
                        Sign in to continue
                    </p>
                </div>

                <form onSubmit={handleSubmit}>
                    <label
                        htmlFor="email"
                        style={{
                            display: "block",
                            marginBottom: "7px",
                            fontWeight: 600
                        }}
                    >
                        Email
                    </label>

                    <input
                        id="email"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="Enter your email"
                        autoComplete="email"
                        style={{
                            width: "100%",
                            boxSizing: "border-box",
                            padding: "12px",
                            border: "1px solid #d0d5dd",
                            borderRadius: "8px",
                            marginBottom: "18px",
                            fontSize: "15px"
                        }}
                    />

                    <label
                        htmlFor="password"
                        style={{
                            display: "block",
                            marginBottom: "7px",
                            fontWeight: 600
                        }}
                    >
                        Password
                    </label>

                    <div style={{ position: "relative", width: "100%" }}>
                        <input
                            id="password"
                            type={showPassword ? "text" : "password"}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            autoComplete="current-password"
                            style={{
                                width: "100%",
                                boxSizing: "border-box",
                                padding: "12px 42px 12px 12px",
                                border: "1px solid #d0d5dd",
                                borderRadius: "8px",
                                fontSize: "15px"
                            }}
                        />
                        <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            aria-label={showPassword ? "Hide password" : "Show password"}
                            style={{
                                position: "absolute",
                                right: "12px",
                                top: "50%",
                                transform: "translateY(-50%)",
                                background: "none",
                                border: "none",
                                padding: "4px",
                                cursor: "pointer",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "#6b7280"
                            }}
                        >
                            {showPassword ? (
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                    <line x1="1" y1="1" x2="23" y2="23" />
                                </svg>
                            ) : (
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                    <circle cx="12" cy="12" r="3" />
                                </svg>
                            )}
                        </button>
                    </div>

                    {/* Forgot Password & Register options directly down to password text box */}
                    <div
                        style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            marginTop: "10px",
                            marginBottom: "20px"
                        }}
                    >
                        <button
                            type="button"
                            onClick={handleOpenRegister}
                            style={{
                                background: "none",
                                border: "none",
                                color: "#2563eb",
                                fontWeight: 600,
                                cursor: "pointer",
                                padding: 0,
                                fontSize: "14px"
                            }}
                        >
                            Register
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                closeModal();
                                setModalType("forgot");
                            }}
                            style={{
                                background: "none",
                                border: "none",
                                color: "#2563eb",
                                fontWeight: 600,
                                cursor: "pointer",
                                padding: 0,
                                fontSize: "14px"
                            }}
                        >
                            Forgot password?
                        </button>
                    </div>

                    {error && (
                        <div
                            style={{
                                marginBottom: "16px",
                                padding: "10px 12px",
                                borderRadius: "8px",
                                background: "#fff1f0",
                                color: "#b42318",
                                fontSize: "14px"
                            }}
                        >
                            {error}
                        </div>
                    )}

                    <button
                        type="submit"
                        disabled={submitting}
                        style={{
                            width: "100%",
                            padding: "13px",
                            border: "none",
                            borderRadius: "8px",
                            background: "#111827",
                            color: "#ffffff",
                            fontSize: "15px",
                            fontWeight: 600,
                            cursor: submitting
                                ? "not-allowed"
                                : "pointer",
                            opacity: submitting ? 0.7 : 1
                        }}
                    >
                        {submitting ? "Signing in..." : "Sign In"}
                    </button>
                </form>
            </div>

            {/* Unable to Register Popup Modal */}
            {modalType === "unable_register" && (
                <div
                    style={{
                        position: "fixed",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: "rgba(0,0,0,0.5)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 1000,
                        padding: "20px"
                    }}
                >
                    <div
                        style={{
                            background: "#ffffff",
                            borderRadius: "14px",
                            padding: "28px",
                            maxWidth: "380px",
                            width: "100%",
                            boxShadow: "0 20px 25px -5px rgba(0,0,0,0.15)",
                            textAlign: "center"
                        }}
                    >
                        <div
                            style={{
                                width: "48px",
                                height: "48px",
                                borderRadius: "50%",
                                background: "#fee2e2",
                                color: "#dc2626",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                fontSize: "24px",
                                margin: "0 auto 16px auto"
                            }}
                        >
                            ⚠️
                        </div>

                        <h3 style={{ margin: "0 0 10px 0", fontSize: "20px", fontWeight: 700, color: "#111827" }}>
                            Unable to Register
                        </h3>

                        <p style={{ margin: "0 0 24px 0", color: "#4b5563", fontSize: "14px", lineHeight: "1.5" }}>
                            Unable to register.
                        </p>

                        <button
                            onClick={closeModal}
                            style={{
                                width: "100%",
                                padding: "11px",
                                borderRadius: "8px",
                                background: "#111827",
                                color: "#ffffff",
                                fontWeight: 600,
                                border: "none",
                                cursor: "pointer",
                                fontSize: "14px"
                            }}
                        >
                            OK
                        </button>
                    </div>
                </div>
            )}

            {/* Modal Dialog for Forgot Password, Reset Token Form, or Admin Register */}
            {(modalType === "forgot" || modalType === "reset_token_form" || modalType === "register") && (
                <div
                    style={{
                        position: "fixed",
                        top: 0,
                        left: 0,
                        right: 0,
                        bottom: 0,
                        backgroundColor: "rgba(0,0,0,0.5)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        zIndex: 1000,
                        padding: "20px"
                    }}
                >
                    <div
                        style={{
                            background: "#ffffff",
                            borderRadius: "14px",
                            padding: "28px",
                            maxWidth: "440px",
                            width: "100%",
                            boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1)",
                            maxHeight: "90vh",
                            overflowY: "auto"
                        }}
                    >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
                            <h3 style={{ margin: 0, fontSize: "20px", fontWeight: 700, color: "#111827" }}>
                                {modalType === "reset_token_form" ? "Set New Password" : modalType === "forgot" ? "Reset Password" : "Admin Registration"}
                            </h3>
                            <button
                                onClick={closeModal}
                                style={{ background: "none", border: "none", fontSize: "20px", cursor: "pointer", color: "#6b7280" }}
                            >
                                ✕
                            </button>
                        </div>

                        {modalType === "reset_token_form" ? (
                            <form onSubmit={handleResetPasswordSubmit}>
                                <p style={{ color: "#4b5563", fontSize: "14px", marginTop: 0, marginBottom: "16px" }}>
                                    Enter your new password below for account <strong>{modalEmail || "recovery"}</strong>.
                                </p>

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    New Password * <span style={{ color: "#6b7280", fontWeight: 400 }}>(minimum 8 characters)</span>
                                </label>
                                <div style={{ position: "relative", width: "100%", marginBottom: "14px" }}>
                                    <input
                                        type={showNewPassword ? "text" : "password"}
                                        placeholder="Enter new password (min 8 chars)"
                                        value={newPassword}
                                        onChange={(e) => setNewPassword(e.target.value)}
                                        style={{
                                            width: "100%",
                                            boxSizing: "border-box",
                                            padding: "11px 40px 11px 12px",
                                            border: "1px solid #d0d5dd",
                                            borderRadius: "8px",
                                            fontSize: "14px"
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowNewPassword(!showNewPassword)}
                                        aria-label={showNewPassword ? "Hide password" : "Show password"}
                                        style={{
                                            position: "absolute",
                                            right: "12px",
                                            top: "50%",
                                            transform: "translateY(-50%)",
                                            background: "none",
                                            border: "none",
                                            padding: "4px",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            color: "#6b7280"
                                        }}
                                    >
                                        {showNewPassword ? (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                                <line x1="1" y1="1" x2="23" y2="23" />
                                            </svg>
                                        ) : (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        )}
                                    </button>
                                </div>

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Confirm New Password *
                                </label>
                                <div style={{ position: "relative", width: "100%", marginBottom: "16px" }}>
                                    <input
                                        type={showConfirmNewPassword ? "text" : "password"}
                                        placeholder="Re-enter new password"
                                        value={confirmNewPassword}
                                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                                        style={{
                                            width: "100%",
                                            boxSizing: "border-box",
                                            padding: "11px 40px 11px 12px",
                                            border: "1px solid #d0d5dd",
                                            borderRadius: "8px",
                                            fontSize: "14px"
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowConfirmNewPassword(!showConfirmNewPassword)}
                                        aria-label={showConfirmNewPassword ? "Hide password" : "Show password"}
                                        style={{
                                            position: "absolute",
                                            right: "12px",
                                            top: "50%",
                                            transform: "translateY(-50%)",
                                            background: "none",
                                            border: "none",
                                            padding: "4px",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            color: "#6b7280"
                                        }}
                                    >
                                        {showConfirmNewPassword ? (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                                <line x1="1" y1="1" x2="23" y2="23" />
                                            </svg>
                                        ) : (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        )}
                                    </button>
                                </div>

                                {forgotError && (
                                    <div style={{ marginBottom: "14px", padding: "10px 12px", borderRadius: "8px", background: "#fff1f0", border: "1px solid #fca5a5", color: "#b42318", fontSize: "13px" }}>
                                        ⚠ {forgotError}
                                    </div>
                                )}

                                <div style={{ display: "flex", gap: "10px" }}>
                                    <button
                                        type="button"
                                        onClick={closeModal}
                                        style={{ flex: 1, padding: "11px", borderRadius: "8px", border: "1px solid #d0d5dd", background: "#ffffff", fontWeight: 600, cursor: "pointer" }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={forgotSubmitting}
                                        style={{ flex: 1, padding: "11px", borderRadius: "8px", background: "#111827", color: "#ffffff", fontWeight: 600, border: "none", cursor: forgotSubmitting ? "not-allowed" : "pointer" }}
                                    >
                                        {forgotSubmitting ? "Saving..." : "Save New Password"}
                                    </button>
                                </div>
                            </form>
                        ) : modalType === "forgot" ? (
                            <div>
                                {sentEmailSuccess ? (
                                    <div>
                                        <div
                                            style={{
                                                padding: "14px",
                                                borderRadius: "10px",
                                                background: "#ecfdf5",
                                                border: "1px solid #a7f3d0",
                                                color: "#065f46",
                                                fontSize: "14px",
                                                marginBottom: "18px",
                                                lineHeight: "1.5"
                                            }}
                                        >
                                            ✉ <strong>Password Reset Link Sent!</strong><br />
                                            A password reset link has been sent to <strong>{modalEmail}</strong>. Please check your email inbox to complete password reset.
                                        </div>

                                        {resetToken && (
                                            <div
                                                style={{
                                                    padding: "12px",
                                                    borderRadius: "8px",
                                                    background: "#f3f4f6",
                                                    border: "1px solid #e5e7eb",
                                                    fontSize: "12px",
                                                    color: "#374151",
                                                    marginBottom: "20px",
                                                    wordBreak: "break-all"
                                                }}
                                            >
                                                🔗 <strong>Reset Link (Click to open reset form):</strong><br />
                                                <a
                                                    href={`/?resetToken=${resetToken}`}
                                                    style={{ color: "#2563eb", fontWeight: 600 }}
                                                >
                                                    {window.location.origin}/?resetToken={resetToken}
                                                </a>
                                            </div>
                                        )}

                                        <button
                                            onClick={closeModal}
                                            style={{
                                                width: "100%",
                                                padding: "11px",
                                                borderRadius: "8px",
                                                background: "#111827",
                                                color: "#ffffff",
                                                fontWeight: 600,
                                                border: "none",
                                                cursor: "pointer"
                                            }}
                                        >
                                            Done
                                        </button>
                                    </div>
                                ) : (
                                    <form onSubmit={handleForgotSubmit}>
                                        <p style={{ color: "#4b5563", fontSize: "14px", marginTop: 0, marginBottom: "16px" }}>
                                            Enter your registered email address and we'll send password reset instructions.
                                        </p>
                                        <input
                                            type="email"
                                            placeholder="Enter your registered email"
                                            value={modalEmail}
                                            onChange={(e) => setModalEmail(e.target.value)}
                                            style={{
                                                width: "100%",
                                                boxSizing: "border-box",
                                                padding: "12px",
                                                border: "1px solid #d0d5dd",
                                                borderRadius: "8px",
                                                marginBottom: "16px",
                                                fontSize: "14px"
                                            }}
                                        />

                                        {forgotError && (
                                            <div style={{ marginBottom: "14px", padding: "10px 12px", borderRadius: "8px", background: "#fff1f0", border: "1px solid #fca5a5", color: "#b42318", fontSize: "13px" }}>
                                                ⚠ {forgotError}
                                            </div>
                                        )}

                                        <div style={{ display: "flex", gap: "10px" }}>
                                            <button
                                                type="button"
                                                onClick={closeModal}
                                                style={{
                                                    flex: 1,
                                                    padding: "10px",
                                                    borderRadius: "8px",
                                                    border: "1px solid #d0d5dd",
                                                    background: "#ffffff",
                                                    cursor: "pointer"
                                                }}
                                            >
                                                Cancel
                                            </button>
                                            <button
                                                type="submit"
                                                disabled={forgotSubmitting}
                                                style={{
                                                    flex: 1,
                                                    padding: "10px",
                                                    borderRadius: "8px",
                                                    background: "#111827",
                                                    color: "#ffffff",
                                                    fontWeight: 600,
                                                    border: "none",
                                                    cursor: forgotSubmitting ? "not-allowed" : "pointer",
                                                    opacity: forgotSubmitting ? 0.7 : 1
                                                }}
                                            >
                                                {forgotSubmitting ? "Sending..." : "Reset Password"}
                                            </button>
                                        </div>
                                    </form>
                                )}
                            </div>
                        ) : (
                            /* Admin Registration Form specifically for 7 officers (DG, IG, DIG) */
                            <form onSubmit={handleRegisterSubmit}>
                                <div
                                    style={{
                                        padding: "10px 12px",
                                        background: "#eff6ff",
                                        border: "1px solid #bfdbfe",
                                        borderRadius: "8px",
                                        marginBottom: "16px",
                                        fontSize: "13px",
                                        color: "#1e40af"
                                    }}
                                >
                                    🛡 <strong>Admin Access Only:</strong> Registration is restricted to <strong>DGP</strong>, <strong>IGP</strong>, and <strong>DIGP</strong> officers.
                                </div>

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Full Name *
                                </label>
                                <input
                                    type="text"
                                    placeholder="Enter your Full Name"
                                    value={regName}
                                    onChange={(e) => setRegName(e.target.value)}
                                    style={{
                                        width: "100%",
                                        boxSizing: "border-box",
                                        padding: "10px 12px",
                                        border: "1px solid #d0d5dd",
                                        borderRadius: "8px",
                                        marginBottom: "12px",
                                        fontSize: "14px"
                                    }}
                                />

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Designation / Rank *
                                </label>
                                <select
                                    value={regDesignation}
                                    onChange={(e) => setRegDesignation(e.target.value)}
                                    disabled={loadingCounts}
                                    style={{
                                        width: "100%",
                                        boxSizing: "border-box",
                                        padding: "10px 12px",
                                        border: "1px solid #d0d5dd",
                                        borderRadius: "8px",
                                        marginBottom: "12px",
                                        fontSize: "14px",
                                        background: "#ffffff"
                                    }}
                                >
                                    <option value="DGP">DGP - Director General of Police</option>
                                    <option value="IGP">IGP - Inspector General of Police</option>
                                    <option value="DIGP">DIGP - Deputy Inspector General of Police</option>
                                </select>

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Email Address *
                                </label>
                                <input
                                    type="email"
                                    placeholder="official@police.gov.in"
                                    value={regEmail}
                                    onChange={(e) => setRegEmail(e.target.value)}
                                    style={{
                                        width: "100%",
                                        boxSizing: "border-box",
                                        padding: "10px 12px",
                                        border: "1px solid #d0d5dd",
                                        borderRadius: "8px",
                                        marginBottom: "12px",
                                        fontSize: "14px"
                                    }}
                                />

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Phone Number *
                                </label>
                                <input
                                    type="tel"
                                    placeholder="Enter Mobile / Phone Number"
                                    value={regPhone}
                                    onChange={(e) => setRegPhone(e.target.value)}
                                    style={{
                                        width: "100%",
                                        boxSizing: "border-box",
                                        padding: "10px 12px",
                                        border: "1px solid #d0d5dd",
                                        borderRadius: "8px",
                                        marginBottom: "12px",
                                        fontSize: "14px"
                                    }}
                                />

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Password * <span style={{ color: "#6b7280", fontWeight: 400 }}>(minimum 8 characters)</span>
                                </label>
                                <div style={{ position: "relative", width: "100%", marginBottom: "12px" }}>
                                    <input
                                        type={showRegPassword ? "text" : "password"}
                                        placeholder="Minimum 8 characters"
                                        value={regPassword}
                                        onChange={(e) => setRegPassword(e.target.value)}
                                        style={{
                                            width: "100%",
                                            boxSizing: "border-box",
                                            padding: "10px 40px 10px 12px",
                                            border: "1px solid #d0d5dd",
                                            borderRadius: "8px",
                                            fontSize: "14px"
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowRegPassword(!showRegPassword)}
                                        aria-label={showRegPassword ? "Hide password" : "Show password"}
                                        style={{
                                            position: "absolute",
                                            right: "12px",
                                            top: "50%",
                                            transform: "translateY(-50%)",
                                            background: "none",
                                            border: "none",
                                            padding: "4px",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            color: "#6b7280"
                                        }}
                                    >
                                        {showRegPassword ? (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                                <line x1="1" y1="1" x2="23" y2="23" />
                                            </svg>
                                        ) : (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        )}
                                    </button>
                                </div>

                                <label style={{ display: "block", marginBottom: "5px", fontWeight: 600, fontSize: "13px" }}>
                                    Confirm Password *
                                </label>
                                <div style={{ position: "relative", width: "100%", marginBottom: "16px" }}>
                                    <input
                                        type={showRegConfirmPassword ? "text" : "password"}
                                        placeholder="Re-enter password"
                                        value={regConfirmPassword}
                                        onChange={(e) => setRegConfirmPassword(e.target.value)}
                                        style={{
                                            width: "100%",
                                            boxSizing: "border-box",
                                            padding: "10px 40px 10px 12px",
                                            border: "1px solid #d0d5dd",
                                            borderRadius: "8px",
                                            fontSize: "14px"
                                        }}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowRegConfirmPassword(!showRegConfirmPassword)}
                                        aria-label={showRegConfirmPassword ? "Hide password" : "Show password"}
                                        style={{
                                            position: "absolute",
                                            right: "12px",
                                            top: "50%",
                                            transform: "translateY(-50%)",
                                            background: "none",
                                            border: "none",
                                            padding: "4px",
                                            cursor: "pointer",
                                            display: "flex",
                                            alignItems: "center",
                                            justifyContent: "center",
                                            color: "#6b7280"
                                        }}
                                    >
                                        {showRegConfirmPassword ? (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
                                                <line x1="1" y1="1" x2="23" y2="23" />
                                            </svg>
                                        ) : (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                                                <circle cx="12" cy="12" r="3" />
                                            </svg>
                                        )}
                                    </button>
                                </div>

                                {regError && (
                                    <div
                                        style={{
                                            marginBottom: "14px",
                                            padding: "10px 12px",
                                            borderRadius: "8px",
                                            background: "#fff1f0",
                                            color: "#b42318",
                                            fontSize: "13px"
                                        }}
                                    >
                                        ⚠ {regError}
                                    </div>
                                )}

                                <div style={{ display: "flex", gap: "10px" }}>
                                    <button
                                        type="button"
                                        onClick={closeModal}
                                        style={{
                                            flex: 1,
                                            padding: "11px",
                                            borderRadius: "8px",
                                            border: "1px solid #d0d5dd",
                                            background: "#ffffff",
                                            fontWeight: 600,
                                            cursor: "pointer"
                                        }}
                                    >
                                        Cancel
                                    </button>
                                    <button
                                        type="submit"
                                        disabled={regSubmitting}
                                        style={{
                                            flex: 1,
                                            padding: "11px",
                                            borderRadius: "8px",
                                            background: "#111827",
                                            color: "#ffffff",
                                            fontWeight: 600,
                                            border: "none",
                                            cursor: regSubmitting ? "not-allowed" : "pointer",
                                            opacity: regSubmitting ? 0.7 : 1
                                        }}
                                    >
                                        {regSubmitting ? "Registering..." : "Register Admin"}
                                    </button>
                                </div>
                            </form>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
