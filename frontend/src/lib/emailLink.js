// What an email link brought back in the page address. This runs before the
// Supabase client starts, because the client removes these values.
const params = new URLSearchParams(window.location.hash.slice(1));

// The login token from a working link, or null.
export const linkToken = params.get("access_token");

// The reason a link failed, such as otp_expired, or null.
export const linkError = params.get("error_code") || params.get("error");
if (linkError) window.history.replaceState(null, "", window.location.pathname);
