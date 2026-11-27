"""A fictional demo school so every portal has something to show on first launch.

All names below are invented. The demo accounts share one password (see
DEMO_PASSWORD); the login page offers one-click sign-in while DEMO_MODE=1.
Turn demo mode off (DEMO_MODE=0) before giving real families access.
"""
import random
from datetime import datetime, timedelta, timezone

from . import db
from .security import hash_password

DEMO_USERNAMES = {"parent": "demo.parent", "student": "demo.student", "teacher": "demo.teacher", "admin": "demo.admin"}
DEMO_PASSWORD = "meridian-demo-2026"

NOW = None


def ts(days: float = 0, hours: float = 0, minutes: float = 0) -> str:
    """SQLite-style UTC timestamp, offset from now (negative = past)."""
    d = NOW + timedelta(days=days, hours=hours, minutes=minutes)
    return d.strftime("%Y-%m-%d %H:%M:%S")


def iso_at(days: int, hour: int, minute: int = 0) -> str:
    d = (NOW + timedelta(days=days)).replace(hour=hour, minute=minute, second=0, microsecond=0)
    return d.strftime("%Y-%m-%dT%H:%M:%SZ")


def weekdays_back(n: int) -> list[str]:
    out, d = [], NOW.date()
    while len(out) < n:
        if d.weekday() < 5:
            out.append(d.isoformat())
        d -= timedelta(days=1)
    return out


def ensure_demo() -> None:
    global NOW
    with db.connect() as conn:
        found = conn.execute("SELECT id FROM schools WHERE is_demo = 1").fetchone()
        if found:
            # demo created before student logins existed: add them now
            if not conn.execute("SELECT 1 FROM users WHERE username = 'demo.student'").fetchone():
                NOW = datetime.now(timezone.utc).replace(microsecond=0)
                add_demo_students(conn, found[0])
            return
        NOW = datetime.now(timezone.utc).replace(microsecond=0)
        rnd = random.Random(42)
        pw = hash_password(DEMO_PASSWORD)

        school = conn.execute(
            """INSERT INTO schools (name, country, city, timezone, language, motto, is_demo)
               VALUES (?,?,?,?,?,?,1)""",
            ("Alder Point International School", "Portugal", "Lisbon", "Europe/Lisbon", "English",
             "Many languages. One community.")).lastrowid

        def user(role, username, name, title="", language="English", email="", phone="", login_days=None):
            return conn.execute(
                """INSERT INTO users (school_id, role, username, display_name, title, email, phone, language,
                                      pw_hash, last_login) VALUES (?,?,?,?,?,?,?,?,?,?)""",
                (school, role, username, name, title, email, phone, language, pw,
                 ts(-login_days) if login_days is not None else None)).lastrowid

        admin = user("admin", "demo.admin", "Dr. Amara Okafor", "Head of School", email="head@alderpoint.example", login_days=0)
        user("admin", "joao.ferreira", "João Ferreira", "Admissions & Operations", "Portuguese", login_days=2)

        larsen = user("teacher", "ingrid.larsen", "Ingrid Larsen", "Kindergarten Lead", "Swedish", login_days=1)
        ramirez = user("teacher", "sofia.ramirez", "Sofia Ramírez", "Grade 3 Homeroom", "Spanish", login_days=0)
        tanaka = user("teacher", "demo.teacher", "Kenji Tanaka", "Science · Grades 7–8", "Japanese",
                      email="k.tanaka@alderpoint.example", login_days=0)
        chen = user("teacher", "david.chen", "David Chen", "Mathematics · Grades 8 & 11", "Mandarin", login_days=1)
        haddad = user("teacher", "leila.haddad", "Leila Haddad", "English Literature · Grade 11", "Arabic", login_days=3)

        parents = {}
        for key, uname, name, lang, days in [
            ("priya", "demo.parent", "Priya Sharma", "Hindi", 0),
            ("lucas", "lucas.moreau", "Lucas Moreau", "French", 2),
            ("yuki", "yuki.watanabe", "Yuki Watanabe", "Japanese", 1),
            ("carlos", "carlos.mendes", "Carlos Mendes", "Portuguese", 4),
            ("fatima", "fatima.alsayed", "Fatima Al-Sayed", "Arabic", 0),
            ("grace", "grace.mensah", "Grace Mensah", "English", 6),
            ("fang", "wang.fang", "Wang Fang", "Mandarin", 3),
            ("anna", "anna.kowalska", "Anna Kowalska", "Polish", None),
            ("sipho", "sipho.ndlovu", "Sipho Ndlovu", "Zulu", 9),
            ("emma", "emma.johansson", "Emma Johansson", "Swedish", 1),
            ("diego", "diego.herrera", "Diego Herrera", "Spanish", 2),
            ("aisha", "aisha.bello", "Aisha Bello", "English", None),
        ]:
            parents[key] = user("parent", uname, name, language=lang, login_days=days,
                                email=f"{uname}@family.example")
        conn.execute("UPDATE users SET email = 'priya.sharma@family.example', phone = '+351 912 000 111' WHERE id = ?",
                     (parents["priya"],))

        students = {}

        def student(key, first, last, grade, parent_keys=(), relation="Parent"):
            sid = conn.execute(
                "INSERT INTO students (school_id, first_name, last_name, grade, student_no) VALUES (?,?,?,?,?)",
                (school, first, last, grade, f"AP-{2026 - grade}-{len(students) + 101}")).lastrowid
            for pk in parent_keys:
                conn.execute("INSERT INTO guardians (parent_id, student_id, relation) VALUES (?,?,?)",
                             (parents[pk], sid, relation))
            students[key] = sid
            return sid

        student("aarav", "Aarav", "Sharma", 3, ["priya"])
        student("meera", "Meera", "Sharma", 8, ["priya"])
        student("elodie", "Élodie", "Moreau", 11, ["lucas"])
        student("theo", "Théo", "Moreau", 0, ["lucas"])
        student("hana", "Hana", "Watanabe", 8, ["yuki"])
        student("rafael", "Rafael", "Mendes", 3, ["carlos"])
        student("omar", "Omar", "Al-Sayed", 8, ["fatima"])
        student("layla", "Layla", "Al-Sayed", 11, ["fatima"])
        student("kofi", "Kofi", "Mensah", 3, ["grace"])
        student("mei", "Mei", "Wang", 0, ["fang"])
        student("jakub", "Jakub", "Kowalski", 7, ["anna"])
        student("thandi", "Thandi", "Ndlovu", 7, ["sipho"])
        student("freja", "Freja", "Johansson", 8, ["emma"])
        student("valentina", "Valentina", "Herrera", 11, ["diego"])
        student("mateo", "Mateo", "Herrera", 3, ["diego"])
        student("zainab", "Zainab", "Bello", 0, ["aisha"])
        student("noah", "Noah", "Fischer", 0)
        student("isla", "Isla", "Murphy", 3)
        student("lukas", "Lukas", "Becker", 7)
        student("elijah", "Elijah", "Park", 8)
        student("arjun", "Arjun", "Mehta", 11)

        classes = {}

        def klass(key, name, subject, grade, teacher, room, schedule, members):
            cid = conn.execute(
                "INSERT INTO classes (school_id, name, subject, grade, teacher_id, room, schedule) VALUES (?,?,?,?,?,?,?)",
                (school, name, subject, grade, teacher, room, schedule)).lastrowid
            conn.executemany("INSERT INTO enrollments (class_id, student_id) VALUES (?,?)",
                             [(cid, students[m]) for m in members])
            classes[key] = cid
            return cid

        g8 = ["meera", "hana", "omar", "freja", "elijah"]
        g11 = ["elodie", "layla", "valentina", "arjun"]
        klass("k", "Kindergarten · Sunflowers", "Early Years", 0, larsen, "K1", "Mon–Fri · 08:30–15:00",
              ["theo", "mei", "zainab", "noah"])
        klass("g3", "Grade 3 Homeroom", "Homeroom", 3, ramirez, "204", "Mon–Fri · 08:30–15:15",
              ["aarav", "rafael", "kofi", "mateo", "isla"])
        klass("sci7", "Grade 7 Science", "Science", 7, tanaka, "Lab 2", "Mon · Wed · Fri — Period 2",
              ["jakub", "thandi", "lukas"])
        klass("sci8", "Grade 8 Science", "Science", 8, tanaka, "Lab 2", "Tue · Thu — Period 3 · Fri lab",
              g8)
        klass("math8", "Grade 8 Mathematics", "Mathematics", 8, chen, "311", "Daily — Period 1", g8)
        klass("eng11", "Grade 11 English Literature", "English", 11, haddad, "118", "Mon · Wed · Thu — Period 4", g11)
        klass("math11", "Grade 11 Mathematics", "Mathematics", 11, chen, "312", "Daily — Period 5", g11)

        # ── assignments & grades ──
        plan = {
            "g3": [("Fractions on a number line", "Classwork", 20), ("Water cycle diagram", "Project", 30),
                   ("Reading log — week 6", "Homework", 10), ("Spelling check-in", "Quiz", 20)],
            "sci7": [("Cells under the microscope", "Lab", 25), ("Ecosystems quiz", "Quiz", 20),
                     ("Food web poster", "Project", 40)],
            "sci8": [("Density lab report", "Lab", 30), ("Forces & motion quiz", "Quiz", 25),
                     ("Chemical reactions worksheet", "Homework", 20), ("Science fair proposal", "Project", 20)],
            "math8": [("Linear equations set", "Homework", 20), ("Unit 3 test: functions", "Test", 50),
                      ("Pythagoras investigation", "Project", 30), ("Systems of equations quiz", "Quiz", 20)],
            "eng11": [("Close reading: Things Fall Apart", "Essay", 40), ("Poetry analysis", "Homework", 20),
                      ("Unseen passage practice", "Classwork", 20)],
            "math11": [("Derivatives practice", "Homework", 20), ("Trigonometry test", "Test", 60),
                       ("Modelling task: population growth", "Project", 40)],
            "k": [],
        }
        strength = {sid: rnd.uniform(.72, .97) for sid in students.values()}
        strength[students["meera"]] = .9
        for ckey, items in plan.items():
            cid = classes[ckey]
            members = [r[0] for r in conn.execute("SELECT student_id FROM enrollments WHERE class_id=?", (cid,))]
            for i, (title, cat, pts) in enumerate(items):
                due = (NOW - timedelta(days=4 + 7 * (len(items) - 1 - i))).date().isoformat()
                aid = conn.execute(
                    "INSERT INTO assignments (class_id, title, category, due_date, max_points) VALUES (?,?,?,?,?)",
                    (cid, title, cat, due, pts)).lastrowid
                for sid in members:
                    score = round(pts * min(1, max(.35, rnd.gauss(strength[sid], .08))))
                    comment = ""
                    if ckey == "sci8" and sid == students["meera"] and title.startswith("Forces"):
                        score, comment = round(pts * .64), "Rushed the last section — let's review free-body diagrams."
                    elif score >= pts * .95:
                        comment = rnd.choice(["Outstanding work!", "Excellent reasoning.", "Beautifully presented."])
                    conn.execute("INSERT INTO grades (assignment_id, student_id, score, comment, updated_at) VALUES (?,?,?,?,?)",
                                 (aid, sid, score, comment, ts(-(3 + 7 * (len(items) - 1 - i)))))
            if ckey in ("sci8", "g3", "math8"):
                # one upcoming, ungraded assignment
                nxt = {"sci8": ("Science fair: final display board", "Project", 50),
                       "g3": ("Book report: favourite character", "Project", 25),
                       "math8": ("Unit 4 test: geometry", "Test", 50)}[ckey]
                conn.execute("INSERT INTO assignments (class_id, title, category, due_date, max_points) VALUES (?,?,?,?,?)",
                             (cid, *nxt[:2], (NOW + timedelta(days=9)).date().isoformat(), nxt[2]))

        # ── attendance: last 12 school days (today left open so teachers can take it) ──
        days = weekdays_back(13)[1:]
        for cid in classes.values():
            members = [r[0] for r in conn.execute("SELECT student_id FROM enrollments WHERE class_id=?", (cid,))]
            for day in days:
                for sid in members:
                    r = rnd.random()
                    status = "present" if r > .07 else ("tardy" if r > .035 else ("absent" if r > .012 else "excused"))
                    conn.execute("INSERT INTO attendance (class_id, student_id, day, status) VALUES (?,?,?,?)",
                                 (cid, sid, day, status))
        conn.execute("""INSERT OR REPLACE INTO attendance (class_id, student_id, day, status, note)
                        VALUES (?,?,?,?,?)""", (classes["g3"], students["aarav"], days[1], "tardy", "Dentist appointment"))

        # ── conversations ──
        def thread(subject, members, msgs, student_key=None, kind="chat", read_upto=None):
            """msgs: list of (sender_id, body, days_ago_float). read_upto: {user_id: index of last read msg}."""
            last_time = ts(-msgs[-1][2])
            tid = conn.execute(
                "INSERT INTO threads (school_id, subject, student_id, kind, created_at, updated_at) VALUES (?,?,?,?,?,?)",
                (school, subject, students.get(student_key), kind, ts(-msgs[0][2]), last_time)).lastrowid
            times = []
            for sender, body, ago in msgs:
                t = ts(-ago)
                times.append(t)
                conn.execute("INSERT INTO messages (thread_id, sender_id, body, created_at) VALUES (?,?,?,?)",
                             (tid, sender, body, t))
            for m in members:
                idx = (read_upto or {}).get(m, len(msgs) - 1)
                conn.execute("INSERT INTO thread_members (thread_id, user_id, last_read_at) VALUES (?,?,?)",
                             (tid, m, times[idx] if idx >= 0 else "1970-01-01 00:00:00"))
            return tid

        P, T = parents["priya"], tanaka
        thread("Science fair project · Meera", [P, T], [
            (P, "Hi Mr. Tanaka! Meera is really excited about the science fair. She's thinking about testing how "
                "salt affects the freezing point of water — is that ambitious enough for Grade 8?", 3.2),
            (T, "Hello Ms. Sharma — that's a great choice. To push it further she could compare salt with sugar and "
                "graph the results. I'll share a planning template in class tomorrow.", 3.0),
            (P, "Wonderful, thank you. Is there anything she needs to bring from home?", 2.9),
            (T, "Just a notebook for the lab log. We'll supply thermometers and the freezer. Also — the forces quiz "
                "was a little rushed; she knows the ideas, so a short review of free-body diagrams this weekend "
                "would help a lot.", 0.15),
        ], "meera", read_upto={P: 2})

        thread("Reading log · Aarav", [P, ramirez], [
            (ramirez, "Hi Priya! Aarav finished his third chapter book this month — he's flying. Could you sign his "
                      "reading log by Friday?", 5.1),
            (P, "So proud of him! Signed and back in his folder. He loved the dragon series — any similar ones?", 4.8),
            (ramirez, "Try “The Wild Robot” next — a class favourite. I'll set one aside in our library for him.", 4.6),
        ], "aarav")

        thread("Attendance · Aarav Sharma", [ramirez, P], [
            (ramirez, f"Aarav was marked late to Grade 3 Homeroom on {days[1]}. If this is unexpected, please reply "
                      "here and let us know.", 1.9),
            (P, "Sorry, Ms. Ramírez — dentist appointment that morning. Thanks for the heads-up!", 1.8),
            (ramirez, "No problem at all, noted as a dentist visit. Have a lovely evening!", 1.7),
        ], "aarav", kind="attendance")

        thread("Hana's lab report", [parents["yuki"], T], [
            (parents["yuki"], "Mr. Tanaka, Hana was sick on Tuesday. Can she submit the density lab report next week?", 6.0),
            (T, "Of course — Monday is fine. I hope she's feeling better. お大事に！", 5.9),
            (parents["yuki"], "Thank you very much!", 5.8),
        ], "hana")

        thread("Omar — absence next week", [parents["fatima"], T], [
            (parents["fatima"], "Good evening Mr. Tanaka. Omar will be away Thursday and Friday next week for a family "
                                "wedding in Amman. How can he keep up with the science fair work?", 0.3),
        ], "omar", read_upto={T: -1})

        thread("Conference week schedule", [admin, T, ramirez, chen, haddad, larsen], [
            (admin, "Team — conference week opens soon. Please publish at least eight 15-minute slots in Meridian by "
                    "Friday so families can book. Video slots are welcome for families abroad.", 2.5),
            (chen, "Done — I've added evening video slots for our families in other time zones.", 2.2),
            (T, "Mine are up too. Thanks, Amara.", 1.1),
        ])

        thread("Welcome to Alder Point", [admin, P], [
            (admin, "Welcome to Meridian, Priya! Everything about Aarav and Meera — messages, progress, attendance and "
                    "conferences — now lives here. Reply any time if you need help getting set up.", 20),
            (P, "Thank you, Dr. Okafor — this is so much easier than juggling emails!", 19.8),
        ])

        # ── announcements ──
        def post(author, scope, title, body, days_ago, class_key=None, grade=None, audience="all",
                 urgent=0, require_ack=0, pinned=0):
            return conn.execute(
                """INSERT INTO posts (school_id, author_id, scope, class_id, grade, audience, title, body,
                                      urgent, require_ack, pinned, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                (school, author, scope, classes.get(class_key), grade, audience, title, body, urgent,
                 require_ack, pinned, ts(-days_ago))).lastrowid

        post(admin, "school", "Welcome to Term 2",
             "A warm welcome back to every family. This term we're piloting Meridian across all grades: one place "
             "for messages with teachers, live progress, attendance notices and conference booking — in whichever "
             "language your family prefers. Thank you for being part of our community.", 12, pinned=1)
        trip = post(admin, "grade", "Permission needed: Grade 8 trip to the Oceanário",
                    "Grade 8 will visit the Oceanário de Lisboa as part of our marine ecosystems unit. Buses leave at "
                    "08:45 and return by 15:00. Please acknowledge below to give permission; packed lunch required.",
                    1.2, grade=8, urgent=1, require_ack=1)
        for pk in ("yuki", "emma"):
            conn.execute("INSERT INTO post_acks (post_id, user_id, acked_at) VALUES (?,?,?)", (trip, parents[pk], ts(-1)))
        post(admin, "school", "Parent–teacher conference week",
             "Book a 15-minute conversation with any of your child's teachers from the Conferences tab. In-person, "
             "phone and video slots are available, shown in your own time zone.", 3)
        post(admin, "grade", "University & careers information evening",
             "Grade 11 families: join our counsellors for an evening on university pathways in Europe, the UK, the "
             "Americas and Asia. Interpreters available on request.", 4, grade=11)
        post(admin, "school", "Staff: progress reports due",
             "Please finalise term progress comments in the gradebook by the end of next week.", 2, audience="teachers")
        post(tanaka, "class", "Science fair: proposals due Friday",
             "Grade 8 scientists — one paragraph: your question, your hypothesis and the materials you'll need. "
             "Families, ask your child to explain their idea at dinner; it's the best rehearsal there is!", 2.4,
             class_key="sci8")
        post(ramirez, "class", "This week in Grade 3",
             "We're exploring fractions with pizza (paper ones!) and building water-cycle-in-a-bag experiments. "
             "Ask your child where the rain goes when it disappears.", 1.5, class_key="g3")
        post(chen, "class", "Unit 4 test on geometry — study guide posted",
             "The study guide covers angles, the Pythagorean theorem and area. Optional review session Wednesday "
             "at lunch in room 311.", 0.8, class_key="math8")

        # ── events ──
        for title, desc, d, h, loc, ckey in [
            ("Grade 8 trip: Oceanário de Lisboa", "Marine ecosystems field study.", 6, 8, "Parque das Nações", None),
            ("Science Fair", "Projects on display in the atrium — all families welcome.", 9, 16, "Main atrium", "sci8"),
            ("Winter Concert", "Choir, strings and the Grade 3 recorder ensemble.", 13, 18, "Auditorium", None),
            ("University information evening", "For Grade 11 students and families.", 5, 18, "Library & online", None),
            ("Grade 3 Reading Café", "Children read their favourite stories to families.", 4, 9, "Room 204", "g3"),
            ("Geometry review session", "Optional lunchtime review.", 2, 12, "Room 311", "math8"),
        ]:
            conn.execute(
                "INSERT INTO events (school_id, class_id, title, description, starts_at, location, created_by) VALUES (?,?,?,?,?,?,?)",
                (school, classes.get(ckey) if ckey else None, title, desc, iso_at(d, h), loc, admin))

        # ── conference slots ──
        def slots(teacher, day, hour, n, mode, location, minute=0):
            ids = []
            for i in range(n):
                start = (NOW + timedelta(days=day)).replace(hour=hour, minute=minute, second=0, microsecond=0) + timedelta(minutes=20 * i)
                ids.append(conn.execute(
                    "INSERT INTO conference_slots (school_id, teacher_id, starts_at, minutes, mode, location) VALUES (?,?,?,?,?,?)",
                    (school, teacher, start.strftime("%Y-%m-%dT%H:%M:%SZ"), 15, mode, location)).lastrowid)
            return ids

        tk = slots(T, 7, 14, 6, "In person", "Lab 2")
        slots(T, 8, 18, 3, "Video call", "Link shared in Messages")
        rm = slots(ramirez, 7, 13, 6, "In person", "Room 204")
        slots(chen, 8, 19, 4, "Video call", "Link shared in Messages")
        slots(haddad, 9, 15, 4, "Phone", "We'll call the number on file")
        slots(larsen, 7, 15, 4, "In person", "K1")
        conn.execute("UPDATE conference_slots SET parent_id=?, student_id=?, note=? WHERE id=?",
                     (P, students["aarav"], "Reading progress and next steps", rm[1]))
        conn.execute("UPDATE conference_slots SET parent_id=?, student_id=?, note=? WHERE id=?",
                     (parents["fatima"], students["omar"], "Catching up after the trip to Amman", tk[2]))
        add_demo_students(conn, school)
    print("  ◎ Seeded the demo school (Alder Point International School).", flush=True)


def add_demo_students(conn, school: int) -> None:
    """Student logins (grades 6–12), a couple of conversations and some upcoming work."""
    pw = hash_password(DEMO_PASSWORD)
    uid_of = lambda username: (conn.execute("SELECT id FROM users WHERE username=?", (username,)).fetchone() or [None])[0]  # noqa: E731

    def student_id(first, last):
        r = conn.execute("SELECT id FROM students WHERE school_id=? AND first_name=? AND last_name=?", (school, first, last)).fetchone()
        return r[0] if r else None

    accounts = {}
    for first, last, username, lang, days in [
        ("Meera", "Sharma", "demo.student", "English", 0), ("Hana", "Watanabe", "hana.watanabe", "Japanese", 1),
        ("Omar", "Al-Sayed", "omar.alsayed", "Arabic", 0), ("Freja", "Johansson", "freja.johansson", "Swedish", 2),
        ("Jakub", "Kowalski", "jakub.kowalski", "Polish", 3), ("Thandi", "Ndlovu", "thandi.ndlovu", "English", None),
        ("Élodie", "Moreau", "elodie.moreau", "French", 1), ("Layla", "Al-Sayed", "layla.alsayed", "Arabic", 0),
        ("Valentina", "Herrera", "valentina.herrera", "Spanish", 4),
    ]:
        sid = student_id(first, last)
        if not sid or uid_of(username):
            continue
        uid = conn.execute(
            """INSERT INTO users (school_id, role, username, display_name, title, language, pw_hash, last_login)
               VALUES (?,?,?,?,?,?,?,?)""",
            (school, "student", username, f"{first} {last}", "Student", lang, pw,
             ts(-days) if days is not None else None)).lastrowid
        conn.execute("UPDATE students SET user_id=? WHERE id=?", (uid, sid))
        accounts[first] = (uid, sid)

    def thread(subject, sid, members, msgs, read_upto=None):
        tid = conn.execute(
            "INSERT INTO threads (school_id, subject, student_id, kind, created_at, updated_at) VALUES (?,?,?,?,?,?)",
            (school, subject, sid, "chat", ts(-msgs[0][2]), ts(-msgs[-1][2]))).lastrowid
        times = []
        for sender, body, ago in msgs:
            times.append(ts(-ago))
            conn.execute("INSERT INTO messages (thread_id, sender_id, body, created_at) VALUES (?,?,?,?)", (tid, sender, body, times[-1]))
        for m in members:
            idx = (read_upto or {}).get(m, len(msgs) - 1)
            conn.execute("INSERT INTO thread_members (thread_id, user_id, last_read_at) VALUES (?,?,?)",
                         (tid, m, times[idx] if idx >= 0 else "1970-01-01 00:00:00"))

    tanaka, haddad, priya, fatima = uid_of("demo.teacher"), uid_of("leila.haddad"), uid_of("demo.parent"), uid_of("fatima.alsayed")
    if "Meera" in accounts and tanaka and priya:
        meera, msid = accounts["Meera"]
        thread("Science fair: can I use dry ice?", msid, [meera, tanaka, priya], [
            (meera, "Hi Mr. Tanaka, for my freezing-point project, could I use dry ice to cool the samples faster?", 0.6),
            (tanaka, "Great thinking, Meera! Dry ice needs special handling, so let's use a salt-and-ice bath instead. "
                     "It still gets well below 0 °C. Come by Lab 2 at lunch on Thursday and I'll show you.", 0.12),
        ], read_upto={meera: 0, priya: 0})
    if "Layla" in accounts and haddad and fatima:
        layla, lsid = accounts["Layla"]
        thread("Essay draft: Things Fall Apart", lsid, [layla, haddad, fatima], [
            (layla, "Ms. Haddad, could I get feedback on my introduction before Friday?", 2.2),
            (haddad, "Of course. Share it here or bring it to office hours on Wednesday. Your thesis is already strong.", 2.0),
            (layla, "Thank you! I'll bring it on Wednesday.", 1.9),
        ])
    # a little more on the planner
    for cname, title, cat, days, pts in [("Grade 8 Science", "Science fair: materials list", "Homework", 2, 10),
                                         ("Grade 8 Mathematics", "Problem set: volume of prisms", "Homework", 4, 20),
                                         ("Grade 11 English Literature", "Essay: Things Fall Apart (final)", "Essay", 5, 40)]:
        cid = conn.execute("SELECT id FROM classes WHERE school_id=? AND name=?", (school, cname)).fetchone()
        if cid and not conn.execute("SELECT 1 FROM assignments WHERE class_id=? AND title=?", (cid[0], title)).fetchone():
            conn.execute("INSERT INTO assignments (class_id, title, category, due_date, max_points) VALUES (?,?,?,?,?)",
                         (cid[0], title, cat, (NOW + timedelta(days=days)).date().isoformat(), pts))
    print(f"  ◎ Added {len(accounts)} demo student logins (grades 6–12).", flush=True)
