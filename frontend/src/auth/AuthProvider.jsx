import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabaseClient";
import { api } from "../lib/api";
import { linkToken } from "../lib/emailLink";
import { AuthContext } from "./useAuth";

export default function AuthProvider({ children }) {
  // undefined: not known yet, null: logged out
  const [userId, setUserId] = useState(supabase ? undefined : null);
  const [linkUserId, setLinkUserId] = useState(null); // who opened an email link
  const [result, setResult] = useState({});

  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      setUserId(session?.user.id ?? null);
      if (linkToken && session?.access_token === linkToken) setLinkUserId(session.user.id);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  // Asks the backend for the role and status of the logged-in person.
  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setResult({ userId, account: await api("/api/me") });
    } catch (error) {
      if (error.status === 401) await supabase.auth.signOut({ scope: "local" });
      setResult({ userId, error: error.message });
    }
  }, [userId]);

  useEffect(() => {
    async function load() {
      await refresh();
    }
    load();
  }, [refresh]);

  // A result for an earlier login is never shown for the current one.
  const known = Boolean(userId) && result.userId === userId;
  const value = {
    loggedIn: Boolean(userId),
    emailConfirmed: Boolean(userId) && linkUserId === userId,
    loading: userId === undefined || (Boolean(userId) && !known),
    userId,
    account: known ? result.account ?? null : null,
    error: known ? result.error ?? "" : "",
    refresh,
    logOut: () => supabase.auth.signOut({ scope: "local" }),
  };
  return <AuthContext value={value}>{children}</AuthContext>;
}
