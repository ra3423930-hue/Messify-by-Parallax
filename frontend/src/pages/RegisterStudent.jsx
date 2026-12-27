import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import EmailLink from "../components/EmailLink";
import PasswordFields from "../components/PasswordFields";
import { AccountError, Button, Card, Loading, Message } from "../components/ui";
import { useSubmit } from "../components/useSubmit";
import { homeFor, isPecEmail } from "../lib/account";
import { api } from "../lib/api";
import { emptyPassword, savePassword } from "../lib/password";

const checkEmail = (email) => (isPecEmail(email) ? "" : "Use your @pec.edu.in email.");

export default function RegisterStudent() {
  const { loggedIn, loading, account, error: accountError, refresh } = useAuth();
  const [password, setPassword] = useState(emptyPassword);
  const { busy, error, submit, clearError } = useSubmit();

  if (loading) return <Loading />;
  if (accountError) return <AccountError />;
  if (!loggedIn) {
    return (
      <Card title="Student registration">
        <p>The mess admin must add you to the student list first.</p>
        <EmailLink returnTo="/register/student" newAccount checkEmail={checkEmail} hint="Your @pec.edu.in email" />
      </Card>
    );
  }
  if (account.status !== "unregistered" || !isPecEmail(account.email)) {
    return <Navigate to={homeFor(account)} replace />;
  }

  function register(event) {
    event.preventDefault();
    submit(async () => {
      await savePassword(password);
      await api("/api/auth/register-student", { method: "POST" });
      await refresh();
    });
  }

  return (
    <Card title="Choose a password">
      <p>Email confirmed: <strong>{account.email}</strong></p>
      <form onSubmit={register} className="space-y-4">
        <PasswordFields value={password} onChange={(next) => { setPassword(next); clearError(); }} />
        <Message error={error} />
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Registering…" : "Finish registration"}</Button>
      </form>
    </Card>
  );
}
