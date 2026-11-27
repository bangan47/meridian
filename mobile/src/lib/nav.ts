import type { Role } from "./auth";

/** Tab routes per role (≤5 each); everything else lives under More. */
export const TABS: Record<Role, { name: string; title: string; icon: string }[]> = {
  parent: [
    { name: "home", title: "Home", icon: "home" },
    { name: "messages", title: "Messages", icon: "chat" },
    { name: "children", title: "Children", icon: "child" },
    { name: "posts", title: "News", icon: "megaphone" },
    { name: "more", title: "More", icon: "more" },
  ],
  student: [
    { name: "home", title: "Home", icon: "home" },
    { name: "messages", title: "Messages", icon: "chat" },
    { name: "planner", title: "Assignments", icon: "book" },
    { name: "grades", title: "My grades", icon: "chart" },
    { name: "more", title: "More", icon: "more" },
  ],
  teacher: [
    { name: "home", title: "Home", icon: "home" },
    { name: "messages", title: "Messages", icon: "chat" },
    { name: "classes", title: "Classes", icon: "book" },
    { name: "posts", title: "News", icon: "megaphone" },
    { name: "more", title: "More", icon: "more" },
  ],
  admin: [
    { name: "home", title: "Overview", icon: "chart" },
    { name: "messages", title: "Messages", icon: "chat" },
    { name: "people", title: "People", icon: "users" },
    { name: "students", title: "Students", icon: "child" },
    { name: "more", title: "More", icon: "more" },
  ],
};

export const MORE: Record<Role, { href: string; title: string; icon: string; sub: string }[]> = {
  parent: [
    { href: "/calendar", title: "Calendar", icon: "calendar", sub: "Events from school and your children's classes" },
    { href: "/conferences", title: "Conferences", icon: "clock", sub: "Book time with your children's teachers" },
    { href: "/account", title: "Account", icon: "user", sub: "Profile, language and password" },
  ],
  student: [
    { href: "/announcements", title: "Announcements", icon: "megaphone", sub: "News from school, your grade and classes" },
    { href: "/calendar", title: "Calendar", icon: "calendar", sub: "Upcoming events" },
    { href: "/account", title: "Account", icon: "user", sub: "Profile and password" },
  ],
  teacher: [
    { href: "/calendar", title: "Calendar", icon: "calendar", sub: "School and class events" },
    { href: "/conferences", title: "Conferences", icon: "clock", sub: "Publish slots and see bookings" },
    { href: "/account", title: "Account", icon: "user", sub: "Profile, language and password" },
  ],
  admin: [
    { href: "/all-classes", title: "Classes", icon: "book", sub: "Teachers, rosters, gradebooks" },
    { href: "/announcements", title: "Announcements", icon: "megaphone", sub: "School-wide, grade and class posts" },
    { href: "/calendar", title: "Calendar", icon: "calendar", sub: "School and class events" },
    { href: "/conferences", title: "Conferences", icon: "clock", sub: "Every conference slot in the school" },
    { href: "/school", title: "School settings", icon: "settings", sub: "Profile, time zone, quiet hours" },
    { href: "/account", title: "Account", icon: "user", sub: "Profile and password" },
  ],
};

export const postsHref = (r: Role) => (r === "parent" || r === "teacher" ? "/posts" : "/announcements");
export const classesHref = (r: Role) => (r === "admin" ? "/all-classes" : "/classes");
export const ROLE_LABEL: Record<string, string> = { parent: "Parent", teacher: "Teacher", admin: "Administrator", student: "Student" };
export const STUDENT_MIN_GRADE = 6;
