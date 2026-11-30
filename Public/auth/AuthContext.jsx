import React, { createContext, useContext, useEffect, useState, useRef } from "react";

const AuthContext = createContext(null);

const TOKEN_KEY = "dgp_auth_token";
const USER_KEY = "dgp_auth_user";
const INACTIVITY_TIMEOUT_MS = 20 * 60 * 1000; // 20 minutes of inactivity

export function AuthProvider({ children }) {
    const [token, setToken] = useState(
        () => localStorage.getItem(TOKEN_KEY)
    );

    const [user, setUser] = useState(() => {
        try {
            const saved = localStorage.getItem(USER_KEY);
            return saved ? JSON.parse(saved) : null;
        } catch {
            return null;
        }
    });

    const [loading, setLoading] = useState(false);
    const timeoutRef = useRef(null);

    function login(data) {
        localStorage.setItem(TOKEN_KEY, data.token);
        localStorage.setItem(USER_KEY, JSON.stringify(data.user));

        setToken(data.token);
        setUser(data.user);

        if (window.location.search) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }

    function logout() {
        if (timeoutRef.current) {
            clearTimeout(timeoutRef.current);
        }
        localStorage.removeItem(TOKEN_KEY);
        localStorage.removeItem(USER_KEY);

        setToken(null);
        setUser(null);

        if (window.location.search) {
            window.history.replaceState({}, document.title, window.location.pathname);
        }
    }

    // Auto Logout after 20 minutes of inactivity
    useEffect(() => {
        if (!token || !user) return;

        function resetTimer() {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
            timeoutRef.current = setTimeout(() => {
                console.warn("🔒 Session expired due to 20 minutes of inactivity.");
                alert("Session expired due to 20 minutes of inactivity. Please sign in again.");
                logout();
            }, INACTIVITY_TIMEOUT_MS);
        }

        // Initialize 20-min timer on login
        resetTimer();

        // Listen for user interaction events across the browser
        const events = ["mousemove", "keydown", "click", "scroll", "touchstart"];
        
        let lastReset = Date.now();
        function handleUserActivity() {
            const now = Date.now();
            // Throttle timer resets to at most once every 3 seconds to preserve performance
            if (now - lastReset > 3000) {
                lastReset = now;
                resetTimer();
            }
        }

        events.forEach(event => window.addEventListener(event, handleUserActivity, { passive: true }));

        return () => {
            if (timeoutRef.current) {
                clearTimeout(timeoutRef.current);
            }
            events.forEach(event => window.removeEventListener(event, handleUserActivity));
        };
    }, [token, user]);

    const value = {
        token,
        user,
        loading,
        isAuthenticated: Boolean(token && user),
        login,
        logout
    };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error(
            "useAuth must be used inside AuthProvider"
        );
    }

    return context;
}
