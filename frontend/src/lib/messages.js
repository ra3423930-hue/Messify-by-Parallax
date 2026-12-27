// Supabase errors in plain words.
const MESSAGES = {
  invalid_credentials: "Wrong email or password.",
  otp_expired: "That link has expired or was already used. Ask for a new one.",
  access_denied: "That link did not work. Ask for a new one.",
  over_email_send_rate_limit: "Too many emails were sent. Please wait a while and try again.",
  over_request_rate_limit: "Too many attempts. Please wait a few minutes and try again.",
  email_address_not_authorized: "Emails cannot be sent to this address yet. Please tell the mess admin.",
  email_address_invalid: "Enter a valid email.",
  weak_password: "Choose a stronger password.",
  signup_disabled: "Registration is closed at the moment.",
  // Database errors
  23505: "This roll number or email is already on the list.",
  23514: "Check the details. The email must end with @pec.edu.in.",
  42501: "You are not allowed to do this.",
};

// Why Supabase refused a password.
const WEAK_PASSWORD = {
  length: "It needs at least 8 characters.",
  characters: "It needs a lowercase letter, an uppercase letter, a number and a symbol such as !",
  pwned: "It was found in a known password leak, so choose a different one.",
};

export function describeError(error) {
  // P0001: written by our own database rules, already in plain words.
  if (error.code === "P0001") return error.message;
  if (error.code === "weak_password") {
    const reasons = (error.reasons || []).map((reason) => WEAK_PASSWORD[reason]).filter(Boolean);
    return [MESSAGES.weak_password, ...reasons].join(" ");
  }
  return MESSAGES[error.code] || "Something went wrong. Please try again.";
}
