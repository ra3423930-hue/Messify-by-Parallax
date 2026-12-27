const express = require("express");
const { supabaseAdmin } = require("../lib/supabase");
const { HttpError, databaseError } = require("../lib/errors");
const { text, email, phone, id } = require("../lib/validate");
const { requireLogin, requireRole, findRow } = require("../middleware/auth");

const router = express.Router();
router.use(requireLogin, requireRole("admin"));

// The admin's ID always comes from the checked login, never from the request.
async function run(name, values) {
  const { error } = await supabaseAdmin.rpc(name, values);
  if (error) throw databaseError(error);
}

// Creates a staff or admin login without a password. The person proves they own
// the email by opening a link, then chooses their own password.
router.post("/staff", async (req, res) => {
  const body = req.body || {};
  const fullName = text(body.full_name, "Name");
  const staffEmail = email(body.email);
  const staffPhone = phone(body.phone);
  if (!["staff", "admin"].includes(body.role)) {
    throw new HttpError(400, "Choose staff or admin");
  }
  // One email can have only one role.
  if (await findRow("students", "id", "pec_email", staffEmail)) {
    throw new HttpError(409, "This email belongs to a student");
  }

  const { data, error } = await supabaseAdmin.auth.admin.createUser({
    email: staffEmail,
    email_confirm: true
  });
  if (error) {
    if (error.code === "email_exists") throw new HttpError(409, "This email already has a login");
    console.error("Could not create login:", error.code, error.message);
    throw new HttpError(502, "The login could not be created. Please try again.");
  }

  try {
    await run("add_staff_account", {
      p_admin_id: req.user.id,
      p_user_id: data.user.id,
      p_role: body.role,
      p_full_name: fullName,
      p_phone: staffPhone
    });
  } catch (failure) {
    // Do not leave a login behind that has no account.
    const { error: undoError } = await supabaseAdmin.auth.admin.deleteUser(data.user.id);
    if (undoError) console.error("Unfinished login left behind:", data.user.id);
    throw failure;
  }
  res.status(201).json({ id: data.user.id, email: staffEmail, full_name: fullName, role: body.role });
});

router.patch("/accounts/:id/active", async (req, res) => {
  const accountId = id(req.params.id);
  if (typeof req.body?.active !== "boolean") throw new HttpError(400, "Choose active or inactive");
  await run("set_account_active", {
    p_admin_id: req.user.id, p_profile_id: accountId, p_active: req.body.active
  });
  res.json({ id: accountId, active: req.body.active });
});

router.post("/ngos/:id/review", async (req, res) => {
  const ngoId = id(req.params.id);
  const status = req.body?.status;
  if (!["approved", "rejected", "suspended"].includes(status)) {
    throw new HttpError(400, "Choose approved, rejected or suspended");
  }
  await run("review_ngo", { p_admin_id: req.user.id, p_ngo_id: ngoId, p_status: status });
  res.json({ id: ngoId, status });
});

module.exports = router;
