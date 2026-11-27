"""Meridian: a K-12 communication platform for schools, teachers and families.

Three roles share one sign-in:
  admin   - runs a school: people, classes, school-wide announcements, settings
  teacher - their classes: roster, attendance, grades, class posts, conferences
  parent  - their children: progress, attendance, messages, conferences

Every query is scoped to the signed-in user's school, and inside a school to what
that role may see (a parent only ever sees their own children).
"""
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import db
from .security import LoginThrottle, generate_password, hash_password, new_token, verify_password

WEB = db.ROOT / "web"
COOKIE = "meridian_session"
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
DEMO_MODE = os.environ.get("DEMO_MODE", "1") == "1"
ALLOW_SIGNUP = os.environ.get("ALLOW_SCHOOL_SIGNUP", "1") == "1"
SESSION_TTL = {"admin": 12 * 3600, "teacher": 7 * 86400, "parent": 30 * 86400, "student": 7 * 86400}
STUDENT_MIN_GRADE = 6  # student logins are for grades 6–12
STAFF = ("admin", "teacher")
STATUSES = ("present", "absent", "tardy", "excused")

app = FastAPI(title="Meridian", docs_url=None, redoc_url=None, openapi_url=None)
throttle = LoginThrottle()
signup_throttle = LoginThrottle(max_failures=5, window=3600)


# ───────────────────────── startup & middleware ─────────────────────────

@app.on_event("startup")
def startup() -> None:
    db.init()
    with db.connect() as conn:
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (int(time.time()),))
    if DEMO_MODE:
        from .seed import ensure_demo
        ensure_demo()


@app.middleware("http")
async def security_headers(request: Request, call_next):
    # Mutating API calls must carry a custom header; a cross-site form or fetch
    # can't add it without a CORS preflight we never grant (CSRF protection on
    # top of the SameSite=Strict session cookie).
    if request.method not in ("GET", "HEAD", "OPTIONS") and request.url.path.startswith("/api/"):
        if request.headers.get("x-meridian") != "1":
            return JSONResponse({"detail": "Bad request"}, status_code=400)
    resp = await call_next(request)
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["Referrer-Policy"] = "same-origin"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    resp.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' data:; "
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
        "font-src 'self' https://fonts.gstatic.com; script-src 'self'; "
        "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
    )
    if request.url.path.startswith("/api/"):
        resp.headers.setdefault("Cache-Control", "no-store")
    elif request.url.path.startswith("/assets/"):
        resp.headers.setdefault("Cache-Control", "no-cache")  # always revalidate (ETag) so updates show
    return resp


# ───────────────────────── small helpers ─────────────────────────

def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def to_iso(value: str) -> str:
    """Normalise any ISO-8601 timestamp to UTC 'YYYY-MM-DDTHH:MM:SSZ'."""
    try:
        d = datetime.fromisoformat(value.strip())
    except (ValueError, AttributeError):
        raise HTTPException(400, "That date and time doesn't look right.")
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)
    return d.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def check_day(value: str) -> str:
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value or ""):
        raise HTTPException(400, "Use a date like 2026-09-14.")
    return value


def q(n: int) -> str:
    return ",".join("?" * n) if n else "NULL"


def grade_label(g) -> str:
    return "Kindergarten" if g == 0 else f"Grade {g}"


def full_name(s: dict) -> str:
    return f"{s['first_name']} {s['last_name']}".strip()


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", ".", text.lower()).strip(".")[:24] or "user"


def unique_username(conn, base: str) -> str:
    candidate = base
    while conn.execute("SELECT 1 FROM users WHERE username = ?", (candidate,)).fetchone():
        candidate = f"{base}{secrets.randbelow(900) + 100}"
    return candidate


def check_new_password(pw: str) -> None:
    if len(pw) < 10:
        raise HTTPException(400, "Use at least 10 characters for your password.")


def client_key(request: Request, extra: str) -> str:
    host = request.client.host if request.client else "?"
    return f"{host}|{extra.lower()}"


# ───────────────────────── auth ─────────────────────────

def session_token(request: Request) -> str | None:
    """The session token: the cookie (web portal) or an `Authorization: Bearer` header
    (the Meridian mobile app, where cookie handling on native fetch is unreliable)."""
    token = request.cookies.get(COOKIE)
    if token:
        return token
    auth = request.headers.get("authorization", "")
    if auth[:7].lower() == "bearer ":
        return auth[7:].strip() or None
    return None


def wants_token(request: Request) -> bool:
    """Only the mobile app asks for the token in the response body; the web keeps it HttpOnly."""
    return request.headers.get("x-meridian-client", "").lower() == "app"


def current_user(request: Request) -> dict | None:
    token = session_token(request)
    if not token:
        return None
    with db.connect() as conn:
        return db.row(conn.execute(
            """SELECT u.id, u.school_id, u.role, u.username, u.display_name, u.title, u.email,
                      u.phone, u.language, u.must_change_pw
               FROM sessions s JOIN users u ON u.id = s.user_id
               WHERE s.token = ? AND s.expires_at > ? AND u.active = 1""",
            (token, int(time.time()))))


def require_user(request: Request) -> dict:
    user = current_user(request)
    if not user:
        raise HTTPException(401, "Please sign in.")
    return user


def role(*allowed: str):
    def dep(user: dict = Depends(require_user)) -> dict:
        if user["role"] not in allowed:
            raise HTTPException(403, "Your account can't do that.")
        return user
    return dep


def start_session(response: Response, user_id: int, user_role: str) -> str:
    token = new_token()
    ttl = SESSION_TTL[user_role]
    with db.connect() as conn:
        conn.execute("INSERT INTO sessions (token, user_id, expires_at) VALUES (?,?,?)",
                     (token, user_id, int(time.time()) + ttl))
        conn.execute("UPDATE users SET last_login = datetime('now') WHERE id = ?", (user_id,))
    response.set_cookie(COOKIE, token, max_age=ttl, httponly=True, samesite="strict",
                        secure=COOKIE_SECURE, path="/")
    return token


class LoginIn(BaseModel):
    username: str = Field(max_length=80)
    password: str = Field(max_length=200)


@app.post("/api/login")
def login(body: LoginIn, request: Request, response: Response):
    key = client_key(request, body.username)
    if throttle.blocked(key):
        raise HTTPException(429, "Too many attempts. Please wait 15 minutes and try again.")
    with db.connect() as conn:
        user = db.row(conn.execute(
            "SELECT id, role, pw_hash, active, must_change_pw FROM users WHERE username = ?",
            (body.username.strip(),)))
    if not user or not user["active"] or not verify_password(body.password, user["pw_hash"]):
        throttle.fail(key)
        raise HTTPException(401, "That username and password don't match.")
    throttle.clear(key)
    token = start_session(response, user["id"], user["role"])
    out = {"role": user["role"], "must_change_pw": bool(user["must_change_pw"])}
    if wants_token(request):
        out["token"] = token
    return out


class DemoIn(BaseModel):
    role: str


@app.post("/api/demo-login")
def demo_login(body: DemoIn, request: Request, response: Response):
    if not DEMO_MODE:
        raise HTTPException(404, "Demo mode is off.")
    from .seed import DEMO_USERNAMES
    username = DEMO_USERNAMES.get(body.role)
    if not username:
        raise HTTPException(400, "Pick parent, student, teacher or admin.")
    with db.connect() as conn:
        user = db.row(conn.execute("SELECT id, role FROM users WHERE username = ? AND active = 1", (username,)))
    if not user:
        raise HTTPException(404, "The demo school isn't set up.")
    token = start_session(response, user["id"], user["role"])
    out = {"role": user["role"], "must_change_pw": False}
    if wants_token(request):
        out["token"] = token
    return out


@app.post("/api/logout")
def logout(request: Request, response: Response):
    token = session_token(request)
    if token:
        with db.connect() as conn:
            conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/config")
def config():
    from .seed import DEMO_USERNAMES, DEMO_PASSWORD
    return {"demo": DEMO_MODE, "signup": ALLOW_SIGNUP,
            "demo_accounts": DEMO_USERNAMES if DEMO_MODE else {},
            "demo_password": DEMO_PASSWORD if DEMO_MODE else ""}


class SchoolSignup(BaseModel):
    school_name: str = Field(min_length=2, max_length=120)
    country: str = Field(default="", max_length=80)
    city: str = Field(default="", max_length=80)
    timezone: str = Field(default="UTC", max_length=60)
    language: str = Field(default="English", max_length=40)
    admin_name: str = Field(min_length=2, max_length=80)
    email: str = Field(default="", max_length=120)
    username: str = Field(min_length=3, max_length=40)
    password: str = Field(max_length=200)


@app.post("/api/register-school")
def register_school(body: SchoolSignup, request: Request, response: Response):
    if not ALLOW_SIGNUP:
        raise HTTPException(403, "New school sign-ups are closed on this server.")
    key = client_key(request, "signup")
    if signup_throttle.blocked(key):
        raise HTTPException(429, "Too many new schools from this network. Try again later.")
    check_new_password(body.password)
    if not re.fullmatch(r"[A-Za-z0-9._-]{3,40}", body.username):
        raise HTTPException(400, "Usernames can use letters, numbers, dots, dashes and underscores.")
    with db.connect() as conn:
        if conn.execute("SELECT 1 FROM users WHERE username = ?", (body.username,)).fetchone():
            raise HTTPException(409, "That username is taken. Try another.")
        sid = conn.execute(
            "INSERT INTO schools (name, country, city, timezone, language) VALUES (?,?,?,?,?)",
            (body.school_name.strip(), body.country.strip(), body.city.strip(),
             body.timezone.strip() or "UTC", body.language.strip() or "English")).lastrowid
        uid = conn.execute(
            """INSERT INTO users (school_id, role, username, display_name, title, email, language, pw_hash)
               VALUES (?,?,?,?,?,?,?,?)""",
            (sid, "admin", body.username, body.admin_name.strip(), "Administrator",
             body.email.strip(), body.language.strip() or "English", hash_password(body.password))).lastrowid
    signup_throttle.fail(key)  # counts sign-ups per network, not failures
    start_session(response, uid, "admin")
    return {"ok": True, "role": "admin"}


@app.get("/api/me")
def me(user: dict = Depends(require_user)):
    with db.connect() as conn:
        school = db.row(conn.execute("SELECT * FROM schools WHERE id = ?", (user["school_id"],)))
        student_id = own_student_id(conn, user) if user["role"] == "student" else None
    return {**user, "must_change_pw": bool(user["must_change_pw"]), "school": school, "student_id": student_id}


class ProfileIn(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)
    email: str = Field(default="", max_length=120)
    phone: str = Field(default="", max_length=40)
    language: str = Field(default="English", max_length=40)


@app.patch("/api/me")
def update_me(body: ProfileIn, user: dict = Depends(require_user)):
    with db.connect() as conn:
        conn.execute("UPDATE users SET display_name=?, email=?, phone=?, language=? WHERE id=?",
                     (body.display_name.strip(), body.email.strip(), body.phone.strip(),
                      body.language.strip() or "English", user["id"]))
    return {"ok": True}


class PasswordIn(BaseModel):
    current: str = Field(max_length=200)
    new: str = Field(max_length=200)


@app.post("/api/me/password")
def change_password(body: PasswordIn, request: Request, user: dict = Depends(require_user)):
    check_new_password(body.new)
    with db.connect() as conn:
        stored = conn.execute("SELECT pw_hash FROM users WHERE id = ?", (user["id"],)).fetchone()[0]
        if not verify_password(body.current, stored):
            raise HTTPException(400, "Your current password isn't right.")
        conn.execute("UPDATE users SET pw_hash = ?, must_change_pw = 0 WHERE id = ?",
                     (hash_password(body.new), user["id"]))
        # sign out every other session for this account
        conn.execute("DELETE FROM sessions WHERE user_id = ? AND token != ?",
                     (user["id"], session_token(request) or ""))
    return {"ok": True}


# ───────────────────────── visibility ─────────────────────────

def own_student_id(conn, user: dict) -> int | None:
    r = conn.execute("SELECT id FROM students WHERE user_id = ? AND school_id = ?", (user["id"], user["school_id"])).fetchone()
    return r[0] if r else None


def child_ids(conn, user: dict) -> list[int]:
    """The student records this person follows: a parent's children, or a student's own record."""
    if user["role"] == "student":
        sid = own_student_id(conn, user)
        return [sid] if sid else []
    return [r[0] for r in conn.execute(
        "SELECT g.student_id FROM guardians g JOIN students s ON s.id = g.student_id "
        "WHERE g.parent_id = ? AND s.school_id = ?", (user["id"], user["school_id"]))]


def visible_class_ids(conn, user: dict) -> list[int]:
    if user["role"] == "admin":
        sql, args = "SELECT id FROM classes WHERE school_id = ?", (user["school_id"],)
    elif user["role"] == "teacher":
        sql, args = "SELECT id FROM classes WHERE school_id = ? AND teacher_id = ?", (user["school_id"], user["id"])
    else:
        kids = child_ids(conn, user)
        sql = f"SELECT DISTINCT class_id FROM enrollments WHERE student_id IN ({q(len(kids))})"
        args = tuple(kids)
    return [r[0] for r in conn.execute(sql, args)]


def visible_student_ids(conn, user: dict) -> list[int]:
    if user["role"] == "admin":
        return [r[0] for r in conn.execute("SELECT id FROM students WHERE school_id = ?", (user["school_id"],))]
    if user["role"] == "teacher":
        return [r[0] for r in conn.execute(
            "SELECT DISTINCT e.student_id FROM enrollments e JOIN classes c ON c.id = e.class_id "
            "WHERE c.teacher_id = ? AND c.school_id = ?", (user["id"], user["school_id"]))]
    return child_ids(conn, user)


def get_class(conn, user: dict, class_id: int) -> dict:
    if class_id not in visible_class_ids(conn, user):
        raise HTTPException(404, "Class not found.")
    return db.row(conn.execute(
        "SELECT c.*, u.display_name AS teacher_name FROM classes c LEFT JOIN users u ON u.id = c.teacher_id "
        "WHERE c.id = ?", (class_id,)))


def editable_class(conn, user: dict, class_id: int) -> dict:
    cls = get_class(conn, user, class_id)
    if user["role"] not in STAFF:
        raise HTTPException(403, "Only teachers and administrators can change classes.")
    return cls


def guardian_ids_of(conn, student_ids: list[int]) -> list[int]:
    return [r[0] for r in conn.execute(
        f"SELECT DISTINCT g.parent_id FROM guardians g JOIN users u ON u.id = g.parent_id "
        f"WHERE u.active = 1 AND g.student_id IN ({q(len(student_ids))})", tuple(student_ids))]


def contacts_for(conn, user: dict) -> list[dict]:
    """Everyone this user may start a conversation with, with a line of context."""
    sid = user["school_id"]
    out: dict[int, dict] = {}

    def add(u, detail):
        if u["id"] == user["id"]:
            return
        c = out.setdefault(u["id"], {"id": u["id"], "name": u["display_name"], "role": u["role"],
                                     "title": u.get("title", ""), "language": u["language"], "details": []})
        if detail and detail not in c["details"]:
            c["details"].append(detail)

    admins = db.rows(conn.execute(
        "SELECT id, display_name, role, title, language FROM users WHERE school_id=? AND role='admin' AND active=1", (sid,)))
    for a in admins:
        add(a, a["title"] or "School administration")

    if user["role"] == "admin":
        for u in db.rows(conn.execute(
                "SELECT id, display_name, role, title, language FROM users WHERE school_id=? AND role='teacher' AND active=1", (sid,))):
            add(u, u["title"] or "Teacher")
        for r in db.rows(conn.execute(
                """SELECT u.id, u.display_name, u.role, u.title, u.language, s.first_name, s.last_name
                   FROM guardians g JOIN users u ON u.id = g.parent_id JOIN students s ON s.id = g.student_id
                   WHERE u.school_id = ? AND u.active = 1""", (sid,))):
            add(r, f"Parent of {full_name(r)}")
        for r in db.rows(conn.execute(
                """SELECT u.id, u.display_name, u.role, u.title, u.language, s.grade FROM students s
                   JOIN users u ON u.id = s.user_id WHERE s.school_id = ? AND u.active = 1""", (sid,))):
            add(r, f"Student · {grade_label(r['grade'])}")
    elif user["role"] == "teacher":
        for u in db.rows(conn.execute(
                "SELECT id, display_name, role, title, language FROM users WHERE school_id=? AND role='teacher' AND active=1", (sid,))):
            add(u, u["title"] or "Teacher")
        for r in db.rows(conn.execute(
                """SELECT DISTINCT u.id, u.display_name, u.role, u.title, u.language, s.first_name, s.last_name
                   FROM classes c JOIN enrollments e ON e.class_id = c.id
                   JOIN students s ON s.id = e.student_id
                   JOIN guardians g ON g.student_id = s.id JOIN users u ON u.id = g.parent_id
                   WHERE c.teacher_id = ? AND u.active = 1""", (user["id"],))):
            add(r, f"Parent of {full_name(r)}")
        for r in db.rows(conn.execute(
                """SELECT DISTINCT u.id, u.display_name, u.role, u.title, u.language, c.name AS class_name
                   FROM classes c JOIN enrollments e ON e.class_id = c.id JOIN students s ON s.id = e.student_id
                   JOIN users u ON u.id = s.user_id WHERE c.teacher_id = ? AND u.active = 1""", (user["id"],))):
            add(r, f"Student · {r['class_name']}")
    elif user["role"] == "student":
        for r in db.rows(conn.execute(
                f"""SELECT DISTINCT u.id, u.display_name, u.role, u.title, u.language, c.name AS class_name
                    FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN users u ON u.id = c.teacher_id
                    WHERE e.student_id IN ({q(len(child_ids(conn, user)))}) AND u.active = 1""", tuple(child_ids(conn, user)))):
            add(r, f"Your {r['class_name']} teacher")
    else:
        kids = child_ids(conn, user)
        for r in db.rows(conn.execute(
                f"""SELECT DISTINCT u.id, u.display_name, u.role, u.title, u.language, c.name AS class_name, s.first_name
                    FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN users u ON u.id = c.teacher_id
                    JOIN students s ON s.id = e.student_id
                    WHERE e.student_id IN ({q(len(kids))}) AND u.active = 1""", tuple(kids))):
            add(r, f"{r['class_name']} · {r['first_name']}")
    result = list(out.values())
    order = {"teacher": 0, "admin": 1, "parent": 2, "student": 3}
    result.sort(key=lambda c: (order[c["role"]], c["name"]))
    for c in result:
        c["detail"] = " · ".join(c.pop("details"))
    return result


# ───────────────────────── messaging ─────────────────────────

def post_message(conn, thread_id: int, sender_id: int, body: str) -> None:
    conn.execute("INSERT INTO messages (thread_id, sender_id, body) VALUES (?,?,?)", (thread_id, sender_id, body))
    conn.execute("UPDATE threads SET updated_at = datetime('now') WHERE id = ?", (thread_id,))
    conn.execute("UPDATE thread_members SET last_read_at = datetime('now') WHERE thread_id=? AND user_id=?",
                 (thread_id, sender_id))


def open_thread(conn, school_id: int, members: list[int], subject: str,
                student_id: int | None = None, kind: str = "chat", reuse: bool = False) -> int:
    """Create a thread (or, with reuse, find the one with this subject + student + sender)."""
    if reuse:
        found = conn.execute(
            """SELECT t.id FROM threads t JOIN thread_members m ON m.thread_id = t.id
               WHERE t.school_id = ? AND t.subject = ? AND t.kind = ? AND IFNULL(t.student_id,0) = ?
               AND m.user_id = ? LIMIT 1""",
            (school_id, subject, kind, student_id or 0, members[0])).fetchone()
        if found:
            tid = found[0]
            for m in members:
                conn.execute("INSERT OR IGNORE INTO thread_members (thread_id, user_id) VALUES (?,?)", (tid, m))
            return tid
    tid = conn.execute("INSERT INTO threads (school_id, subject, student_id, kind) VALUES (?,?,?,?)",
                       (school_id, subject, student_id, kind)).lastrowid
    conn.executemany("INSERT OR IGNORE INTO thread_members (thread_id, user_id) VALUES (?,?)",
                     [(tid, m) for m in members])
    return tid


def unread_total(conn, user_id: int) -> int:
    return conn.execute(
        """SELECT COUNT(*) FROM messages m JOIN thread_members tm ON tm.thread_id = m.thread_id
           WHERE tm.user_id = ? AND m.created_at > tm.last_read_at AND IFNULL(m.sender_id,0) != ?""",
        (user_id, user_id)).fetchone()[0]


@app.get("/api/contacts")
def contacts(user: dict = Depends(require_user)):
    with db.connect() as conn:
        return contacts_for(conn, user)


def thread_list(conn, user: dict, limit: int = 200) -> list[dict]:
    threads = db.rows(conn.execute(
        """SELECT t.id, t.subject, t.kind, t.student_id, t.updated_at, tm.last_read_at,
                  s.first_name, s.last_name,
                  (SELECT COUNT(*) FROM messages m WHERE m.thread_id = t.id
                     AND m.created_at > tm.last_read_at AND IFNULL(m.sender_id,0) != ?) AS unread
           FROM threads t JOIN thread_members tm ON tm.thread_id = t.id AND tm.user_id = ?
           LEFT JOIN students s ON s.id = t.student_id
           WHERE t.school_id = ? ORDER BY t.updated_at DESC, t.id DESC LIMIT ?""",
        (user["id"], user["id"], user["school_id"], limit)))
    for t in threads:
        last = db.row(conn.execute(
            """SELECT m.body, m.created_at, m.sender_id, u.display_name AS sender_name
               FROM messages m LEFT JOIN users u ON u.id = m.sender_id
               WHERE m.thread_id = ? ORDER BY m.id DESC LIMIT 1""", (t["id"],)))
        t["last"] = last
        t["members"] = db.rows(conn.execute(
            """SELECT u.id, u.display_name AS name, u.role, u.title, u.language FROM thread_members tm
               JOIN users u ON u.id = tm.user_id WHERE tm.thread_id = ? AND u.id != ?""", (t["id"], user["id"])))
        t["student_name"] = f"{t.pop('first_name') or ''} {t.pop('last_name') or ''}".strip() or None
    return threads


@app.get("/api/threads")
def threads(user: dict = Depends(require_user)):
    with db.connect() as conn:
        return thread_list(conn, user)


class ThreadIn(BaseModel):
    recipient_ids: list[int] = Field(min_length=1, max_length=40)
    subject: str = Field(min_length=1, max_length=140)
    body: str = Field(min_length=1, max_length=8000)
    student_id: int | None = None


@app.post("/api/threads")
def create_thread(body: ThreadIn, user: dict = Depends(require_user)):
    with db.connect() as conn:
        allowed = {c["id"] for c in contacts_for(conn, user)}
        if not set(body.recipient_ids) <= allowed:
            raise HTTPException(403, "You can't message one of those people.")
        if body.student_id and body.student_id not in visible_student_ids(conn, user):
            raise HTTPException(404, "Student not found.")
        members = [user["id"], *body.recipient_ids]
        student_id = body.student_id
        copy = conn.execute("SELECT copy_guardians FROM schools WHERE id=?", (user["school_id"],)).fetchone()[0]
        for s in db.rows(conn.execute(
                f"SELECT id FROM students WHERE school_id=? AND user_id IN ({q(len(members))})",
                (user["school_id"], *members))):
            student_id = student_id or s["id"]
            if copy:  # safeguarding: a student's family can see their conversations with staff
                members += [g for g in guardian_ids_of(conn, [s["id"]]) if g not in members]
        tid = open_thread(conn, user["school_id"], members, body.subject.strip(), student_id)
        post_message(conn, tid, user["id"], body.body.strip())
    return {"id": tid}


def thread_member(conn, user: dict, thread_id: int) -> dict:
    t = db.row(conn.execute(
        """SELECT t.* FROM threads t JOIN thread_members tm ON tm.thread_id = t.id
           WHERE t.id = ? AND tm.user_id = ? AND t.school_id = ?""", (thread_id, user["id"], user["school_id"])))
    if not t:
        raise HTTPException(404, "Conversation not found.")
    return t


@app.get("/api/threads/{thread_id}")
def get_thread(thread_id: int, after: int = 0, user: dict = Depends(require_user)):
    with db.connect() as conn:
        t = thread_member(conn, user, thread_id)
        msgs = db.rows(conn.execute(
            """SELECT m.id, m.body, m.created_at, m.sender_id, u.display_name AS sender_name, u.role AS sender_role
               FROM messages m LEFT JOIN users u ON u.id = m.sender_id
               WHERE m.thread_id = ? AND m.id > ? ORDER BY m.id""", (thread_id, after)))
        members = db.rows(conn.execute(
            """SELECT u.id, u.display_name AS name, u.role, u.title, u.language, tm.last_read_at
               FROM thread_members tm JOIN users u ON u.id = tm.user_id WHERE tm.thread_id = ?""", (thread_id,)))
        conn.execute("UPDATE thread_members SET last_read_at = datetime('now') WHERE thread_id=? AND user_id=?",
                     (thread_id, user["id"]))
        student = None
        if t["student_id"]:
            s = db.row(conn.execute("SELECT id, first_name, last_name, grade FROM students WHERE id=?", (t["student_id"],)))
            if s:
                student = {"id": s["id"], "name": full_name(s), "grade": s["grade"]}
    return {"thread": t, "messages": msgs, "members": members, "student": student}


class MessageIn(BaseModel):
    body: str = Field(min_length=1, max_length=8000)


@app.post("/api/threads/{thread_id}/messages")
def send_message(thread_id: int, body: MessageIn, user: dict = Depends(require_user)):
    with db.connect() as conn:
        thread_member(conn, user, thread_id)
        post_message(conn, thread_id, user["id"], body.body.strip())
    return {"ok": True}


@app.get("/api/pulse")
def pulse(user: dict = Depends(require_user)):
    """Cheap poll for live badges."""
    with db.connect() as conn:
        unread = unread_total(conn, user["id"])
        pending = len([p for p in visible_posts(conn, user) if p.get("needs_my_ack")]) if user["role"] == "parent" else 0
    return {"unread": unread, "pending_acks": pending, "uid": user["id"]}


# ───────────────────────── announcements ─────────────────────────

def post_parent_ids(conn, post: dict) -> list[int]:
    if post["audience"] == "teachers":
        return []
    if post["scope"] == "school":
        return [r[0] for r in conn.execute(
            "SELECT id FROM users WHERE school_id=? AND role='parent' AND active=1", (post["school_id"],))]
    if post["scope"] == "grade":
        sids = [r[0] for r in conn.execute("SELECT id FROM students WHERE school_id=? AND grade=?",
                                           (post["school_id"], post["grade"]))]
    else:
        sids = [r[0] for r in conn.execute("SELECT student_id FROM enrollments WHERE class_id=?", (post["class_id"],))]
    return guardian_ids_of(conn, sids)


def visible_posts(conn, user: dict, limit: int = 60) -> list[dict]:
    sid = user["school_id"]
    base = """SELECT p.*, u.display_name AS author_name, u.title AS author_title, u.role AS author_role,
                     c.name AS class_name FROM posts p
              LEFT JOIN users u ON u.id = p.author_id LEFT JOIN classes c ON c.id = p.class_id
              WHERE p.school_id = ? """
    if user["role"] == "admin":
        posts = db.rows(conn.execute(base + "ORDER BY p.pinned DESC, p.created_at DESC LIMIT ?", (sid, limit)))
    elif user["role"] == "teacher":
        cids = visible_class_ids(conn, user)
        posts = db.rows(conn.execute(
            base + f"""AND (p.author_id = ? OR (p.scope='school' AND p.audience IN ('all','teachers'))
                       OR p.scope='grade' OR (p.scope='class' AND p.class_id IN ({q(len(cids))})))
                       ORDER BY p.pinned DESC, p.created_at DESC LIMIT ?""", (sid, user["id"], *cids, limit)))
    else:
        cids = visible_class_ids(conn, user)
        kids = child_ids(conn, user)
        grades = [r[0] for r in conn.execute(f"SELECT DISTINCT grade FROM students WHERE id IN ({q(len(kids))})", tuple(kids))]
        audience = "p.audience = 'all'" if user["role"] == "student" else "p.audience != 'teachers'"
        posts = db.rows(conn.execute(
            base + f"""AND {audience} AND (p.scope='school'
                       OR (p.scope='grade' AND p.grade IN ({q(len(grades))}))
                       OR (p.scope='class' AND p.class_id IN ({q(len(cids))})))
                       ORDER BY p.pinned DESC, p.created_at DESC LIMIT ?""", (sid, *grades, *cids, limit)))
    for p in posts:
        if p["require_ack"]:
            acked = {r[0] for r in conn.execute("SELECT user_id FROM post_acks WHERE post_id=?", (p["id"],))}
            if user["role"] == "parent":
                p["acked"] = user["id"] in acked
                p["needs_my_ack"] = not p["acked"]
            elif user["role"] == "admin" or p["author_id"] == user["id"]:
                targets = post_parent_ids(conn, p)
                p["ack_count"] = len(acked & set(targets))
                p["ack_total"] = len(targets)
        p["can_delete"] = user["role"] == "admin" or p["author_id"] == user["id"]
    return posts


@app.get("/api/posts")
def posts(user: dict = Depends(require_user)):
    with db.connect() as conn:
        return visible_posts(conn, user)


class PostIn(BaseModel):
    scope: str = Field(pattern="^(school|grade|class)$")
    class_id: int | None = None
    grade: int | None = Field(default=None, ge=0, le=12)
    audience: str = Field(default="all", pattern="^(all|parents|teachers)$")
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(default="", max_length=10000)
    urgent: bool = False
    require_ack: bool = False
    pinned: bool = False


@app.post("/api/posts")
def create_post(body: PostIn, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        if body.scope == "class":
            if not body.class_id:
                raise HTTPException(400, "Choose a class.")
            editable_class(conn, user, body.class_id)
        elif user["role"] != "admin":
            raise HTTPException(403, "Teachers post to their own classes. Ask an administrator for school-wide posts.")
        if body.scope == "grade" and body.grade is None:
            raise HTTPException(400, "Choose a grade.")
        pid = conn.execute(
            """INSERT INTO posts (school_id, author_id, scope, class_id, grade, audience, title, body,
                                  urgent, require_ack, pinned) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (user["school_id"], user["id"], body.scope, body.class_id if body.scope == "class" else None,
             body.grade if body.scope == "grade" else None, body.audience, body.title.strip(), body.body.strip(),
             int(body.urgent), int(body.require_ack), int(body.pinned and user["role"] == "admin"))).lastrowid
    return {"id": pid}


@app.delete("/api/posts/{post_id}")
def delete_post(post_id: int, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        p = db.row(conn.execute("SELECT * FROM posts WHERE id=? AND school_id=?", (post_id, user["school_id"])))
        if not p or (user["role"] != "admin" and p["author_id"] != user["id"]):
            raise HTTPException(404, "Post not found.")
        conn.execute("DELETE FROM posts WHERE id=?", (post_id,))
    return {"ok": True}


@app.post("/api/posts/{post_id}/ack")
def ack_post(post_id: int, user: dict = Depends(role("parent"))):
    with db.connect() as conn:
        if post_id not in {p["id"] for p in visible_posts(conn, user, 500)}:
            raise HTTPException(404, "Post not found.")
        conn.execute("INSERT OR IGNORE INTO post_acks (post_id, user_id) VALUES (?,?)", (post_id, user["id"]))
    return {"ok": True}


# ───────────────────────── events ─────────────────────────

def visible_events(conn, user: dict, upcoming_only: bool = True, limit: int = 100) -> list[dict]:
    cids = visible_class_ids(conn, user)
    since = (datetime.now(timezone.utc) - timedelta(hours=6 if upcoming_only else 24 * 60)).strftime("%Y-%m-%dT%H:%M:%SZ")
    evs = db.rows(conn.execute(
        f"""SELECT e.*, c.name AS class_name, u.display_name AS created_by_name FROM events e
            LEFT JOIN classes c ON c.id = e.class_id LEFT JOIN users u ON u.id = e.created_by
            WHERE e.school_id = ? AND (e.class_id IS NULL OR e.class_id IN ({q(len(cids))})) AND e.starts_at >= ?
            ORDER BY e.starts_at LIMIT ?""", (user["school_id"], *cids, since, limit)))
    for e in evs:
        e["can_delete"] = user["role"] == "admin" or e["created_by"] == user["id"]
    return evs


@app.get("/api/events")
def events(user: dict = Depends(require_user)):
    with db.connect() as conn:
        return visible_events(conn, user)


class EventIn(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    description: str = Field(default="", max_length=4000)
    starts_at: str
    location: str = Field(default="", max_length=140)
    class_id: int | None = None


@app.post("/api/events")
def create_event(body: EventIn, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        if body.class_id:
            editable_class(conn, user, body.class_id)
        elif user["role"] != "admin":
            raise HTTPException(403, "Teachers add events to their own classes.")
        eid = conn.execute(
            "INSERT INTO events (school_id, class_id, title, description, starts_at, location, created_by) VALUES (?,?,?,?,?,?,?)",
            (user["school_id"], body.class_id, body.title.strip(), body.description.strip(),
             to_iso(body.starts_at), body.location.strip(), user["id"])).lastrowid
    return {"id": eid}


@app.delete("/api/events/{event_id}")
def delete_event(event_id: int, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        e = db.row(conn.execute("SELECT * FROM events WHERE id=? AND school_id=?", (event_id, user["school_id"])))
        if not e or (user["role"] != "admin" and e["created_by"] != user["id"]):
            raise HTTPException(404, "Event not found.")
        conn.execute("DELETE FROM events WHERE id=?", (event_id,))
    return {"ok": True}


# ───────────────────────── classes, grades, attendance ─────────────────────────

def class_summaries(conn, user: dict) -> list[dict]:
    cids = visible_class_ids(conn, user)
    classes = db.rows(conn.execute(
        f"""SELECT c.*, u.display_name AS teacher_name, u.language AS teacher_language,
                   (SELECT COUNT(*) FROM enrollments e WHERE e.class_id = c.id) AS student_count
            FROM classes c LEFT JOIN users u ON u.id = c.teacher_id
            WHERE c.id IN ({q(len(cids))}) ORDER BY c.grade, c.name""", tuple(cids)))
    if user["role"] == "parent":
        kids = child_ids(conn, user)
        for c in classes:
            c["children"] = [full_name(s) for s in db.rows(conn.execute(
                f"""SELECT s.first_name, s.last_name FROM enrollments e JOIN students s ON s.id = e.student_id
                    WHERE e.class_id = ? AND s.id IN ({q(len(kids))})""", (c["id"], *kids)))]
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for c in classes:
        c["attendance_taken_today"] = bool(conn.execute(
            "SELECT 1 FROM attendance WHERE class_id=? AND day=? LIMIT 1", (c["id"], today)).fetchone())
    return classes


@app.get("/api/classes")
def classes(user: dict = Depends(require_user)):
    with db.connect() as conn:
        return class_summaries(conn, user)


def pct(score, max_points):
    if score is None or not max_points:
        return None
    return round(100 * score / max_points, 1)


@app.get("/api/classes/{class_id}")
def class_detail(class_id: int, user: dict = Depends(require_user)):
    with db.connect() as conn:
        cls = get_class(conn, user, class_id)
        allowed = set(visible_student_ids(conn, user))
        students = [s for s in db.rows(conn.execute(
            """SELECT s.* FROM enrollments e JOIN students s ON s.id = e.student_id
               WHERE e.class_id = ? ORDER BY s.last_name, s.first_name""", (class_id,))) if s["id"] in allowed]
        for s in students:
            s["name"] = full_name(s)
            if user["role"] in STAFF:
                s["account"] = account_of(conn, s.get("user_id"))
                s["guardians"] = db.rows(conn.execute(
                    """SELECT u.id, u.display_name AS name, u.language, u.email, u.phone, g.relation, u.last_login
                       FROM guardians g JOIN users u ON u.id = g.parent_id WHERE g.student_id = ? AND u.active=1""",
                    (s["id"],)))
        assignments = db.rows(conn.execute(
            "SELECT * FROM assignments WHERE class_id = ? ORDER BY due_date DESC, id DESC", (class_id,)))
        sids = [s["id"] for s in students]
        grades = db.rows(conn.execute(
            f"""SELECT g.* FROM grades g JOIN assignments a ON a.id = g.assignment_id
                WHERE a.class_id = ? AND g.student_id IN ({q(len(sids))})""", (class_id, *sids)))
        maxes = {a["id"]: a["max_points"] for a in assignments}
        for s in students:
            mine = [g for g in grades if g["student_id"] == s["id"] and g["score"] is not None]
            earned = sum(g["score"] for g in mine)
            possible = sum(maxes[g["assignment_id"]] for g in mine)
            s["average"] = round(100 * earned / possible, 1) if possible else None
            att = db.rows(conn.execute(
                "SELECT status FROM attendance WHERE class_id=? AND student_id=? AND day >= date('now','-30 days')",
                (class_id, s["id"])))
            s["attendance_rate"] = round(100 * sum(a["status"] in ("present", "tardy") for a in att) / len(att)) if att else None
        posts_ = [p for p in visible_posts(conn, user) if p["class_id"] == class_id]
        evs = [e for e in visible_events(conn, user) if e["class_id"] == class_id]
    return {"class": cls, "students": students, "assignments": assignments, "grades": grades,
            "posts": posts_, "events": evs, "can_edit": user["role"] in STAFF}


class AssignmentIn(BaseModel):
    title: str = Field(min_length=1, max_length=140)
    category: str = Field(default="Homework", max_length=40)
    due_date: str = Field(default="", max_length=10)
    max_points: float = Field(default=100, gt=0, le=10000)
    description: str = Field(default="", max_length=4000)


@app.post("/api/classes/{class_id}/assignments")
def create_assignment(class_id: int, body: AssignmentIn, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        editable_class(conn, user, class_id)
        if body.due_date:
            check_day(body.due_date)
        aid = conn.execute(
            "INSERT INTO assignments (class_id, title, category, due_date, max_points, description) VALUES (?,?,?,?,?,?)",
            (class_id, body.title.strip(), body.category.strip() or "Homework", body.due_date,
             body.max_points, body.description.strip())).lastrowid
    return {"id": aid}


def editable_assignment(conn, user: dict, assignment_id: int) -> dict:
    a = db.row(conn.execute("SELECT * FROM assignments WHERE id=?", (assignment_id,)))
    if not a:
        raise HTTPException(404, "Assignment not found.")
    cls = editable_class(conn, user, a["class_id"])
    return {**a, "class_name": cls["name"]}


@app.delete("/api/assignments/{assignment_id}")
def delete_assignment(assignment_id: int, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        editable_assignment(conn, user, assignment_id)
        conn.execute("DELETE FROM assignments WHERE id=?", (assignment_id,))
    return {"ok": True}


class GradeIn(BaseModel):
    student_id: int
    score: float | None = Field(default=None, ge=0, le=100000)
    comment: str = Field(default="", max_length=2000)


class GradesIn(BaseModel):
    grades: list[GradeIn] = Field(max_length=500)
    notify_low: bool = False


@app.put("/api/assignments/{assignment_id}/grades")
def save_grades(assignment_id: int, body: GradesIn, user: dict = Depends(role("admin", "teacher"))):
    with db.connect() as conn:
        a = editable_assignment(conn, user, assignment_id)
        enrolled = {r[0] for r in conn.execute("SELECT student_id FROM enrollments WHERE class_id=?", (a["class_id"],))}
        notified = 0
        for g in body.grades:
            if g.student_id not in enrolled:
                continue
            conn.execute(
                """INSERT INTO grades (assignment_id, student_id, score, comment, updated_at)
                   VALUES (?,?,?,?,datetime('now'))
                   ON CONFLICT(assignment_id, student_id) DO UPDATE SET score=excluded.score,
                   comment=excluded.comment, updated_at=excluded.updated_at""",
                (assignment_id, g.student_id, g.score, g.comment.strip()))
            p = pct(g.score, a["max_points"])
            if body.notify_low and p is not None and p < 70:
                s = db.row(conn.execute("SELECT * FROM students WHERE id=?", (g.student_id,)))
                parents = guardian_ids_of(conn, [g.student_id])
                if parents:
                    tid = open_thread(conn, user["school_id"], [user["id"], *parents],
                                      f"Progress check-in · {full_name(s)}", g.student_id, "progress", reuse=True)
                    post_message(conn, tid, user["id"],
                                 f"Hi! A quick heads-up: {s['first_name']} scored {g.score:g}/{a['max_points']:g} "
                                 f"({p:g}%) on “{a['title']}” in {a['class_name']}."
                                 + (f" Note: {g.comment.strip()}" if g.comment.strip() else "")
                                 + " I'd love to work together on this — reply here any time.")
                    notified += 1
    return {"ok": True, "notified": notified}


@app.get("/api/classes/{class_id}/attendance")
def get_attendance(class_id: int, day: str, user: dict = Depends(role("admin", "teacher"))):
    check_day(day)
    with db.connect() as conn:
        editable_class(conn, user, class_id)
        return db.rows(conn.execute("SELECT student_id, status, note FROM attendance WHERE class_id=? AND day=?",
                                    (class_id, day)))


class AttendanceRec(BaseModel):
    student_id: int
    status: str = Field(pattern="^(present|absent|tardy|excused)$")
    note: str = Field(default="", max_length=400)


class AttendanceIn(BaseModel):
    day: str
    records: list[AttendanceRec] = Field(max_length=500)
    notify: bool = True


@app.put("/api/classes/{class_id}/attendance")
def save_attendance(class_id: int, body: AttendanceIn, user: dict = Depends(role("admin", "teacher"))):
    check_day(body.day)
    notified = 0
    with db.connect() as conn:
        cls = editable_class(conn, user, class_id)
        enrolled = {r[0] for r in conn.execute("SELECT student_id FROM enrollments WHERE class_id=?", (class_id,))}
        before = {r["student_id"]: r["status"] for r in db.rows(conn.execute(
            "SELECT student_id, status FROM attendance WHERE class_id=? AND day=?", (class_id, body.day)))}
        for r in body.records:
            if r.student_id not in enrolled:
                continue
            conn.execute(
                """INSERT INTO attendance (class_id, student_id, day, status, note) VALUES (?,?,?,?,?)
                   ON CONFLICT(class_id, student_id, day) DO UPDATE SET status=excluded.status, note=excluded.note""",
                (class_id, r.student_id, body.day, r.status, r.note.strip()))
            # Tell the family the moment a child is marked absent or late (once per change).
            if body.notify and r.status in ("absent", "tardy") and before.get(r.student_id) != r.status:
                s = db.row(conn.execute("SELECT * FROM students WHERE id=?", (r.student_id,)))
                parents = guardian_ids_of(conn, [r.student_id])
                if parents:
                    tid = open_thread(conn, user["school_id"], [user["id"], *parents],
                                      f"Attendance · {full_name(s)}", r.student_id, "attendance", reuse=True)
                    word = "absent from" if r.status == "absent" else "late to"
                    post_message(conn, tid, user["id"],
                                 f"{s['first_name']} was marked {word} {cls['name']} on {body.day}."
                                 + (f" Note: {r.note.strip()}" if r.note.strip() else "")
                                 + " If this is unexpected, please reply here and let us know.")
                    notified += 1
    return {"ok": True, "notified": notified}


# ───────────────────────── students ─────────────────────────

def student_profile(conn, user: dict, student_id: int) -> dict:
    if student_id not in visible_student_ids(conn, user):
        raise HTTPException(404, "Student not found.")
    s = db.row(conn.execute("SELECT * FROM students WHERE id=?", (student_id,)))
    s["name"] = full_name(s)
    if user["role"] == "teacher":
        mine = set(visible_class_ids(conn, user))
    else:
        mine = None
    classes = db.rows(conn.execute(
        """SELECT c.id, c.name, c.subject, c.room, c.schedule, c.teacher_id, u.display_name AS teacher_name,
                  u.language AS teacher_language
           FROM enrollments e JOIN classes c ON c.id = e.class_id LEFT JOIN users u ON u.id = c.teacher_id
           WHERE e.student_id = ? ORDER BY c.name""", (student_id,)))
    if mine is not None:
        classes = [c for c in classes if c["id"] in mine]
    total_e = total_p = 0
    for c in classes:
        rows_ = db.rows(conn.execute(
            """SELECT a.id, a.title, a.category, a.due_date, a.max_points, g.score, g.comment, g.updated_at
               FROM assignments a LEFT JOIN grades g ON g.assignment_id = a.id AND g.student_id = ?
               WHERE a.class_id = ? ORDER BY a.due_date DESC, a.id DESC""", (student_id, c["id"])))
        graded = [r for r in rows_ if r["score"] is not None]
        e, p = sum(r["score"] for r in graded), sum(r["max_points"] for r in graded)
        total_e, total_p = total_e + e, total_p + p
        c["average"] = round(100 * e / p, 1) if p else None
        c["assignments"] = rows_
    cids = [c["id"] for c in classes]
    attendance = db.rows(conn.execute(
        f"""SELECT a.day, a.status, a.note, c.name AS class_name FROM attendance a JOIN classes c ON c.id = a.class_id
            WHERE a.student_id = ? AND a.class_id IN ({q(len(cids))}) ORDER BY a.day DESC LIMIT 120""",
        (student_id, *cids)))
    recent = [a for a in attendance if a["day"] >= (datetime.now(timezone.utc) - timedelta(days=30)).strftime("%Y-%m-%d")]
    rate = round(100 * sum(a["status"] in ("present", "tardy") for a in recent) / len(recent)) if recent else None
    out = {**s, "classes": classes, "attendance": attendance, "attendance_rate": rate,
           "average": round(100 * total_e / total_p, 1) if total_p else None}
    if user["role"] in STAFF:
        out["guardians"] = db.rows(conn.execute(
            """SELECT u.id, u.display_name AS name, u.email, u.phone, u.language, u.last_login, g.relation
               FROM guardians g JOIN users u ON u.id = g.parent_id WHERE g.student_id = ?""", (student_id,)))
        out["account"] = account_of(conn, s.get("user_id"))
    else:
        out.pop("notes", None)  # staff-only notes
    out.pop("user_id", None)
    return out


def account_of(conn, user_id) -> dict | None:
    if not user_id:
        return None
    return db.row(conn.execute("SELECT id, username, active, last_login, language FROM users WHERE id=?", (user_id,)))


def planner_rows(conn, student_id: int) -> list[dict]:
    rows_ = db.rows(conn.execute(
        """SELECT a.id, a.title, a.category, a.due_date, a.max_points, a.description, c.id AS class_id,
                  c.name AS class_name, u.display_name AS teacher_name, g.score, g.comment, g.updated_at AS graded_at
           FROM enrollments e JOIN classes c ON c.id = e.class_id JOIN assignments a ON a.class_id = c.id
           LEFT JOIN users u ON u.id = c.teacher_id
           LEFT JOIN grades g ON g.assignment_id = a.id AND g.student_id = e.student_id
           WHERE e.student_id = ? ORDER BY a.due_date, a.id""", (student_id,)))
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    for r in rows_:
        r["status"] = ("graded" if r["score"] is not None else
                       "upcoming" if (r["due_date"] or "9999") >= today else "awaiting")
    return rows_


@app.get("/api/planner")
def planner(user: dict = Depends(role("student"))):
    with db.connect() as conn:
        sid = own_student_id(conn, user)
        return planner_rows(conn, sid) if sid else []


@app.get("/api/students/{student_id}")
def get_student(student_id: int, user: dict = Depends(require_user)):
    with db.connect() as conn:
        return student_profile(conn, user, student_id)


@app.get("/api/students")
def students_list(user: dict = Depends(require_user)):
    with db.connect() as conn:
        ids = visible_student_ids(conn, user)
        rows_ = db.rows(conn.execute(
            f"SELECT id, first_name, last_name, grade FROM students WHERE id IN ({q(len(ids))}) "
            "ORDER BY grade, last_name, first_name", tuple(ids)))
    return [{"id": r["id"], "name": full_name(r), "grade": r["grade"]} for r in rows_]


@app.get("/api/children")
def children(user: dict = Depends(role("parent"))):
    with db.connect() as conn:
        return [student_profile(conn, user, sid) for sid in child_ids(conn, user)]


# ───────────────────────── conferences ─────────────────────────

def slot_rows(conn, where: str, args: tuple) -> list[dict]:
    return db.rows(conn.execute(
        f"""SELECT cs.*, t.display_name AS teacher_name, t.title AS teacher_title, p.display_name AS parent_name,
                   s.first_name, s.last_name
            FROM conference_slots cs JOIN users t ON t.id = cs.teacher_id
            LEFT JOIN users p ON p.id = cs.parent_id LEFT JOIN students s ON s.id = cs.student_id
            WHERE {where} ORDER BY cs.starts_at""", args))


@app.get("/api/conferences")
def conferences(user: dict = Depends(require_user)):
    since = (datetime.now(timezone.utc) - timedelta(hours=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
    if user["role"] == "student":
        return {"slots": [], "children": []}
    with db.connect() as conn:
        if user["role"] == "teacher":
            slots = slot_rows(conn, "cs.teacher_id = ? AND cs.starts_at >= ?", (user["id"], since))
            children_ = []
        elif user["role"] == "admin":
            slots = slot_rows(conn, "cs.school_id = ? AND cs.starts_at >= ?", (user["school_id"], since))
            children_ = []
        else:
            kids = child_ids(conn, user)
            teacher_ids = [r[0] for r in conn.execute(
                f"""SELECT DISTINCT c.teacher_id FROM enrollments e JOIN classes c ON c.id = e.class_id
                    WHERE e.student_id IN ({q(len(kids))}) AND c.teacher_id IS NOT NULL""", tuple(kids))]
            slots = slot_rows(
                conn, f"cs.starts_at >= ? AND ((cs.teacher_id IN ({q(len(teacher_ids))}) AND cs.parent_id IS NULL) "
                      f"OR cs.parent_id = ?)", (since, *teacher_ids, user["id"]))
            children_ = []
            for sid in kids:
                s = db.row(conn.execute("SELECT id, first_name, last_name FROM students WHERE id=?", (sid,)))
                tids = [r[0] for r in conn.execute(
                    "SELECT DISTINCT c.teacher_id FROM enrollments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=?", (sid,))]
                children_.append({"id": sid, "name": full_name(s), "teacher_ids": tids})
        for sl in slots:
            sl["student_name"] = f"{sl.pop('first_name') or ''} {sl.pop('last_name') or ''}".strip() or None
            sl["mine"] = sl["parent_id"] == user["id"]
            if user["role"] == "parent" and not sl["mine"]:
                sl["parent_name"] = None
    return {"slots": slots, "children": children_}


class SlotsIn(BaseModel):
    start: str
    count: int = Field(default=4, ge=1, le=40)
    minutes: int = Field(default=15, ge=5, le=120)
    gap: int = Field(default=0, ge=0, le=60)
    mode: str = Field(default="In person", max_length=40)
    location: str = Field(default="", max_length=140)


@app.post("/api/conferences/slots")
def create_slots(body: SlotsIn, user: dict = Depends(role("teacher"))):
    start = datetime.fromisoformat(to_iso(body.start).replace("Z", "+00:00"))
    with db.connect() as conn:
        for i in range(body.count):
            t = start + timedelta(minutes=i * (body.minutes + body.gap))
            conn.execute(
                "INSERT INTO conference_slots (school_id, teacher_id, starts_at, minutes, mode, location) VALUES (?,?,?,?,?,?)",
                (user["school_id"], user["id"], t.strftime("%Y-%m-%dT%H:%M:%SZ"), body.minutes,
                 body.mode.strip() or "In person", body.location.strip()))
    return {"ok": True}


class BookIn(BaseModel):
    student_id: int
    note: str = Field(default="", max_length=1000)


@app.post("/api/conferences/{slot_id}/book")
def book_slot(slot_id: int, body: BookIn, user: dict = Depends(role("parent"))):
    with db.connect() as conn:
        sl = db.row(conn.execute("SELECT * FROM conference_slots WHERE id=? AND school_id=?", (slot_id, user["school_id"])))
        if not sl or sl["parent_id"] or sl["starts_at"] < now_iso():
            raise HTTPException(409, "That time was just taken. Please pick another.")
        if body.student_id not in child_ids(conn, user):
            raise HTTPException(404, "Student not found.")
        teaches = conn.execute(
            "SELECT 1 FROM enrollments e JOIN classes c ON c.id=e.class_id WHERE e.student_id=? AND c.teacher_id=?",
            (body.student_id, sl["teacher_id"])).fetchone()
        if not teaches:
            raise HTTPException(400, "That teacher doesn't teach this child.")
        conn.execute("UPDATE conference_slots SET parent_id=?, student_id=?, note=? WHERE id=? AND parent_id IS NULL",
                     (user["id"], body.student_id, body.note.strip(), slot_id))
        s = db.row(conn.execute("SELECT * FROM students WHERE id=?", (body.student_id,)))
        tid = open_thread(conn, user["school_id"], [user["id"], sl["teacher_id"]],
                          f"Conference · {full_name(s)}", body.student_id, "conference", reuse=True)
        post_message(conn, tid, user["id"],
                     f"I booked a {sl['minutes']}-minute conference ({sl['mode']}) for [[time:{sl['starts_at']}]]."
                     + (f" Topics I'd like to cover: {body.note.strip()}" if body.note.strip() else ""))
    return {"ok": True}


@app.post("/api/conferences/{slot_id}/cancel")
def cancel_slot(slot_id: int, user: dict = Depends(require_user)):
    with db.connect() as conn:
        sl = db.row(conn.execute("SELECT * FROM conference_slots WHERE id=? AND school_id=?", (slot_id, user["school_id"])))
        if not sl:
            raise HTTPException(404, "Slot not found.")
        if user["role"] == "parent":
            if sl["parent_id"] != user["id"]:
                raise HTTPException(404, "Slot not found.")
            conn.execute("UPDATE conference_slots SET parent_id=NULL, student_id=NULL, note='' WHERE id=?", (slot_id,))
        elif user["role"] == "admin" or sl["teacher_id"] == user["id"]:
            if sl["parent_id"]:
                s = db.row(conn.execute("SELECT * FROM students WHERE id=?", (sl["student_id"],)))
                tid = open_thread(conn, user["school_id"], [user["id"], sl["parent_id"]],
                                  f"Conference · {full_name(s) if s else 'update'}", sl["student_id"], "conference", reuse=True)
                post_message(conn, tid, user["id"],
                             f"I'm sorry, I had to cancel our conference on [[time:{sl['starts_at']}]]. "
                             "Please pick another time that works for you.")
            conn.execute("DELETE FROM conference_slots WHERE id=?", (slot_id,))
        else:
            raise HTTPException(404, "Slot not found.")
    return {"ok": True}


# ───────────────────────── dashboard ─────────────────────────

@app.get("/api/dashboard")
def dashboard(user: dict = Depends(require_user)):
    with db.connect() as conn:
        out = {
            "unread": unread_total(conn, user["id"]),
            "threads": thread_list(conn, user, 5),
            "posts": visible_posts(conn, user, 6),
            "events": visible_events(conn, user, True, 6),
        }
        upcoming = now_iso()
        if user["role"] == "parent":
            out["children"] = [student_profile(conn, user, sid) for sid in child_ids(conn, user)]
            out["conferences"] = slot_rows(conn, "cs.parent_id = ? AND cs.starts_at >= ?", (user["id"], upcoming))
            out["pending_acks"] = [p for p in visible_posts(conn, user, 200) if p.get("needs_my_ack")]
        elif user["role"] == "teacher":
            out["classes"] = class_summaries(conn, user)
            out["conferences"] = slot_rows(conn, "cs.teacher_id = ? AND cs.starts_at >= ? AND cs.parent_id IS NOT NULL",
                                           (user["id"], upcoming))
            sids = visible_student_ids(conn, user)
            parents = guardian_ids_of(conn, sids)
            reached = conn.execute(
                f"""SELECT COUNT(DISTINCT tm2.user_id) FROM thread_members tm
                    JOIN thread_members tm2 ON tm2.thread_id = tm.thread_id
                    WHERE tm.user_id = ? AND tm2.user_id IN ({q(len(parents))})""", (user["id"], *parents)).fetchone()[0]
            out["stats"] = {"students": len(sids), "families": len(parents), "families_reached": reached}
        elif user["role"] == "student":
            sid = own_student_id(conn, user)
            out["profile"] = student_profile(conn, user, sid) if sid else None
            rows_ = planner_rows(conn, sid) if sid else []
            out["due"] = [r for r in rows_ if r["status"] == "upcoming"][:6]
            out["recent"] = sorted([r for r in rows_ if r["status"] == "graded"], key=lambda r: r["graded_at"] or "", reverse=True)[:5]
        else:
            sid = user["school_id"]
            count = lambda sql, *a: conn.execute(sql, a).fetchone()[0]  # noqa: E731
            parents_total = count("SELECT COUNT(*) FROM users WHERE school_id=? AND role='parent' AND active=1", sid)
            parents_active = count("SELECT COUNT(*) FROM users WHERE school_id=? AND role='parent' AND active=1 AND last_login IS NOT NULL", sid)
            att = db.rows(conn.execute(
                """SELECT a.status FROM attendance a JOIN classes c ON c.id = a.class_id
                   WHERE c.school_id = ? AND a.day >= date('now','-7 days')""", (sid,)))
            msgs_week = count("""SELECT COUNT(*) FROM messages m JOIN threads t ON t.id = m.thread_id
                                 WHERE t.school_id=? AND m.created_at >= datetime('now','-7 days')""", sid)
            by_grade = db.rows(conn.execute(
                "SELECT grade, COUNT(*) AS n FROM students WHERE school_id=? GROUP BY grade ORDER BY grade", (sid,)))
            days = db.rows(conn.execute(
                """SELECT date(m.created_at) AS day, COUNT(*) AS n FROM messages m JOIN threads t ON t.id = m.thread_id
                   WHERE t.school_id=? AND m.created_at >= date('now','-13 days') GROUP BY day ORDER BY day""", (sid,)))
            out["stats"] = {
                "students": count("SELECT COUNT(*) FROM students WHERE school_id=?", sid),
                "teachers": count("SELECT COUNT(*) FROM users WHERE school_id=? AND role='teacher' AND active=1", sid),
                "parents": parents_total,
                "parents_active": parents_active,
                "classes": count("SELECT COUNT(*) FROM classes WHERE school_id=?", sid),
                "messages_week": msgs_week,
                "attendance_rate": round(100 * sum(a["status"] in ("present", "tardy") for a in att) / len(att)) if att else None,
                "by_grade": by_grade,
                "messages_by_day": days,
                "student_logins": count("SELECT COUNT(*) FROM students s JOIN users u ON u.id = s.user_id WHERE s.school_id=? AND u.active=1", sid),
                "students_eligible": count("SELECT COUNT(*) FROM students WHERE school_id=? AND grade >= ?", sid, STUDENT_MIN_GRADE),
                "conferences_booked": count("SELECT COUNT(*) FROM conference_slots WHERE school_id=? AND parent_id IS NOT NULL AND starts_at >= ?", sid, upcoming),
            }
    return out


# ───────────────────────── administration ─────────────────────────

@app.get("/api/admin/users")
def admin_users(role_: str = Query("", alias="role"), user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        args: tuple = (user["school_id"],)
        sql = """SELECT id, role, username, display_name, title, email, phone, language, active, last_login,
                        must_change_pw, created_at FROM users WHERE school_id = ?"""
        if role_ in ("admin", "teacher", "parent", "student"):
            sql += " AND role = ?"
            args += (role_,)
        users = db.rows(conn.execute(sql + " ORDER BY role, display_name", args))
        for u in users:
            if u["role"] == "parent":
                u["children"] = db.rows(conn.execute(
                    """SELECT s.id, s.first_name, s.last_name, s.grade, g.relation FROM guardians g
                       JOIN students s ON s.id = g.student_id WHERE g.parent_id = ?""", (u["id"],)))
            elif u["role"] == "teacher":
                u["classes"] = db.rows(conn.execute("SELECT id, name, grade FROM classes WHERE teacher_id=?", (u["id"],)))
            elif u["role"] == "student":
                u["student"] = db.row(conn.execute(
                    "SELECT id, first_name, last_name, grade, student_no FROM students WHERE user_id=?", (u["id"],)))
    return users


class UserIn(BaseModel):
    role: str = Field(pattern="^(admin|teacher|parent|student)$")
    display_name: str = Field(min_length=1, max_length=80)
    title: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=120)
    phone: str = Field(default="", max_length=40)
    language: str = Field(default="English", max_length=40)
    student_ids: list[int] = Field(default_factory=list, max_length=20)
    relation: str = Field(default="Parent", max_length=40)
    student_id: int | None = None  # for a student login: their student record


@app.post("/api/admin/users")
def admin_create_user(body: UserIn, user: dict = Depends(role("admin"))):
    password = generate_password()
    with db.connect() as conn:
        if body.role == "student":
            st = db.row(conn.execute("SELECT * FROM students WHERE id=? AND school_id=?", (body.student_id or 0, user["school_id"])))
            if not st:
                raise HTTPException(400, "Choose which student this login is for.")
            if st["grade"] < STUDENT_MIN_GRADE:
                raise HTTPException(400, f"Student logins are for grades {STUDENT_MIN_GRADE}–12.")
            if st["user_id"] and conn.execute("SELECT 1 FROM users WHERE id=?", (st["user_id"],)).fetchone():
                raise HTTPException(409, f"{full_name(st)} already has a login. Reset its password instead.")
        username = unique_username(conn, slug(body.display_name))
        uid = conn.execute(
            """INSERT INTO users (school_id, role, username, display_name, title, email, phone, language, pw_hash, must_change_pw)
               VALUES (?,?,?,?,?,?,?,?,?,1)""",
            (user["school_id"], body.role, username, body.display_name.strip(), body.title.strip(),
             body.email.strip(), body.phone.strip(), body.language.strip() or "English",
             hash_password(password))).lastrowid
        if body.role == "parent":
            set_children(conn, user, uid, body.student_ids, body.relation)
        elif body.role == "student":
            conn.execute("UPDATE students SET user_id=? WHERE id=?", (uid, body.student_id))
    return {"id": uid, "username": username, "password": password}


def set_children(conn, user: dict, parent_id: int, student_ids: list[int], relation: str = "Parent") -> None:
    valid = {r[0] for r in conn.execute("SELECT id FROM students WHERE school_id=?", (user["school_id"],))}
    conn.execute("DELETE FROM guardians WHERE parent_id=?", (parent_id,))
    conn.executemany("INSERT OR IGNORE INTO guardians (parent_id, student_id, relation) VALUES (?,?,?)",
                     [(parent_id, s, relation.strip() or "Parent") for s in student_ids if s in valid])


def admin_target(conn, user: dict, user_id: int) -> dict:
    u = db.row(conn.execute("SELECT * FROM users WHERE id=? AND school_id=?", (user_id, user["school_id"])))
    if not u:
        raise HTTPException(404, "Account not found.")
    return u


class UserPatch(BaseModel):
    display_name: str = Field(min_length=1, max_length=80)
    title: str = Field(default="", max_length=80)
    email: str = Field(default="", max_length=120)
    phone: str = Field(default="", max_length=40)
    language: str = Field(default="English", max_length=40)
    active: bool = True
    student_ids: list[int] | None = None


@app.patch("/api/admin/users/{user_id}")
def admin_update_user(user_id: int, body: UserPatch, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        target = admin_target(conn, user, user_id)
        if target["id"] == user["id"] and not body.active:
            raise HTTPException(400, "You can't deactivate your own account.")
        conn.execute("UPDATE users SET display_name=?, title=?, email=?, phone=?, language=?, active=? WHERE id=?",
                     (body.display_name.strip(), body.title.strip(), body.email.strip(), body.phone.strip(),
                      body.language.strip() or "English", int(body.active), user_id))
        if not body.active:
            conn.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
        if target["role"] == "parent" and body.student_ids is not None:
            set_children(conn, user, user_id, body.student_ids)
    return {"ok": True}


@app.post("/api/admin/users/{user_id}/reset-password")
def admin_reset_password(user_id: int, user: dict = Depends(role("admin"))):
    password = generate_password()
    with db.connect() as conn:
        target = admin_target(conn, user, user_id)
        if target["id"] == user["id"]:
            raise HTTPException(400, "Change your own password from Account.")
        conn.execute("UPDATE users SET pw_hash=?, must_change_pw=1 WHERE id=?", (hash_password(password), user_id))
        conn.execute("DELETE FROM sessions WHERE user_id=?", (user_id,))
    return {"username": target["username"], "password": password}


@app.get("/api/admin/students")
def admin_students(user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        students = db.rows(conn.execute(
            "SELECT * FROM students WHERE school_id=? ORDER BY grade, last_name, first_name", (user["school_id"],)))
        for s in students:
            s["guardians"] = db.rows(conn.execute(
                """SELECT u.id, u.display_name AS name, g.relation, u.last_login FROM guardians g
                   JOIN users u ON u.id = g.parent_id WHERE g.student_id=?""", (s["id"],)))
            s["class_ids"] = [r[0] for r in conn.execute("SELECT class_id FROM enrollments WHERE student_id=?", (s["id"],))]
            s["account"] = account_of(conn, s.pop("user_id", None))
    return students


class StudentIn(BaseModel):
    first_name: str = Field(min_length=1, max_length=60)
    last_name: str = Field(default="", max_length=60)
    grade: int = Field(ge=0, le=12)
    student_no: str = Field(default="", max_length=40)
    dob: str = Field(default="", max_length=10)
    notes: str = Field(default="", max_length=2000)
    class_ids: list[int] = Field(default_factory=list, max_length=40)
    guardian_ids: list[int] = Field(default_factory=list, max_length=10)


def apply_student_links(conn, user: dict, student_id: int, body: StudentIn) -> None:
    valid_c = {r[0] for r in conn.execute("SELECT id FROM classes WHERE school_id=?", (user["school_id"],))}
    valid_p = {r[0] for r in conn.execute("SELECT id FROM users WHERE school_id=? AND role='parent'", (user["school_id"],))}
    conn.execute("DELETE FROM enrollments WHERE student_id=?", (student_id,))
    conn.executemany("INSERT OR IGNORE INTO enrollments (class_id, student_id) VALUES (?,?)",
                     [(c, student_id) for c in body.class_ids if c in valid_c])
    keep = [p for p in body.guardian_ids if p in valid_p]
    conn.execute(f"DELETE FROM guardians WHERE student_id=? AND parent_id NOT IN ({q(len(keep))})", (student_id, *keep))
    conn.executemany("INSERT OR IGNORE INTO guardians (parent_id, student_id) VALUES (?,?)", [(p, student_id) for p in keep])


@app.post("/api/admin/students")
def admin_create_student(body: StudentIn, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        sid = conn.execute(
            "INSERT INTO students (school_id, first_name, last_name, grade, student_no, dob, notes) VALUES (?,?,?,?,?,?,?)",
            (user["school_id"], body.first_name.strip(), body.last_name.strip(), body.grade,
             body.student_no.strip(), body.dob.strip(), body.notes.strip())).lastrowid
        apply_student_links(conn, user, sid, body)
    return {"id": sid}


@app.patch("/api/admin/students/{student_id}")
def admin_update_student(student_id: int, body: StudentIn, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        if not conn.execute("SELECT 1 FROM students WHERE id=? AND school_id=?", (student_id, user["school_id"])).fetchone():
            raise HTTPException(404, "Student not found.")
        conn.execute("UPDATE students SET first_name=?, last_name=?, grade=?, student_no=?, dob=?, notes=? WHERE id=?",
                     (body.first_name.strip(), body.last_name.strip(), body.grade, body.student_no.strip(),
                      body.dob.strip(), body.notes.strip(), student_id))
        apply_student_links(conn, user, student_id, body)
        if body.grade < STUDENT_MIN_GRADE:  # moved below grade 6: switch their own login off
            uid = conn.execute("SELECT user_id FROM students WHERE id=?", (student_id,)).fetchone()[0]
            if uid:
                conn.execute("UPDATE users SET active=0 WHERE id=?", (uid,))
                conn.execute("DELETE FROM sessions WHERE user_id=?", (uid,))
    return {"ok": True}


@app.delete("/api/admin/students/{student_id}")
def admin_delete_student(student_id: int, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        uid = conn.execute("SELECT user_id FROM students WHERE id=? AND school_id=?", (student_id, user["school_id"])).fetchone()
        conn.execute("DELETE FROM students WHERE id=? AND school_id=?", (student_id, user["school_id"]))
        if uid and uid[0]:
            conn.execute("DELETE FROM users WHERE id=? AND role='student'", (uid[0],))
    return {"ok": True}


class ClassIn(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    subject: str = Field(default="", max_length=60)
    grade: int = Field(ge=0, le=12)
    teacher_id: int | None = None
    room: str = Field(default="", max_length=40)
    schedule: str = Field(default="", max_length=80)
    student_ids: list[int] = Field(default_factory=list, max_length=400)


def apply_class(conn, user: dict, class_id: int, body: ClassIn) -> None:
    if body.teacher_id and not conn.execute(
            "SELECT 1 FROM users WHERE id=? AND school_id=? AND role='teacher'", (body.teacher_id, user["school_id"])).fetchone():
        raise HTTPException(400, "Pick a teacher from this school.")
    valid = {r[0] for r in conn.execute("SELECT id FROM students WHERE school_id=?", (user["school_id"],))}
    conn.execute("DELETE FROM enrollments WHERE class_id=?", (class_id,))
    conn.executemany("INSERT OR IGNORE INTO enrollments (class_id, student_id) VALUES (?,?)",
                     [(class_id, s) for s in body.student_ids if s in valid])


@app.post("/api/admin/classes")
def admin_create_class(body: ClassIn, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        cid = conn.execute(
            "INSERT INTO classes (school_id, name, subject, grade, teacher_id, room, schedule) VALUES (?,?,?,?,?,?,?)",
            (user["school_id"], body.name.strip(), body.subject.strip(), body.grade, body.teacher_id,
             body.room.strip(), body.schedule.strip())).lastrowid
        apply_class(conn, user, cid, body)
    return {"id": cid}


@app.patch("/api/admin/classes/{class_id}")
def admin_update_class(class_id: int, body: ClassIn, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        if not conn.execute("SELECT 1 FROM classes WHERE id=? AND school_id=?", (class_id, user["school_id"])).fetchone():
            raise HTTPException(404, "Class not found.")
        apply_class(conn, user, class_id, body)
        conn.execute("UPDATE classes SET name=?, subject=?, grade=?, teacher_id=?, room=?, schedule=? WHERE id=?",
                     (body.name.strip(), body.subject.strip(), body.grade, body.teacher_id, body.room.strip(),
                      body.schedule.strip(), class_id))
    return {"ok": True}


@app.delete("/api/admin/classes/{class_id}")
def admin_delete_class(class_id: int, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        conn.execute("DELETE FROM classes WHERE id=? AND school_id=?", (class_id, user["school_id"]))
    return {"ok": True}


class SchoolIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    country: str = Field(default="", max_length=80)
    city: str = Field(default="", max_length=80)
    timezone: str = Field(default="UTC", max_length=60)
    language: str = Field(default="English", max_length=40)
    motto: str = Field(default="", max_length=200)
    quiet_start: str = Field(default="21:00", pattern=r"^\d{2}:\d{2}$")
    quiet_end: str = Field(default="07:00", pattern=r"^\d{2}:\d{2}$")
    copy_guardians: bool = True


@app.patch("/api/admin/school")
def admin_update_school(body: SchoolIn, user: dict = Depends(role("admin"))):
    with db.connect() as conn:
        conn.execute(
            "UPDATE schools SET name=?, country=?, city=?, timezone=?, language=?, motto=?, quiet_start=?, quiet_end=?, copy_guardians=? WHERE id=?",
            (body.name.strip(), body.country.strip(), body.city.strip(), body.timezone.strip() or "UTC",
             body.language.strip() or "English", body.motto.strip(), body.quiet_start, body.quiet_end,
             int(body.copy_guardians), user["school_id"]))
    return {"ok": True}


# ───────────────────────── pages ─────────────────────────

def page(name: str) -> FileResponse:
    return FileResponse(WEB / name, headers={"Cache-Control": "no-cache"})


@app.get("/")
def home():
    return page("index.html")


@app.get("/login")
def login_page(request: Request):
    if current_user(request):
        return RedirectResponse("/app", 303)
    return page("login.html")


@app.get("/register")
def register_page():
    return page("register.html")


@app.get("/app")
def app_page(request: Request):
    if not current_user(request):
        return RedirectResponse("/login", 303)
    return page("app.html")


app.mount("/assets", StaticFiles(directory=WEB / "assets"), name="assets")
