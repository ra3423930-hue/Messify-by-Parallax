import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../auth/useAuth";
import EmailLink from "../components/EmailLink";
import PasswordFields from "../components/PasswordFields";
import { AccountError, Button, Card, Field, Loading, Message } from "../components/ui";
import { useSubmit } from "../components/useSubmit";
import { homeFor, isPecEmail } from "../lib/account";
import { api } from "../lib/api";
import { emptyPassword, savePassword } from "../lib/password";

const checkEmail = (email) =>
  isPecEmail(email) ? "Use your NGO's own email, not a @pec.edu.in email." : "";

export default function RegisterNgo() {
  const { loggedIn, loading, account, error: accountError, refresh } = useAuth();
  const [details, setDetails] = useState({
    name: "", registration_no: "", address: "", contact_name: "", phone: "",
  });
  const [password, setPassword] = useState(emptyPassword);
  const { busy, error, submit, clearError } = useSubmit();

  if (loading) return <Loading />;
  if (accountError) return <AccountError />;
  if (!loggedIn) {
    return (
      <Card title="NGO registration">
        <p>After you register, the mess admin reviews your details before you can receive food.</p>
        <EmailLink returnTo="/register/ngo" newAccount checkEmail={checkEmail} hint="Your organisation's email" />
      </Card>
    );
  }
  if (account.status !== "unregistered" || isPecEmail(account.email)) {
    return <Navigate to={homeFor(account)} replace />;
  }

  function register(event) {
    event.preventDefault();
    submit(async () => {
      await savePassword(password);
      await api("/api/auth/register-ngo", { method: "POST", body: details });
      await refresh();
    });
  }
  const field = (name) => ({
    value: details[name], required: true,
    onChange: (event) => setDetails({ ...details, [name]: event.target.value }),
  });

  return (
    <Card title="NGO details">
      <p>Email confirmed: <strong>{account.email}</strong></p>
      <form onSubmit={register} className="space-y-4">
        <Field label="Organisation name" maxLength={200} autoComplete="organization" {...field("name")} />
        <Field label="Registration number" maxLength={100} {...field("registration_no")} />
        <Field label="Address" maxLength={500} autoComplete="street-address" {...field("address")} />
        <Field label="Contact person" maxLength={200} autoComplete="name" {...field("contact_name")} />
        <Field label="Phone number" type="tel" maxLength={18} autoComplete="tel" {...field("phone")} />
        <PasswordFields value={password} onChange={(next) => { setPassword(next); clearError(); }} />
        <Message error={error} />
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Sending…" : "Send for approval"}</Button>
      </form>
    </Card>
  );
}
