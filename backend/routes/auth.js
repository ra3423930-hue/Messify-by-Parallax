const express = require("express");
const { supabaseAdmin } = require("../lib/supabase");
const { HttpError, databaseError } = require("../lib/errors");
const { text, phone, isPecEmail } = require("../lib/validate");
const { requireLogin, loadAccount } = require("../middleware/auth");

const router = express.Router();

const describe = (req, account) => ({ email: req.user.email, ...account });

// Registration is only for a login that has no account yet.
function requireNoAccount(req, res, next) {
  if (req.account.status !== "unregistered") {
    throw new HttpError(409, "This login already has an account");
  }
  next();
}

// Who is logged in, and which page they should see.
router.get("/me", requireLogin, (req, res) => {
  res.json(describe(req, req.account));
});

// Links a verified PEC login to the student record the admin added.
router.post("/auth/register-student", requireLogin, requireNoAccount, async (req, res) => {
  if (!isPecEmail(req.user.email)) {
    throw new HttpError(400, "Use your @pec.edu.in email");
  }
  const { error } = await supabaseAdmin.rpc("register_student", { p_user_id: req.user.id });
  if (error) throw databaseError(error);
  res.status(201).json(describe(req, await loadAccount(req.user.id)));
});

// Creates an NGO account that waits for admin approval.
router.post("/auth/register-ngo", requireLogin, requireNoAccount, async (req, res) => {
  if (isPecEmail(req.user.email)) {
    throw new HttpError(400, "Use your NGO's own email, not a @pec.edu.in email");
  }
  const body = req.body || {};
  const { error } = await supabaseAdmin.rpc("register_ngo", {
    p_user_id: req.user.id,
    p_contact_name: text(body.contact_name, "Contact name"),
    p_phone: phone(body.phone),
    p_name: text(body.name, "NGO name"),
    p_registration_no: text(body.registration_no, "Registration number", 100),
    p_address: text(body.address, "Address", 500)
  });
  if (error) throw databaseError(error);
  res.status(201).json(describe(req, await loadAccount(req.user.id)));
});

module.exports = router;
