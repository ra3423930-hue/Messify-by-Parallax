import { supabase } from "../supabaseClient";
import { describeError } from "./messages";

export const emptyPassword = { password: "", repeat: "" };

// Sets the password of the logged-in person.
export async function savePassword({ password, repeat }) {
  if (password !== repeat) throw new Error("The two passwords are not the same.");
  const { error } = await supabase.auth.updateUser({ password });
  // same_password: it was already saved, for example when a form is sent again.
  if (error && error.code !== "same_password") throw new Error(describeError(error));
}
