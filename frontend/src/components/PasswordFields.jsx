import { Field } from "./ui";

export default function PasswordFields({ value, onChange }) {
  const set = (name) => (event) => onChange({ ...value, [name]: event.target.value });
  return (
    <>
      <Field label="New password" type="password" autoComplete="new-password" minLength={8} required
        hint="At least 8 characters" value={value.password} onChange={set("password")} />
      <Field label="Repeat new password" type="password" autoComplete="new-password" required
        value={value.repeat} onChange={set("repeat")} />
    </>
  );
}
