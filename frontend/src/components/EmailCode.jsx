import { useState } from "react";
import { supabase } from "../supabaseClient";
import { describeError } from "../lib/messages";
import { Button, Field, Message } from "./ui";
import { useSubmit } from "./useSubmit";

// Proves someone owns an email: sends a code, then checks it. A correct code
// logs the person in.
// newAccount: whether an email without a login may create one.
// checkEmail: returns an error message, or nothing if the email is fine.
export default function EmailCode({ newAccount = false, checkEmail, hint, onVerified }) {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState("");
  const { busy, error, submit } = useSubmit();

  async function send() {
    const address = email.trim().toLowerCase();
    const problem = checkEmail?.(address);
    if (problem) throw new Error(problem);
    const { error: failure } = await supabase.auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: newAccount },
    });
    // otp_disabled: no login has this email. The next screen looks the same, so
    // it does not reveal who has an account.
    if (failure && failure.code !== "otp_disabled") throw new Error(describeError(failure));
    setCode("");
    setSentTo(address);
  }

  async function verify() {
    const { error: failure } = await supabase.auth.verifyOtp({
      email: sentTo, token: code.trim(), type: "email",
    });
    if (failure) throw new Error(describeError(failure));
    onVerified?.();
  }

  const run = (action) => (event) => {
    event.preventDefault();
    submit(action);
  };

  if (!sentTo) {
    return (
      <form onSubmit={run(send)} className="space-y-4">
        <Field label="Email" type="email" autoComplete="email" required hint={hint}
          value={email} onChange={(e) => setEmail(e.target.value)} />
        <Message error={error} />
        <Button type="submit" disabled={busy} className="w-full">{busy ? "Sending…" : "Email me a code"}</Button>
      </form>
    );
  }
  return (
    <form onSubmit={run(verify)} className="space-y-4">
      <Message>
        {newAccount ? `We sent a code to ${sentTo}.` : `If ${sentTo} has an account, we sent it a code.`} Check
        your spam folder too.
      </Message>
      <Field label="Code from the email" inputMode="numeric" autoComplete="one-time-code" required
        pattern="\s*[0-9]{6,10}\s*" title="The code has at least 6 digits"
        value={code} onChange={(e) => setCode(e.target.value)} />
      <Message error={error} />
      <Button type="submit" disabled={busy} className="w-full">{busy ? "Checking…" : "Continue"}</Button>
      <div className="flex flex-wrap gap-2">
        <Button look="plain" disabled={busy} onClick={() => submit(send)}>Send a new code</Button>
        <Button look="plain" disabled={busy} onClick={() => setSentTo("")}>Use another email</Button>
      </div>
    </form>
  );
}
