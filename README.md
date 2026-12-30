# BITESCOUT

Find restaurants, cafés, bars, gaming spots, street food and dessert places that fit your
group's budget, size, food preference and travel radius — anywhere, not just Bengaluru. Sign
in with Google and each search is saved to Firestore for next time.

## Run it

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # typecheck + production build into dist/
```

## Intro animation

The app opens on a full-screen `BITESCOUT` title over a WebGL holographic tile mosaic
(`src/components/HoloMosaic.tsx`, shader and props from the supplied component). "Enter",
clicking or the Esc/Enter key skips it, and it advances on its own after 5.6s. The mosaic
freezes under `prefers-reduced-motion` and when the tab is in the background; in light mode it
uses ivory tiles with a wine spectrum, in dark mode charcoal tiles with a blue-white metal.

## Where the places come from

Search is live and location-based:

- Typed places are geocoded with OpenStreetMap's **Nominatim** (`src/lib/geo.ts`), so any
  city, neighbourhood or landmark works. Popular cities and Bengaluru areas resolve instantly
  from a local anchor list.
- Venues come from **Nominatim's bounded amenity search** (`src/lib/nearby.ts`) for
  restaurants, cafés, bars, pubs, fast food, ice cream, dessert shops and gaming/internet
  cafés within the radius box. Each result is classified into café / restaurant / bar /
  activity / street food / dessert and filtered by real coordinates.
- Nominatim returns at most 50 places per search, so restaurants and cafés are swept in four
  quadrants around you. That way every part of the radius is covered instead of one busy
  central zone taking all the slots. Municipal labels like "Zone 13 Adyar" or "Ward 136" are
  never shown as an area: each card shows the venue's own neighbourhood from OSM, or its
  street as the exact location when no neighbourhood is mapped.
- Around Bengaluru the curated list in `src/data/places.ts` is merged in, because it carries
  real per-person prices.

OSM has no menu prices, so live entries get a deterministic estimate from venue type and tags
(`~₹450 each`, shown with a tilde). Names, coordinates and opening hours are real.

Nominatim is a public, keyless service limited to about one request per second; categories
with several amenity types therefore take a few seconds, and results are cached per area for
the session. To use Google Places instead, replace `fetchNearbyPlaces` and keep returning
`Place` objects from `src/types.ts`.

## How ranking works

`src/lib/ml.ts` implements the three requested models in plain TypeScript, trained once in the
browser on a small synthetic sample of hangout outcomes:

- **CART decision tree** (Gini splits, max depth 4)
- **Random forest** (26 bootstrapped trees, random feature subsets, max depth 5)
- **Ridge regression** (normal equations with L2 regularisation)

Each venue is turned into seven features — budget fit, distance fit, per-head headroom,
category fit, diet fit, quality signal and tag richness (`src/lib/hunt.ts`). The ensemble blends
the forest probability (50%), tree probability (30%) and regression value (20%) into the
match percentage shown on each card; hovering the badge reveals the per-model numbers.

Hard filters still come first: total group cost ≤ budget, distance ≤ radius, category and
veg/non-veg preference. Matching results are not capped — the grid shows 12 at a time with a
"Show more" button. Near misses that only break budget or radius appear as "Almost fits".

## Fonts

- Restaurant names and headings: **Playfair Display** (Garamond in the fallback stack).
- Small details: a **Quincy** stack (`"Quincy CF", "Quincy Pro", Quincy`) that falls back to
  **Newsreader**, since Quincy CF is a licensed commercial font. Add its web licence and a
  `@font-face` rule to use the real face.
- Controls and form labels: Bricolage Grotesque.

## Firebase backend

The app is wired to the `hangout-spot-finder` project (`src/firebase.ts`) for:

- **Auth** — Google sign-in (`src/hooks/useAuth.ts`)
- **Firestore** — saved hunts at `users/{uid}/hunts/{huntId}` (`src/hooks/useHuntHistory.ts`)

### Setup checklist (Firebase console)

Open <https://console.firebase.google.com/project/hangout-spot-finder>.

1. **Google sign-in.** Authentication → Sign-in method → Google → Enable, and pick a
   support email.
2. **OAuth consent screen.** Google Auth Platform → Audience. If the app is in
   **Testing** status, only added test users can sign in. Add your Gmail under test users, or
   set the status to **In production**.
3. **Authorized domains.** Authentication → Settings → Authorized domains → Add domain.
   Add each host the app runs on, as a bare host name only (no `https://`, no port):
   - `localhost`
   - `127.0.0.1`
   - your production domain (for example `bitescout.web.app`) after hosting is set up

   Projects made after 28 April 2025 do not include `localhost` by default, and
   `127.0.0.1` is never added for you. A missing host causes
   `auth/unauthorized-domain` ("This domain isn't authorised"). Authorized domains cover
   every port on that host.
4. **Firestore database.** Firestore Database → Create database (production mode).
   This project already has a database; anonymous reads return
   `PERMISSION_DENIED`, which is the expected result.
5. **Publish the security rules** (owner-only access). Run once from the project root:

   ```bash
   firebase login
   firebase use hangout-spot-finder
   firebase deploy --only firestore:rules
   ```

   After deploying, the Rules tab must show the rules from `backend/firestore.rules`. The app
   shows "Firestore rules are blocking history" if a signed-in read is denied.
6. **Hosting (optional).** `firebase.json` serves `dist/` with SPA rewrites:

   ```bash
   npm run build
   firebase deploy --only hosting
   ```

   Then add the hosting domain to the authorized domains list.

### Admin access

Two separate levels of access exist.

**1. Firebase console (project owner).** Only your Google account should have access to the
project. In the Firebase console open **Project settings → Users and permissions** (or Google
Cloud IAM). You must be the **Owner**. Remove any other owner, editor or viewer that you do
not want.

**2. App admin (inside the app).** Admin access is one document per user ID in a collection
named `admins`. No account is admin by default.

To make yourself admin:

1. Sign in to the app once with your Google account.
2. Open Firebase console → Authentication → Users and copy your **User UID**.
3. Open Firestore Database → **Start collection**, collection ID `admins`.
4. Set the **Document ID** to your UID. Add a field, for example `role` = `admin`.
5. Publish the rules (`firebase deploy --only firestore:rules`), then reload the app.

After that an **Admin** panel appears below your history. It lists saved hunts from every
user (up to 200, newest first). Your own history looks the same as before. Other signed-in
users do not see the panel, and the rules deny them access to all hunts.

The `admins` collection can only be changed from the Firebase console. The app can read only
the signed-in user's own admin entry, so nobody can make themselves admin. To remove admin
access, delete that document. To let nobody have admin access, leave the collection empty.

### How history is stored

```text
users/{uid}/hunts/{huntId}
  createdAt: number       ms timestamp
  filters: { budget, people, category, diet, radiusKm }
  locationLabel: string
  resultCount: number
  topPlace: string | null
```

Each search writes one small document (about 0.3 KB). The history panel subscribes to the
newest 50 documents with a live query, so new saves show up without a refresh. All reads and
writes go directly from the browser under the signed-in user's token; there is no server
in between.

Rules (`backend/firestore.rules`): a user can read, create and delete only documents under their own
`uid`. Updates are denied. Unauthenticated and cross-user requests get `PERMISSION_DENIED`.

Storage and cost tips:

- Keep the query limited (`limit(50)` already in `useHuntHistory.ts`). Do not load the full
  history on page load.
- Documents past the newest 50 still count toward storage. If you want a hard cap, delete
  the oldest document after a save when the list is full.
- Never store the full result list in the document. Keep only the filter summary, as the
  code does now.
- Stay on the Spark plan for a small app: Firestore allows 50,000 reads and 20,000 writes
  per day. A user opens one listener (up to 50 reads) and makes one write per search. Set a
  budget alert in Google Cloud Billing if you move to Blaze.

## Testing

### 1. Sign-in and history on localhost

1. Open the app at `http://127.0.0.1:5173`.
2. Click **Sign in with Google**, pick an account, and check the header shows your name.
3. Run a search. Open History and check the search is listed with the right budget, people,
   location and top place.
4. Refresh the page. You must stay signed in and the history must still be there.
5. Delete one history item. It must disappear at once.
6. Sign in with a second Google account in a fresh browser profile. It must not see the first
   account's history.
7. In the browser console there must be no `auth/unauthorized-domain`, `auth/operation-not-allowed`
   or `permission-denied` errors.

Common errors and their fix:

| Error | Cause | Fix |
| --- | --- | --- |
| `auth/unauthorized-domain` | Host is not in Authorized domains | Add `localhost` and `127.0.0.1` in Authentication → Settings → Authorized domains, then reload |
| `auth/operation-not-allowed` | Google provider is off | Enable Google in Sign-in method |
| `auth/popup-blocked` | Browser blocked the popup | Allow popups for the site, or use a redirect fallback |
| `permission-denied` in Firestore | Rules not published | Run `firebase deploy --only firestore:rules` |
| Google "Access blocked" page | Consent screen in Testing, account not added | Add the Gmail as a test user or publish the app |

### 2. Security rules tests

Use the Firebase Emulator Suite so tests never touch live data:

```bash
npm install --save-dev firebase-tools @firebase/rules-unit-testing
firebase emulators:start --only firestore
```

Test with the rules unit helpers: an unauthenticated client gets `permission-denied` on
`users/any/hunts`, user A can create and read `users/A/hunts/1`, user A gets
`permission-denied` on `users/B/hunts/1`, and an update is denied.

Quick manual check against the live project (must print `403`):

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  "https://firestore.googleapis.com/v1/projects/hangout-spot-finder/databases/(default)/documents/users/test/hunts?key=YOUR_WEB_API_KEY"
```

### 3. Performance

- **Lighthouse** in Chrome DevTools (Performance, Best Practices, Accessibility) on the built
  app (`npm run build && npm run preview`). The 3D intro mosaic and the live map iframe are
  the heaviest parts. Check the LCP and Total Blocking Time scores.
- **React Profiler** for search: time from submit to results. Most of the wait is the
  Nominatim calls (about one per second, cached per area for the session), not React.
- **Network panel**: confirm the Nearby search is cached after the first run for the same
  area, and that Firestore opens only one listener per signed-in user.

### 4. Load and endurance tests

Most of the backend is managed by Firebase, so you cannot meaningfully load-test Google
sign-in or Firestore from your laptop. Focus on the parts you own:

- **Static app load**: run `k6` against the built site or the deployed hosting URL.

  ```js
  import http from "k6/http";
  import { check, sleep } from "k6";

  export const options = {
    stages: [
      { duration: "30s", target: 20 },   // ramp up
      { duration: "2m", target: 20 },    // hold
      { duration: "30s", target: 0 },    // ramp down
    ],
  };

  export default function () {
    const res = http.get("https://YOUR-SITE.web.app/");
    check(res, { "status 200": (r) => r.status === 200 });
    sleep(1);
  }
  ```

  Watch for error rate, p95 latency and failed checks. Static hosting is a CDN, so it should
  stay flat.
- **Endurance (soak)**: keep 2 to 5 virtual users searching in a loop for 1 to 2 hours with
  the same script. Memory in the browser must stay flat. Check the Firebase console Usage
  tab: Firestore reads and writes must grow only with the searches you make.
- **Live places API**: Nominatim is a free public service with a limit of about one request
  per second. Do not run a load test against it. For real load tests of the search feature,
  run your own Nominatim/Overpass instance or switch to a paid places API, then test that
  backend directly.
- **Firestore limits**: if you need a real load test of the database, write a small k6 script
  that calls the Firestore REST API with a test user's ID token. Watch the quota page and
  keep each run short. Delete the test user and its data afterwards.
- **Client endurance**: run one Chrome tab with the app open for several hours. Confirm the
  intro animation stops when the tab is hidden (`prefers-reduced-motion` and
  `visibilitychange` are handled) and that no memory growth appears in the Performance
  monitor.

## Design

Flat palette only, no gradients. Light: ivory, wine red and dark blue. Dark: dark grey, white
and blue. Theme is stored in `localStorage` (`hangout-theme`) and applied before first paint.
