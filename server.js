const express = require("express"), path = require("path"), fs = require("fs");
const { DatabaseSync } = require("node:sqlite"), bcrypt = require("bcryptjs"), jwt = require("jsonwebtoken");
const { rateLimit } = require("express-rate-limit"), helmet = require("helmet");

const SECRET = process.env.JWT_SECRET || (process.env.NODE_ENV === "production"
  ? (() => { throw new Error("Set JWT_SECRET in production"); })() : "dev-only-secret");
const DIR = process.env.DATA_DIR || path.join(__dirname, "data");
fs.mkdirSync(DIR, { recursive: true });
const db = new DatabaseSync(path.join(DIR, "kgitim.db"));
db.exec(`PRAGMA journal_mode = WAL;CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL,
  program TEXT NOT NULL, hash TEXT NOT NULL, created INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS progress(user_id INTEGER NOT NULL, key TEXT NOT NULL, PRIMARY KEY(user_id, key));`);

const D = ["CSE", "Electrical", "Mining", "Civil", "Mechanical", "Metallurgy"], B = ["CSE", "Mining", "Civil", "Mechanical", "Electrical"];
const PROGRAMS = new Set([...D.map(x => "Diploma – " + x), ...B.map(x => "B.Tech – " + x), "PDIS", "BBA", "BCA", "MBA", "MCA"]);
const DOMAINS = (process.env.ALLOWED_DOMAINS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/, KEY = /^(phys|chem):(U|L):\d{1,2}$/;
const DUMMY = bcrypt.hashSync("not-a-real-password", 10);

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: "10kb" }));
const limiter = rateLimit({ windowMs: 15 * 60 * 1000, max: +process.env.RATE_MAX || 30, standardHeaders: true, legacyHeaders: false,
  message: { error: "Too many attempts. Try again in a few minutes." } });

const sign = u => jwt.sign({ id: u.id }, SECRET, { expiresIn: "7d" });
const pub = u => ({ name: u.name, email: u.email, program: u.program });
function auth(req, res, next) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  try { req.uid = jwt.verify(m && m[1], SECRET).id; next(); }
  catch { res.status(401).json({ error: "Please sign in again." }); }
}

app.get("/api/health", (_q, res) => res.json({ ok: true, time: new Date().toISOString() }));

app.post("/api/signup", limiter, async (req, res) => {
  const name = String(req.body.name || "").trim(), email = String(req.body.email || "").trim().toLowerCase();
  const program = String(req.body.program || ""), pw = String(req.body.password || "");
  if (name.length < 2 || name.length > 80) return res.status(400).json({ error: "Enter your full name." });
  if (!EMAIL.test(email) || email.length > 120) return res.status(400).json({ error: "Enter a valid email." });
  if (DOMAINS.length && !DOMAINS.includes(email.split("@")[1])) return res.status(400).json({ error: "Use your college email (" + DOMAINS.join(", ") + ")." });
  if (!PROGRAMS.has(program)) return res.status(400).json({ error: "Select a valid program." });
  if (pw.length < 8 || pw.length > 72 || !/[A-Za-z]/.test(pw) || !/\d/.test(pw))
    return res.status(400).json({ error: "Password needs 8+ characters with a letter and a number." });
  if (db.prepare("SELECT 1 FROM users WHERE email=?").get(email)) return res.status(409).json({ error: "An account with this email already exists." });
  const hash = await bcrypt.hash(pw, 10);
  const r = db.prepare("INSERT INTO users(name,email,program,hash,created) VALUES(?,?,?,?,?)").run(name, email, program, hash, Date.now());
  res.status(201).json({ user: pub({ name, email, program }), token: sign({ id: r.lastInsertRowid }) });
});

app.post("/api/login", limiter, async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase(), pw = String(req.body.password || "");
  const u = db.prepare("SELECT * FROM users WHERE email=?").get(email);
  const ok = await bcrypt.compare(pw, u ? u.hash : DUMMY);
  if (!u || !ok) return res.status(401).json({ error: "Email or password is incorrect." });
  res.json({ user: pub(u), token: sign(u) });
});

app.get("/api/me", auth, (req, res) => {
  const u = db.prepare("SELECT * FROM users WHERE id=?").get(req.uid);
  u ? res.json({ user: pub(u) }) : res.status(401).json({ error: "Please sign in again." });
});

app.get("/api/progress", auth, (req, res) =>
  res.json({ keys: db.prepare("SELECT key FROM progress WHERE user_id=?").all(req.uid).map(r => r.key) }));

app.put("/api/progress", auth, (req, res) => {
  const { key, done } = req.body || {};
  if (typeof key !== "string" || !KEY.test(key) || typeof done !== "boolean") return res.status(400).json({ error: "Invalid progress item." });
  done ? db.prepare("INSERT OR IGNORE INTO progress(user_id,key) VALUES(?,?)").run(req.uid, key)
       : db.prepare("DELETE FROM progress WHERE user_id=? AND key=?").run(req.uid, key);
  res.json({ ok: true });
});

app.use("/api", (_q, res) => res.status(404).json({ error: "Not found." }));
app.use(express.static(path.join(__dirname, "public")));
app.use((err, _q, res, _n) => res.status(err.status || 500).json({ error: err.status === 400 ? "Bad request." : "Server error." }));

module.exports = app;
if (require.main === module) app.listen(process.env.PORT || 3000, () => console.log("KGITIM portal running on port " + (process.env.PORT || 3000)));
