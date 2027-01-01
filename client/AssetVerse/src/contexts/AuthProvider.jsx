import { createContext, useEffect, useState, useContext, useRef, useCallback } from "react";
import {
    createUserWithEmailAndPassword,
    getAuth,
    onAuthStateChanged,
    signInWithEmailAndPassword,
    signOut,
    updateProfile
} from "firebase/auth";
import app from "../firebase/firebase.init";
import axios from "axios";

export const AuthContext = createContext(null);
const auth = getAuth(app);

// Custom Hook for easier usage
export const useAuth = () => {
    return useContext(AuthContext);
};

const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [loading, setLoading] = useState(true);
    const [profileLoading, setProfileLoading] = useState(false);
    const [authError, setAuthError] = useState(null);
    const [dbUser, setDbUser] = useState(null); // The MongoDB user profile
    const isRegisteringRef = useRef(false);

    // API URL from env (ensure Vite exposes it)
    const API_URL = import.meta.env.VITE_API_URL || "http://localhost:5000";

    const syncUserSession = useCallback(async (firebaseUser) => {
        setProfileLoading(true);
        setAuthError(null);
        try {
            const idToken = await firebaseUser.getIdToken();
            const tokenRes = await axios.post(`${API_URL}/jwt`, { token: idToken });
            localStorage.setItem("access-token", tokenRes.data.token);

            const profileRes = await axios.get(`${API_URL}/api/users/profile`, {
                headers: { Authorization: `Bearer ${tokenRes.data.token}` }
            });
            setDbUser(profileRes.data || null);
            if (!profileRes.data) {
                setAuthError("User profile not found in database.");
            }
        } catch (err) {
            console.error("Auth Sync Failed", err);
            localStorage.removeItem("access-token");
            setDbUser(null);
            setAuthError(err.response?.data?.message || "Failed to sync user profile with server.");
        } finally {
            setProfileLoading(false);
        }
    }, [API_URL]);

    const createUser = async (email, password, name, photoURL, extraData) => {
        setLoading(true);
        setAuthError(null);
        isRegisteringRef.current = true;
        try {
            // 1. Firebase Create
            const result = await createUserWithEmailAndPassword(auth, email, password);
            const idToken = await result.user.getIdToken();

            // 2. MongoDB Create BEFORE syncing JWT & profile (authenticated with Firebase token)
            await axios.post(
                `${API_URL}/users`,
                {
                    name: name || "User",
                    photoURL: photoURL || "",
                    role: extraData?.role || "employee",
                    ...extraData,
                    email: result.user.email
                },
                {
                    headers: { Authorization: `Bearer ${idToken}` }
                }
            );

            // 3. Update Firebase Profile
            await updateProfile(result.user, {
                displayName: name,
                photoURL: photoURL
            });

            // 4. Sync JWT and MongoDB profile now that the DB record exists
            await syncUserSession(result.user);
            setUser(result.user);

            return result;
        } catch (err) {
            console.error("Registration Failed:", err);
            setAuthError(err.response?.data?.message || err.message || "Registration failed.");
            throw err;
        } finally {
            isRegisteringRef.current = false;
            setLoading(false);
        }
    };

    const loginUser = async (email, password) => {
        setLoading(true);
        setAuthError(null);
        try {
            return await signInWithEmailAndPassword(auth, email, password);
        } catch (err) {
            setLoading(false);
            throw err;
        }
    };

    const logoutUser = useCallback(async () => {
        setLoading(true);
        setAuthError(null);
        try {
            localStorage.removeItem("access-token");
            setDbUser(null);
            return await signOut(auth);
        } finally {
            setLoading(false);
        }
    }, []);

    const refreshProfile = useCallback(async () => {
        if (!user) return;
        setProfileLoading(true);
        setAuthError(null);
        try {
            const token = localStorage.getItem("access-token");
            const profileRes = await axios.get(`${API_URL}/api/users/profile`, {
                headers: { Authorization: `Bearer ${token}` }
            });
            setDbUser(profileRes.data || null);
        } catch (err) {
            console.error("Profile Refresh Failed", err);
            setAuthError(err.response?.data?.message || "Profile refresh failed.");
        } finally {
            setProfileLoading(false);
        }
    }, [API_URL, user]);

    useEffect(() => {
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            setUser(currentUser);

            if (currentUser) {
                if (!isRegisteringRef.current) {
                    await syncUserSession(currentUser);
                }
            } else {
                localStorage.removeItem("access-token");
                setDbUser(null);
                setAuthError(null);
            }

            setLoading(false);
        });

        return () => unsubscribe();
    }, [syncUserSession]);

    const authInfo = {
        user,
        dbUser, // Expose the DB profile (role, affiliation)
        loading,
        profileLoading,
        authError,
        createUser,
        loginUser,
        logoutUser,
        refreshProfile
    };

    return (
        <AuthContext.Provider value={authInfo}>
            {children}
        </AuthContext.Provider>
    );
};

export default AuthProvider;
