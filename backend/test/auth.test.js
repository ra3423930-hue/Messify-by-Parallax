// Runs the backend against a small stand-in for Supabase with made-up people.
// It never contacts the real project.
const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const ID = (n) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const FRONTEND = "http://localhost:5173";
let db, calls, fail, fake, server, base;

function person(n, email, profile, extra = {}) {
  db.users[`token-${n}`] = { id: ID(n), email, email_confirmed_at: "2026-01-01T00:00:00Z", ...extra };
  if (profile) db.profiles.push({ id: ID(n), full_name: `Person ${n}`, is_active: true, ...profile });
}

function reset() {
  db = { users: {}, profiles: [], students: [], ngos: [] };
  calls = [];
  fail = {};
  person(1, "admin@example.com", { role: "admin" });
  person(2, "staff@example.com", { role: "staff" });
  person(3, "student@pec.edu.in", { role: "student" });
  db.students.push({ id: 1, profile_id: ID(3), pec_email: "student@pec.edu.in", is_active: true });
  person(4, "ngo@example.org", { role: "ngo" });
  db.ngos.push({ id: ID(4), status: "approved" });
  person(5, "waiting@example.org", { role: "ngo" });
  db.ngos.push({ id: ID(5), status: "pending" });
  person(6, "new@pec.edu.in");
  person(7, "new@example.org");
  person(8, "old-admin@example.com", { role: "admin", is_active: false });
  person(9, "unconfirmed@example.com", { role: "admin" }, { email_confirmed_at: null });
}

function answer(req, body) {
  const url = new URL(req.url, "http://fake");
  const path = url.pathname;
  const key = req.headers.apikey;
  if (path === "/auth/v1/user") {
    if (fail.auth) return [500, { message: "down" }];
    const user = db.users[(req.headers.authorization || "").replace("Bearer ", "")];
    return user ? [200, user] : [403, { code: "bad_jwt", message: "invalid JWT" }];
  }
  if (path === "/rest/v1/mess_menu") return [200, [{ id: 1, lunch: "Dal" }]];
  // Everything below must use the secret key.
  if (key !== "test-secret") return [401, { message: "wrong key" }];
  calls.push({ method: req.method, path, body });
  if (path === "/auth/v1/admin/users") {
    if (fail.create) return fail.create;
    return [200, { id: ID(50), email: body.email }];
  }
  if (path.startsWith("/auth/v1/admin/users/")) return [200, {}];
  if (path.startsWith("/rest/v1/rpc/")) return fail.rpc || [200, null];
  const rows = db[path.replace("/rest/v1/", "")];
  const filter = [...url.searchParams].find(([, value]) => value.startsWith("eq."));
  return [200, rows.filter((row) => String(row[filter[0]]) === filter[1].slice(3))];
}

before(async () => {
  fake = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (part) => (raw += part)).on("end", () => {
      const [status, body] = answer(req, raw ? JSON.parse(raw) : undefined);
      res.writeHead(status, {
        "content-type": "application/json", "x-supabase-api-version": "2024-01-01"
      }).end(JSON.stringify(body));
    });
  });
  await new Promise((done) => fake.listen(0, "127.0.0.1", done));
  // Set before loading the app, so a real .env file is never used.
  process.env.SUPABASE_URL = `http://127.0.0.1:${fake.address().port}`;
  process.env.SUPABASE_KEY = "test-public";
  process.env.SUPABASE_SECRET_KEY = "test-secret";
  process.env.FRONTEND_URL = FRONTEND;
  server = require("../server").listen(0, "127.0.0.1");
  await new Promise((done) => server.once("listening", done));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => {
  for (const running of [server, fake]) {
    running.close();
    running.closeAllConnections();
  }
});
beforeEach(reset);

async function call(method, path, who, body) {
  const headers = { "content-type": "application/json" };
  if (who) headers.authorization = `Bearer token-${who}`;
  const res = await fetch(base + path, {
    method, headers, body: typeof body === "string" ? body : JSON.stringify(body)
  });
  return { status: res.status, body: await res.json(), headers: res.headers };
}
const rpcCalls = () => calls.filter((c) => c.path.includes("/rpc/"));
const NGO = { contact_name: "Asha", phone: "9876543210", name: "Food Help", registration_no: "R1", address: "Sector 12" };
const STAFF = { full_name: "Ravi", email: "Ravi@Example.com", phone: "9876543210", role: "staff" };

test("the menu still works without logging in", async () => {
  const res = await call("GET", "/api/menu");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, [{ id: 1, lunch: "Dal" }]);
});

test("only our frontend is allowed by the browser rules", async () => {
  const res = await call("GET", "/");
  assert.equal(res.headers.get("access-control-allow-origin"), FRONTEND);
});

test("a missing, wrong or unconfirmed login is refused", async () => {
  assert.equal((await call("GET", "/api/me")).status, 401);
  assert.equal((await call("GET", "/api/me", 99)).status, 401);
  assert.equal((await call("GET", "/api/me", 9)).status, 401);
});

test("a Supabase outage is not reported as a wrong login", async () => {
  fail.auth = true;
  assert.equal((await call("GET", "/api/me", 1)).status, 503);
});

test("/api/me gives the role and status from the database", async () => {
  const expected = {
    1: ["admin", "active"], 2: ["staff", "active"], 3: ["student", "active"],
    4: ["ngo", "active"], 5: ["ngo", "pending"], 6: [null, "unregistered"], 8: ["admin", "deactivated"]
  };
  for (const [who, [role, status]] of Object.entries(expected)) {
    const { body } = await call("GET", "/api/me", who);
    assert.deepEqual([body.role, body.status], [role, status], `person ${who}`);
  }
  db.students[0].is_active = false;
  assert.equal((await call("GET", "/api/me", 3)).body.status, "deactivated");
  for (const status of ["rejected", "suspended"]) {
    db.ngos[0].status = status;
    assert.equal((await call("GET", "/api/me", 4)).body.status, status);
  }
});

test("only an active admin can use admin routes", async () => {
  const routes = [
    ["POST", "/api/admin/staff", STAFF],
    ["PATCH", `/api/admin/accounts/${ID(2)}/active`, { active: false }],
    ["POST", `/api/admin/ngos/${ID(5)}/review`, { status: "approved" }]
  ];
  for (const [method, path, body] of routes) {
    assert.equal((await call(method, path, null, body)).status, 401);
    for (const who of [2, 3, 4, 5, 6, 8]) {
      assert.equal((await call(method, path, who, body)).status, 403, `${path} person ${who}`);
    }
  }
  assert.equal(calls.filter((c) => c.method !== "GET").length, 0);
});

test("student registration needs a PEC email and no existing account", async () => {
  assert.equal((await call("POST", "/api/auth/register-student", 7)).status, 400);
  assert.equal((await call("POST", "/api/auth/register-student", 3)).status, 409);
  assert.equal(rpcCalls().length, 0);
  // The ID in the request is ignored; the checked login is used.
  assert.equal((await call("POST", "/api/auth/register-student", 6, { p_user_id: ID(1) })).status, 201);
  assert.deepEqual(rpcCalls()[0].body, { p_user_id: ID(6) });
});

test("a database rule is shown in plain words", async () => {
  fail.rpc = [400, { code: "P0001", message: "This email is not on the student list" }];
  const res = await call("POST", "/api/auth/register-student", 6);
  assert.deepEqual([res.status, res.body.error], [400, "This email is not on the student list"]);
});

test("an unexpected database error does not reveal details", async () => {
  fail.rpc = [500, { code: "XX000", message: "secret internal detail" }];
  const res = await call("POST", "/api/auth/register-student", 6);
  assert.equal(res.status, 500);
  assert.doesNotMatch(res.body.error, /internal/);
});

test("NGO registration checks its details and refuses PEC emails", async () => {
  assert.equal((await call("POST", "/api/auth/register-ngo", 6, NGO)).status, 400);
  assert.equal((await call("POST", "/api/auth/register-ngo", 7)).status, 400);
  for (const field of Object.keys(NGO)) {
    assert.equal((await call("POST", "/api/auth/register-ngo", 7, { ...NGO, [field]: "  " })).status, 400, field);
  }
  assert.equal((await call("POST", "/api/auth/register-ngo", 7, { ...NGO, phone: "abc" })).status, 400);
  assert.equal(rpcCalls().length, 0);
  assert.equal((await call("POST", "/api/auth/register-ngo", 7, NGO)).status, 201);
  assert.equal(rpcCalls()[0].body.p_user_id, ID(7));
});

test("an admin adds staff", async () => {
  const res = await call("POST", "/api/admin/staff", 1, { ...STAFF, p_admin_id: ID(2) });
  assert.equal(res.status, 201);
  assert.deepEqual(calls.find((c) => c.path === "/auth/v1/admin/users").body,
    { email: "ravi@example.com", email_confirm: true });
  assert.deepEqual(rpcCalls()[0].body, {
    p_admin_id: ID(1), p_user_id: ID(50), p_role: "staff", p_full_name: "Ravi", p_phone: "9876543210"
  });
});

test("staff details, student emails and existing logins are checked", async () => {
  for (const change of [{ role: "student" }, { role: "ngo" }, { email: "x" }, { full_name: "" }, { phone: "1" }]) {
    assert.equal((await call("POST", "/api/admin/staff", 1, { ...STAFF, ...change })).status, 400);
  }
  assert.equal((await call("POST", "/api/admin/staff", 1, { ...STAFF, email: "Student@pec.edu.in" })).status, 409);
  assert.equal(calls.filter((c) => c.method === "POST").length, 0);
  fail.create = [422, { code: "email_exists", message: "exists" }];
  assert.equal((await call("POST", "/api/admin/staff", 1, STAFF)).status, 409);
});

test("a half-created staff login is removed", async () => {
  fail.rpc = [500, { code: "XX000", message: "failed" }];
  assert.equal((await call("POST", "/api/admin/staff", 1, STAFF)).status, 500);
  assert.deepEqual(calls.filter((c) => c.method === "DELETE").map((c) => c.path), [`/auth/v1/admin/users/${ID(50)}`]);
});

test("an admin changes account status and reviews NGOs", async () => {
  assert.equal((await call("PATCH", `/api/admin/accounts/${ID(2)}/active`, 1, { active: false })).status, 200);
  assert.equal((await call("POST", `/api/admin/ngos/${ID(5)}/review`, 1, { status: "approved" })).status, 200);
  assert.deepEqual(rpcCalls().map((c) => c.body), [
    { p_admin_id: ID(1), p_profile_id: ID(2), p_active: false },
    { p_admin_id: ID(1), p_ngo_id: ID(5), p_status: "approved" }
  ]);
  assert.equal((await call("PATCH", "/api/admin/accounts/abc/active", 1, { active: false })).status, 400);
  assert.equal((await call("PATCH", `/api/admin/accounts/${ID(2)}/active`, 1, { active: "no" })).status, 400);
  assert.equal((await call("POST", `/api/admin/ngos/${ID(5)}/review`, 1, { status: "pending" })).status, 400);
});

test("bad JSON and unknown addresses get clear answers", async () => {
  assert.equal((await call("POST", "/api/admin/staff", 1, "{bad")).status, 400);
  assert.equal((await call("GET", "/api/nothing")).status, 404);
});
