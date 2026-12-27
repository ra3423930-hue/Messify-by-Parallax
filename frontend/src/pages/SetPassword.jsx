import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import EmailLink from "../components/EmailLink";
import PasswordFields from "../components/PasswordFields";
import { Button, Card, Loading, Message } from "../components/ui";
import { useSubmit } from "../components/useSubmit";
import { emptyPassword, savePassword } from "../lib/password";

// For a forgotten password, and for staff logging in for the first time. The
// email link is always needed, even when someone is already logged in.
export default function SetPassword() {
  const { loading, emailConfirmed } = useAuth();
  const [password, setPassword] = useState(emptyPassword);
  const { busy, error, submit, clearError } = useSubmit();
  const navigate = useNavigate();

  if (loading) return <Loading />;
  if (!emailConfirmed) {
    return (
      <Card title="Set a password">
        <p>First, confirm your email with a link.</p>
        <EmailLink returnTo="/set-password" />
      </Card>
    );
  }

  function save(event) {
    event.preventDefault();
    submit(async () => {
      await savePassword(password);
      navigate("/login", { replace: true }); // opens the right page for the role
    });
  }

  return (
    <Card title="Set a password">
      <form onSubmit={save} className="space-y-4">
        <PasswordFields value={password} onChange={(next) => { setPassword(next); clearError(); }} />
        <Message error={error} />
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Saving…" : "Save password"}</Button>
      </form>
    </Card>
  );
}
