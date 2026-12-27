import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { useAuth } from "../auth/useAuth";
import { homeFor } from "../lib/account";
import { linkError } from "../lib/emailLink";
import { describeError } from "../lib/messages";
import EmailLink from "../components/EmailLink";
import { AccountError, Button, Card, Field, Loading, Message } from "../components/ui";
import { useSubmit } from "../components/useSubmit";

const link = "font-medium text-emerald-800 underline";

export default function Login() {
  const { loggedIn, loading, account, error: accountError } = useAuth();
  const [useLink, setUseLink] = useState(Boolean(linkError));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, submit } = useSubmit();

  if (loading) return <Loading />;
  if (accountError) return <AccountError />;
  if (loggedIn) return <Navigate to={homeFor(account)} replace />;

  function logIn(event) {
    event.preventDefault();
    submit(async () => {
      const { error: failure } = await supabase.auth.signInWithPassword({
        email: email.trim().toLowerCase(), password,
      });
      if (failure) throw new Error(describeError(failure));
    });
  }

  return (
    <Card title="Log in">
      {useLink ? <EmailLink returnTo="/login" /> : (
        <form onSubmit={logIn} className="space-y-4">
          <Field label="Email" type="email" autoComplete="email" required
            value={email} onChange={(e) => setEmail(e.target.value)} />
          <Field label="Password" type="password" autoComplete="current-password" required
            value={password} onChange={(e) => setPassword(e.target.value)} />
          <Message error={error} />
          <Button type="submit" disabled={busy} className="w-full">{busy ? "Logging in…" : "Log in"}</Button>
        </form>
      )}
      <Button look="plain" className="w-full" onClick={() => setUseLink(!useLink)}>
        {useLink ? "Use my password instead" : "Log in with an email link instead"}
      </Button>
      <ul className="space-y-2 border-t border-stone-200 pt-4 text-sm">
        <li>Forgot your password, or new staff? <Link className={link} to="/set-password">Set a password</Link></li>
        <li>New student? <Link className={link} to="/register/student">Register with your PEC email</Link></li>
        <li>NGO? <Link className={link} to="/register/ngo">Register your organisation</Link></li>
      </ul>
    </Card>
  );
}
