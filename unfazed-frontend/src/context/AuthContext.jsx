import {
    useEffect,
    useMemo,
    useState
} from "react";
import AuthContext from "./AuthContextStore";
import {
    getAuthState,
    restoreSession,
    subscribeAuthState
} from "../services/authSession";

function AuthProvider({ children }) {
    const [sessions, setSessions] = useState(getAuthState);

    useEffect(() => {
        const unsubscribe = subscribeAuthState(setSessions);
        Promise.all([
            restoreSession("therapist"),
            restoreSession("client")
        ]);
        return unsubscribe;
    }, []);

    const value = useMemo(() => ({ sessions }), [sessions]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export { AuthProvider };
