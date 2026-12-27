import { useState } from "react";
import { supabase } from "../supabaseClient";
import { linkError } from "../lib/emailLink";
import { describeError } from "../lib/messages";
import { Button, Field, Message } from "./ui";
import { useSubmit } from "./useSubmit";

// Proves someone owns an email by sending a link. Opening the link logs them in
// and brings them to returnTo.
// newAccount: whether an email without a login may create one.
// checkEmail: returns an error message, or nothing if the email is fine.
export default function EmailLink({ returnTo, newAccount = false, checkEmail, hint }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState("");
  const { busy, error, submit } = useSubmit(linkError ? describeError({ code: linkError }) : "");

  async function send() {
    const address = email.trim().toLowerCase();
    const problem = checkEmail?.(address);
    if (problem) throw new Error(problem);
    const { error: failure } = await supabase.auth.signInWithOtp({
      email: address,
      options: { shouldCreateUser: newAccount, emailRedirectTo: window.location.origin + returnTo },
    });
    // otp_disabled: no login has this email. The next screen looks the same, so
    // it does not reveal who has an account.
    if (failure && failure.code !== "otp_disabled") throw new Error(describeError(failure));
    setSentTo(address);
  }

  if (sentTo) {
    return (
      <div className="space-y-4">
        <Message>
          {newAccount ? `We sent a link to ${sentTo}.` : `If ${sentTo} has an account, we sent it a link.`}
        </Message>
        <p>Open the link in that email to continue. It works once and expires soon. Check your spam folder too.</p>
        <Message error={error} />
        <div className="flex flex-wrap gap-2">
          <Button look="plain" disabled={busy} onClick={() => submit(send)}>Send a new link</Button>
          <Button look="plain" disabled={busy} onClick={() => setSentTo("")}>Use another email</Button>
        </div>
      </div>
    );
  }
  return (
    <form onSubmit={(event) => { event.preventDefault(); submit(send); }} className="space-y-4">
      <Field label="Email" type="email" autoComplete="email" required hint={hint}
        value={email} onChange={(e) => setEmail(e.target.value)} />
      <Message error={error} />
      <Button type="submit" disabled={busy} className="w-full">{busy ? "Sending…" : "Email me a link"}</Button>
    </form>
  );
}
