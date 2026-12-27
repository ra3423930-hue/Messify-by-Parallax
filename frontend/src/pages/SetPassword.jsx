import { useState } from "react";
import { useNavigate } from "react-router-dom";
import EmailCode from "../components/EmailCode";
import PasswordFields from "../components/PasswordFields";
import { Button, Card, Message } from "../components/ui";
import { useSubmit } from "../components/useSubmit";
import { emptyPassword, savePassword } from "../lib/password";

// For a forgotten password, and for staff logging in for the first time. The
// code is always asked for, even when someone is already logged in.
export default function SetPassword() {
  const [verified, setVerified] = useState(false);
  const [password, setPassword] = useState(emptyPassword);
  const { busy, error, submit } = useSubmit();
  const navigate = useNavigate();

  if (!verified) {
    return (
      <Card title="Set a password">
        <p>First, confirm your email with a code.</p>
        <EmailCode onVerified={() => setVerified(true)} />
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
        <PasswordFields value={password} onChange={setPassword} />
        <Message error={error} />
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Saving…" : "Save password"}</Button>
      </form>
    </Card>
  );
}
