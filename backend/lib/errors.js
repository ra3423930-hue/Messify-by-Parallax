// An error whose message is safe to show to the user.
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const DUPLICATES = {
  profiles_pkey: "This login already has an account",
  ngos_registration_no_key: "This registration number is already registered"
};

// Turns a database error into a safe one. Unknown errors keep their details in
// the server log only.
function databaseError(error) {
  // P0001: raised on purpose by our own database functions, in plain words.
  if (error.code === "P0001") return new HttpError(400, error.message);
  if (error.code === "42501") return new HttpError(403, "You are not allowed to do this");
  if (error.code === "23505") {
    const name = Object.keys(DUPLICATES).find((key) => error.message.includes(key));
    return new HttpError(409, DUPLICATES[name] || "This already exists");
  }
  console.error("Database error:", error.code, error.message);
  return new HttpError(500, "Something went wrong. Please try again.");
}

module.exports = { HttpError, databaseError };
