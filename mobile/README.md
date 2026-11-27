# Meridian mobile app

The Meridian portals as a native phone app for **iOS and Android**, built with Expo (React Native,
TypeScript, Expo Router). It talks to the same FastAPI backend as the website (`../server`), so the
web portal and the app share one set of accounts, messages, grades and announcements.

Same features as the web portal, redesigned for phones:

| Role | Tabs | Under **More** |
|---|---|---|
| Parent | Home · Messages · Children · News · More | Calendar, Conferences, Account |
| Student (6–12) | Home · Messages · Assignments · My grades · More | Announcements, Calendar, Account |
| Teacher | Home · Messages · Classes · News · More | Calendar, Conferences, Account |
| Admin | Overview · Messages · People · Students · More | Classes, Announcements, Calendar, Conferences, School settings, Account |

- **One sign-in** (username + password): the account's role decides which portal opens. Demo buttons
  appear when the server runs with `DEMO_MODE=1`. "New school?" opens the website's `/register`.
- **First sign-in with a temporary password** shows a full-screen "Choose your own password" step.
- **Messages**: thread list with search, chat bubbles with day separators, "Seen by" receipts,
  family-included hint for students, quiet-hours hint, `[[time:…]]` tokens in your local time,
  live polling every 4 s while a chat is open; composer with contact search.
- **Classes** (teacher/admin): roster, gradebook (per-assignment score sheet with the
  "check in with the family below 70%" toggle), attendance with big **P / A / L / E** buttons,
  class posts & events.
- Announcement acknowledgement, conference booking sheets, admin create-login flow with a
  one-time credentials card (**Copy** / **Share**), school settings, account & password.
- Times are shown in your time zone, plus school time when they differ.
- Unread badge on Messages (and pending acknowledgements on News for parents) via `/api/pulse`.
- Native touches: safe areas, pull-to-refresh, iOS page sheets, native alerts, haptics,
  app icon + splash from the Meridian logo, Inter / Inter Tight / Instrument Serif / JetBrains Mono.

## Setup (once)

Needs Node.js 20+ (`brew install node`). For the iOS Simulator you need Xcode; for Android, Android Studio.

```bash
cd mobile
npm install
```

## Run it

1. Start the Meridian server (from the project root):

   ```bash
   ./run.sh                     # http://127.0.0.1:8078, fine for the iOS Simulator
   HOST=0.0.0.0 ./run.sh        # needed for the Android emulator or a real phone
   ```

2. Start the app's dev server:

   ```bash
   cd mobile
   npx expo start
   ```

   Then press **i** for the iOS Simulator or **a** for the Android emulator. Expo installs the
   *Expo Go* app in the simulator/emulator the first time.

   If `xcode-select` points at the Command Line Tools instead of Xcode, the iOS Simulator won't
   start from Expo. Either run `sudo xcode-select -s /Applications/Xcode.app/Contents/Developer`
   once, or prefix the command:
   `DEVELOPER_DIR=/Applications/Xcode.app/Contents/Developer npx expo start --ios`.

### On a real phone

1. Install **Expo Go** from the App Store / Play Store.
2. Phone and Mac on the same Wi-Fi. Start the server with `HOST=0.0.0.0 ./run.sh`.
3. `cd mobile && npx expo start`, then scan the QR code (iPhone: Camera app; Android: Expo Go).
4. On the sign-in screen tap **Server → Change** and enter `http://<your Mac's LAN IP>:8078`
   (find it with `ipconfig getifaddr en0`).

## Pointing the app at a server

The server address is chosen in this order:

1. What you saved on the sign-in screen (**Server → Change**). It's remembered on the device.
2. `EXPO_PUBLIC_MERIDIAN_URL` when starting Expo, e.g.
   `EXPO_PUBLIC_MERIDIAN_URL=https://meridian.example.org npx expo start`
3. Defaults: `http://localhost:8078` (iOS Simulator), `http://10.0.2.2:8078` (Android emulator).

Use HTTPS for anything beyond your own network. `app.json` allows plain HTTP so local testing works.
Tighten `NSAppTransportSecurity` before shipping a real build.

## How sign-in works (and the small backend addition)

Every request sends `X-Meridian: 1`, which the server requires for any change. The website keeps its session in an
HttpOnly cookie. Cookie handling in native `fetch` isn't reliable across iOS and Android, so the app
signs in with the extra header `X-Meridian-Client: app`, and the server then also returns the
session token in the JSON. The app keeps it in the iOS Keychain / Android Keystore
(`expo-secure-store`) and sends it as `Authorization: Bearer <token>`.

The backend change in `server/app.py` is small and backwards-compatible:
`session_token()` reads the cookie **or** the bearer header. The token is only included in the
login response when the app asks for it, so the web keeps an HttpOnly-only session. Every
permission check is unchanged. A `401` signs the app out.

## Project layout

```
mobile/
  app.json                 name, icon, splash, bundle ids, plugins
  assets/                  icon / adaptive icon / splash (Meridian globe logo)
  src/app/                 routes (Expo Router)
    _layout.tsx            fonts, providers, stack, sign-in guard
    login.tsx              universal sign-in
    (tabs)/                role-based tab bar: home, messages, children, classes, posts,
                           planner, grades, people, students, more
    thread/[id].tsx  student/[id].tsx  class/[id].tsx
    calendar.tsx  conferences.tsx  account.tsx  school.tsx  announcements.tsx  all-classes.tsx
  src/screens/             the screens (Home, Messages, Classes, Admin, …)
  src/components/          UI kit (ui.tsx), sheets/toasts/select/date (sheet.tsx), rows, icons
  src/lib/                 api client, auth context, date/format helpers, nav config
```

## Checks

```bash
npx tsc --noEmit        # typecheck
npx expo-doctor         # dependency health
```

## Building installable apps

Expo Go is for development. To get an `.ipa` / `.apk` you can install or publish:

```bash
npx expo run:ios          # local native build (Xcode)
npx expo run:android      # local native build (Android Studio)
npx eas-cli@latest build  # cloud builds (needs a free Expo account)
```
