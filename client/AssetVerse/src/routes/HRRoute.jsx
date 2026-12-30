import { Navigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthProvider";

const HRRoute = ({ children }) => {
    const { user, loading, profileLoading, dbUser, authError } = useAuth();

    if (loading || profileLoading) {
        return (
            <div className="flex justify-center items-center min-h-[50vh]">
                <span className="loading loading-bars loading-lg"></span>
            </div>
        );
    }

    if (user && !dbUser) {
        return (
            <div className="max-w-md mx-auto p-10 text-center">
                <h2 className="text-2xl font-bold text-error mb-3">Profile Sync Failed</h2>
                <p className="text-gray-500 mb-6">
                    {authError || "Could not load your account profile from the server."}
                </p>
                <button
                    onClick={() => window.location.reload()}
                    className="btn btn-primary text-white"
                >
                    Retry
                </button>
            </div>
        );
    }

    if (user && dbUser?.role === 'hr') {
        return children;
    }

    // Redirect to home or unauthorized page
    return <Navigate to="/" replace></Navigate>;
};

export default HRRoute;
