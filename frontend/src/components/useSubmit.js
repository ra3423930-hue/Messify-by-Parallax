import { useState } from "react";

// Runs one form action at a time and keeps its error message.
export function useSubmit(firstError = "") {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(firstError);

  async function submit(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, submit, clearError: () => setError("") };
}
