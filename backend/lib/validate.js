const { HttpError } = require("./errors");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9][0-9 -]{8,16}$/;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function text(value, label, max = 200) {
  const result = typeof value === "string" ? value.trim() : "";
  if (!result) throw new HttpError(400, `${label} is required`);
  if (result.length > max) throw new HttpError(400, `${label} is too long`);
  return result;
}

function email(value) {
  const result = text(value, "Email", 254).toLowerCase();
  if (!EMAIL.test(result)) throw new HttpError(400, "Enter a valid email");
  return result;
}

function phone(value) {
  const result = text(value, "Phone number", 18);
  if (!PHONE.test(result)) throw new HttpError(400, "Enter a valid phone number");
  return result;
}

function id(value) {
  if (!UUID.test(value)) throw new HttpError(400, "Invalid account ID");
  return value;
}

const isPecEmail = (value) => value.toLowerCase().endsWith("@pec.edu.in");

module.exports = { text, email, phone, id, isPecEmail };
