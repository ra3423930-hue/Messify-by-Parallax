const { createClient } = require("@supabase/supabase-js");

const { SUPABASE_URL, SUPABASE_KEY, SUPABASE_SECRET_KEY } = process.env;

// The server never logs in as a user, so no session is stored.
const options = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
};

// Publishable key: public data, and checking login tokens.
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, options);

// Secret key: account operations only. Never send this key to the browser.
// Null until the key is set, so the menu works without it.
let supabaseAdmin = null;
if (SUPABASE_SECRET_KEY?.startsWith("sb_publishable_")) {
  console.error("SUPABASE_SECRET_KEY holds a publishable key, so login features are off.");
} else if (SUPABASE_SECRET_KEY) {
  supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, options);
}

module.exports = { supabase, supabaseAdmin };
