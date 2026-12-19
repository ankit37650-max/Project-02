const test = require("node:test"), assert = require("node:assert/strict");
const os = require("os"), fs = require("fs"), path = require("path");
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "kg-")); process.env.RATE_MAX = "1000";
const app = require("../server"); const { DatabaseSync } = require("node:sqlite");
let base; let server;
test.before(async () => { await new Promise(r => { server = app.listen(0, r); }); base = "http://127.0.0.1:" + server.address().port; });
test.after(() => server.close());
const call = async (m, p, body, token) => { const r = await fetch(base + p, { method: m, headers: { "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { s: r.status, j: await r.json().catch(() => null), r }; };
const good = { name: "Asha Rout", email: "Asha@Example.com", program: "Diploma – CSE", password: "Passw0rdOK" };
let token, token2;

test("health", async () => { const r = await call("GET", "/api/health"); assert.equal(r.s, 200); assert.equal(r.j.ok, true); });
test("signup validation rejects bad input", async () => {
  for (const bad of [{ name: "A" }, { email: "nope" }, { program: "Wizardry" }, { password: "short1" }, { password: "alllettersonly" }, { password: "12345678" }]) {
    const r = await call("POST", "/api/signup", { ...good, ...bad }); assert.equal(r.s, 400, JSON.stringify(bad)); }
});
test("signup success returns token, no password hash", async () => {
  const r = await call("POST", "/api/signup", good); assert.equal(r.s, 201); token = r.j.token;
  assert.equal(r.j.user.email, "asha@example.com"); assert.ok(token); assert.ok(!JSON.stringify(r.j).includes("hash"));
});
test("duplicate email (any case) is 409", async () => { assert.equal((await call("POST", "/api/signup", { ...good, email: "ASHA@example.com" })).s, 409); });
test("password is stored hashed", () => {
  const row = new DatabaseSync(path.join(process.env.DATA_DIR, "kgitim.db")).prepare("SELECT hash FROM users").get();
  assert.ok(row.hash.startsWith("$2")); assert.notEqual(row.hash, good.password);
});
test("login wrong password / unknown user are both 401 with same message", async () => {
  const a = await call("POST", "/api/login", { email: good.email, password: "wrongpass1" }), b = await call("POST", "/api/login", { email: "who@x.com", password: "wrongpass1" });
  assert.equal(a.s, 401); assert.equal(b.s, 401); assert.equal(a.j.error, b.j.error);
});
test("login success", async () => { const r = await call("POST", "/api/login", { email: "asha@example.com", password: good.password }); assert.equal(r.s, 200); token = r.j.token; });
test("/me needs a valid token", async () => {
  assert.equal((await call("GET", "/api/me")).s, 401); assert.equal((await call("GET", "/api/me", null, token + "x")).s, 401);
  const r = await call("GET", "/api/me", null, token); assert.equal(r.s, 200); assert.equal(r.j.user.program, "Diploma – CSE");
});
test("progress add, list, remove, validate", async () => {
  assert.equal((await call("PUT", "/api/progress", { key: "phys:U:0", done: true }, token)).s, 200);
  await call("PUT", "/api/progress", { key: "chem:L:19", done: true }, token);
  assert.deepEqual((await call("GET", "/api/progress", null, token)).j.keys.sort(), ["chem:L:19", "phys:U:0"]);
  await call("PUT", "/api/progress", { key: "phys:U:0", done: false }, token);
  assert.deepEqual((await call("GET", "/api/progress", null, token)).j.keys, ["chem:L:19"]);
  assert.equal((await call("PUT", "/api/progress", { key: "../../etc", done: true }, token)).s, 400);
  assert.equal((await call("GET", "/api/progress")).s, 401);
});
test("each student only sees their own progress", async () => {
  token2 = (await call("POST", "/api/signup", { ...good, name: "Ravi K", email: "ravi@example.com" })).j.token;
  assert.deepEqual((await call("GET", "/api/progress", null, token2)).j.keys, []);
});
test("unknown API route is JSON 404; site is served", async () => {
  assert.equal((await call("GET", "/api/nope")).s, 404);
  const r = await fetch(base + "/"); assert.equal(r.status, 200); assert.ok((await r.text()).includes("KGITIM"));
});
