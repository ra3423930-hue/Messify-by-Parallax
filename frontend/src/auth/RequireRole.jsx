import { Navigate, Outlet } from "react-router-dom";
import { homeFor } from "../lib/account";
import { AccountError, Card, Loading } from "../components/ui";
import { useAuth } from "./useAuth";

// Hides pages from other roles. This is only for convenience: the backend and
// database check every request themselves.
export default function RequireRole({ role }) {
  const { loggedIn, loading, account, error } = useAuth();

  if (loading) return <Loading />;
  if (!loggedIn) return <Navigate to="/login" replace />;
  if (error) return <AccountError />;
  if (account.status === "unregistered" || account.role !== role) {
    return <Navigate to={homeFor(account)} replace />;
  }
  if (account.status === "deactivated") {
    return (
      <Card title="Account deactivated">
        <p>Your account is not active. Please contact the mess admin.</p>
      </Card>
    );
  }
  return <Outlet />;
}
