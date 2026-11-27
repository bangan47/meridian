# Meridian — where school and home meet

A K–12 communication platform for schools everywhere: one secure place where
**teachers and families** talk, from kindergarten to graduation, in every
language and time zone. Built in the same spirit as the Aster Preschool site:
a scroll-driven public website plus private portals, with no build step.

## Run it

```bash
./run.sh            # → http://127.0.0.1:8078
```

(Or: `.venv/bin/uvicorn server.app:app --port 8078`.) Python 3.11+.

**Phone app:** `mobile/` is an Expo (React Native) app for iOS and Android with the same portals.
See [mobile/README.md](mobile/README.md) (`cd mobile && npm install && npx expo start`).

## Pages

| URL | What it is |
|---|---|
| `/` | Public website: living globe hero, manifesto, "Four signals", a day in sync, K→12, portals, worldwide, privacy |
| `/login` | One sign-in for **parents, students (grades 6–12), teachers and administrators**. Your username decides which portal opens. Includes the demo panel |
| `/register` | **Create a school.** The person who signs up becomes its first administrator |
| `/app` | The portal. What you see depends on your role |

## Logins

### Demo school (on by default)
A fictional school, *Alder Point International School* (Lisbon), is created on first
launch with 21 students, 5 teachers, 12 families, classes from K to 12, grades,
attendance, conversations, announcements, events and conference slots.

| Role | Username |
|---|---|
| Parent (Priya Sharma, two children) | `demo.parent` |
| Student (Meera Sharma, Grade 8) | `demo.student` |
| Teacher (Kenji Tanaka, Science 7–8) | `demo.teacher` |
| Administrator (Dr. Amara Okafor) | `demo.admin` |

The shared demo password is `DEMO_PASSWORD` in `server/seed.py`, and is also shown under
"Demo usernames & password" on the sign-in page. Or just click **Parent / Teacher /
Student / Teacher / Administrator** in the demo panel for one-click sign-in.
Eight more Grade 6–12 students have logins too (e.g. `hana.watanabe`, `layla.alsayed`).

To reset the demo, stop the server, delete `data/meridian.db*`, and start it again.

### Real schools
1. Go to `/register` and create your school. You're signed in as its administrator.
2. **People → Add teacher / Add family**: Meridian generates a username and a
   temporary password (copy or print the login card). Everyone picks their own
   password on first sign-in.
3. **Students → Enroll student** (any grade K–12) and link family logins.
4. **Classes → New class**: pick a teacher and enroll students.
5. **Student logins (grades 6–12)**: Students → **Create login** next to any student in
   grade 6 or above (or People → Students · 6–12). Students in K–5 are reached through
   their families only. If a student is moved below grade 6, their login is switched off.
6. Forgot password? **People → 🔑 Reset password** issues a new temporary one.

## What each portal does

**Parents:** every child at a glance (average, attendance), grades with teacher
comments, attendance history, two-way messages with any of their children's teachers,
announcements with one-tap acknowledgement (permission slips), calendar, and
conference booking shown in their own time zone.

**Students (grades 6–12):** a home screen of what's due and recent grades, an
**Assignments** planner across every class (to do / waiting for grade / graded),
**My grades** with teacher feedback and attendance, messages with their own teachers
and the school office, announcements and the calendar. By default their family is
automatically included in every conversation between the student and staff (a
safeguarding setting admins can change in School settings). Students only see posts
meant for everyone, never families-only or staff-only ones, and never staff notes.

**Teachers:** class rosters showing each family's preferred language, a gradebook
(optionally starts a check-in with the family when a score is below 70%),
one-tap attendance that **messages families the moment a child is marked absent or
late**, class posts and events, conference slots, and an inbox for families and colleagues.

**Administrators:** an overview (families active, attendance, messages per day,
students by grade), people and login management, student enrollment, classes,
school-, grade- or class-wide announcements (urgent, pinned, acknowledgement tracking with
"X of Y families"), calendar, all conferences, and school settings (time zone,
language, quiet hours).

## Worldwide by design
- Times are stored in UTC and shown in each reader's local time. When the reader isn't
  in the school's time zone, the school's local time is shown too.
- Every account has a preferred language that's shown to the people messaging them.
- Each school sets its own time zone, language and quiet hours.

## Privacy & security
- Every query is scoped to the signed-in user's school, and then to their role: a
  parent only ever sees their own children, and a teacher only sees the classes they teach.
- Passwords are salted scrypt hashes. Failed sign-ins lock for 15 minutes after 6 tries.
- Sessions are HttpOnly, SameSite=Strict cookies. Every API change requires a custom
  header (CSRF protection). Strict Content-Security-Policy. No third-party scripts.
- Staff notes on students are never sent to parent or student accounts.
- Student accounts see only their own record, and can message only their own teachers and the office.

## Going live
Before giving real families access, deploy behind **HTTPS** with a persistent disk and set:

```
DEMO_MODE=0               # removes the demo school logins and one-click sign-in
COOKIE_SECURE=1           # cookies only over https
HOST=0.0.0.0
MERIDIAN_DATA_DIR=/path/on/persistent/disk
ALLOW_SCHOOL_SIGNUP=0     # optional: stop new schools registering on your server
```

Back up the data folder regularly. It holds the whole database.

## Files
```
server/app.py       routes, auth, permissions, messaging, grades, attendance, conferences
server/db.py        SQLite schema
server/security.py  password hashing, generated passwords, login throttle
server/seed.py      the fictional demo school
web/                pages + assets (CSS/JS), no build step
data/               created at runtime (git-ignored)
```
