import { useId } from "react";
import { useAuth } from "../auth/useAuth";

export function Card({ title, children, wide = false }) {
  const Heading = wide ? "h2" : "h1"; // wide cards sit below a page title
  return (
    <section className={`mx-auto w-full ${wide ? "" : "max-w-md"} rounded-xl border border-stone-200 bg-white p-6`}>
      <Heading className="mb-4 text-xl font-semibold text-stone-900">{title}</Heading>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function Field({ label, hint, ...input }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-stone-700">{label}</label>
      <input
        id={id}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-base focus:border-emerald-700 focus:outline-2 focus:outline-emerald-700 disabled:bg-stone-100"
        {...input}
      />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-stone-600">{hint}</p>}
    </div>
  );
}

const BUTTONS = {
  primary: "bg-emerald-700 text-white hover:bg-emerald-800",
  plain: "border border-stone-300 bg-white text-stone-800 hover:bg-stone-100",
  danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50",
};

export function Button({ look = "primary", type = "button", className = "", ...rest }) {
  return (
    <button
      type={type}
      className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 disabled:cursor-default disabled:opacity-60 ${BUTTONS[look]} ${className}`}
      {...rest}
    />
  );
}

export function Message({ error, children }) {
  if (!error && !children) return null;
  return (
    <p
      role={error ? "alert" : "status"}
      className={`rounded-lg px-3 py-2 text-sm ${error ? "bg-red-50 text-red-800" : "bg-emerald-50 text-emerald-900"}`}
    >
      {error || children}
    </p>
  );
}

export function Loading() {
  return <p role="status" className="text-center text-stone-600">Loading…</p>;
}

// Shown when someone is logged in but the backend could not be asked who they are.
export function AccountError() {
  const { error, refresh } = useAuth();
  return (
    <Card title="Your account could not be loaded">
      <Message error={error} />
      <Button onClick={refresh}>Try again</Button>
    </Card>
  );
}
