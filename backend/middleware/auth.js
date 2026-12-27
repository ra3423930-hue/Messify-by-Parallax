const { supabase, supabaseAdmin } = require("../lib/supabase");
const { HttpError, databaseError } = require("../lib/errors");

// Reads one row by ID, or null if there is none.
async function findRow(table, columns, column, value) {
  const { data, error } = await supabaseAdmin
    .from(table).select(columns).eq(column, value).maybeSingle();
  if (error) throw databaseError(error);
  return data;
}

// The role always comes from the database, never from the browser.
// status: unregistered | deactivated | active, or for an NGO that is not
// approved: pending | rejected | suspended
async function loadAccount(userId) {
  const profile = await findRow("profiles", "full_name, role, is_active", "id", userId);
  if (!profile) return { role: null, full_name: null, status: "unregistered" };

  let status = profile.is_active ? "active" : "deactivated";
  if (status === "active" && profile.role === "student") {
    const student = await findRow("students", "is_active", "profile_id", userId);
    if (!student?.is_active) status = "deactivated";
  }
  if (status === "active" && profile.role === "ngo") {
    const ngo = await findRow("ngos", "status", "id", userId);
    if (ngo?.status !== "approved") status = ngo?.status || "pending";
  }
  return { role: profile.role, full_name: profile.full_name, status };
}

// Checks the login token with Supabase, then loads the account.
async function requireLogin(req, res, next) {
  if (!supabaseAdmin) throw new HttpError(503, "Login is not set up on the server yet");

  const [scheme, token] = (req.headers.authorization || "").split(" ");
  if (scheme.toLowerCase() !== "bearer" || !token) throw new HttpError(401, "Please log in");

  const { data, error } = await supabase.auth.getUser(token);
  if (error && !(error.status >= 400 && error.status < 500 && error.status !== 429)) {
    // Supabase could not be reached, which does not mean the login is wrong.
    throw new HttpError(503, "Login could not be checked. Please try again.");
  }
  if (error || !data.user?.email || !data.user.email_confirmed_at) {
    throw new HttpError(401, "Please log in again");
  }

  req.user = { id: data.user.id, email: data.user.email.toLowerCase() };
  req.account = await loadAccount(req.user.id);
  next();
}

// Use after requireLogin.
const requireRole = (...roles) => (req, res, next) => {
  const { role, status } = req.account;
  if (status !== "active" || !roles.includes(role)) {
    throw new HttpError(403, "You are not allowed to do this");
  }
  next();
};

module.exports = { requireLogin, requireRole, findRow, loadAccount };
