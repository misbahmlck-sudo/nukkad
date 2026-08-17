# NUKKAD — Firebase security review

_Written 2026-08-17, as part of wiring the local dev server and verifying the Realtime Database integration end to end._

## Bottom line

The database now has a rules file (`database.rules.json`) where before it had none, which closes the database root and limits access to the five branches the app actually uses. But the honest headline is this: **because the app has no Firebase Authentication, security rules cannot keep anyone out.** Rules can only decide based on _who_ is calling (`auth`) or on the _shape_ of the data being written. This app has no `auth` — shoppers are an anonymous device id and admins are checked entirely in the browser — so to the rules every visitor, and anyone who reads the public API key out of the page source, is the same faceless principal. They cannot be told apart, so they cannot be given different permissions. The rules I shipped are a real improvement over test-mode, but the actual fix is to add Firebase Auth, and I'd recommend doing that before this backend holds real customer data.

## The Web API key is not the problem

It's worth clearing this up first, because it's the thing that _looks_ alarming and isn't. The `apiKey` in `firebase-config.js` (`AIza...`) is safe to ship in the page. It's a project identifier, not a credential — Google designed it to live in client code, and every Firebase web app exposes it. It does not, by itself, grant any data access. What grants data access is the database's security rules. So the key being visible is expected; the rules being absent was the gap.

## The real problem: no Firebase Auth means rules can't enforce access

Realtime Database rules are the only server-side gatekeeper here (there is no backend of your own — the browser talks straight to Firebase). A rule can say "allow this read if `auth.uid` matches" or "allow this write if the data has these fields," and nothing else. With no Firebase Authentication in the app, `auth` is always null, so the only rules that let the current app keep working are ones that allow everyone. That means:

Anyone who opens the site — or who copies the API key and database URL from the page and talks to the database directly — can read every order (with the customer's name, phone, and shipping address), every customer record, the activity log, and the staff accounts; and can write to any of those branches. The rules cannot prevent this while the app still functions, because the app itself performs all of those reads and writes as an anonymous caller, and the rules can't distinguish a legitimate anonymous caller from a malicious one.

## The sharpest edge: admin password material is world-readable

The admin accounts are stored at `cms/staff`, and each record includes the password `salt` and `hash` (PBKDF2-SHA256). Two things make this more serious than it first looks:

First, the credentials are mirrored to Firebase because the app needs them there — admin login on a second device works by syncing the whole `cms` branch (staff included) down from the database. So the hashes _have_ to travel through the same world-readable channel as everything else.

Second, the sync is not admin-only. The listener that pulls the `cms` branch (`watchRemote` in `cms.js`) runs whenever Firebase is reachable, and `cms.js` is loaded by the customer storefront as well as the admin panel. So **every ordinary shopper's browser downloads all admin salts and hashes** as part of normal page load — they sit in memory on the customer site, not just behind the admin login.

A strong, unique admin password is still expensive to crack from a salted PBKDF2 hash, so this is not an instant account takeover. But an exposed salt+hash lets an attacker guess offline, with no rate limit, forever — and the seeded default (`owner@nukkad.example` / `nukkad123`) or any weak password falls immediately. Change the default password now regardless of anything else here.

## Why the obvious quick fixes don't actually work

**"Just strip the salt and hash before mirroring."** I checked this against the code and it breaks login. When a remote copy of `cms` arrives, `adoptRemote` replaces the whole in-memory document (`DB = remote`) — including staff. Login then reads `s.salt` and `s.hash` off that record. If the mirror is stripped, the hydrated records have no hash, so the next sync wipes the credentials every client logs in against, and admin login fails on any device that syncs. There's no variant of stripping that preserves cross-device admin login, because without a private server the shared database _is_ the only place the credentials can live. So I deliberately did **not** strip them — doing so would trade a real exposure for a broken auth feature, and quietly breaking a working feature is worse than a documented risk.

**"Just hide `cms/staff` with a rule."** Read rules cascade downward and can only _grant_ access, never revoke it: once `cms` is readable (and it must be, for the storefront to read site config), everything under it — including `staff` — is readable too. You can't allow `cms` and deny `cms/staff`. Hiding the hashes requires reading staff through a separate, auth-gated path, which requires Firebase Auth.

## What I shipped, and what it does and doesn't do

`database.rules.json` (previously missing, referenced by `firebase-config.js`) now:

- **Closes the root** (`".read": false, ".write": false`) so any path other than the five real branches is denied — an attacker can't dump data into new paths or read the database root wholesale.
- **Opens exactly the five branches the app uses** — `cms`, `orders`, `reviews`, `activity`, `shoppers` — with read and write, matching what the running app genuinely does. Nothing that works today breaks.
- **Carries a ready-to-enable hardened ruleset in comments** (validation + `auth`-gated staff/orders/customers) for the moment Firebase Auth is added.

This is strictly safer than the test-mode defaults it replaces, and it's honest about its ceiling: **it does not, and cannot, stop a determined reader from pulling orders/customers/staff while the app has no Auth.** It buys you a documented baseline and defense against arbitrary path abuse, not confidentiality.

## The real fix: add Firebase Authentication

The durable fix is to give callers a real identity so the rules have something to check:

- Sign shoppers in with **Firebase Anonymous Auth**, and key their basket under `shoppers/<auth.uid>` instead of a localStorage device id. Rules can then let a shopper touch only their own node.
- Sign admins in with **Firebase Auth** carrying a custom claim (`admin: true`, set with the Admin SDK). Rules can then gate `cms/staff`, `cms/draft`, `cms/customers`, `orderMeta`, the full `orders` list, and `activity` behind that claim — and the app can read staff through an admin-only path so the storefront stops downloading hashes.

The commented block at the bottom of `database.rules.json` is that ruleset, ready to switch on once Auth exists. This is a larger change than the current task — it touches login, the shopper device-id scheme, and the sync listener — so I've left it as a recommendation rather than making it silently. **I'm happy to implement it if you'd like**; it's the change that turns these rules from a baseline into an actual boundary.

## Immediate, no-code mitigations

Until Auth is in place: change the seeded admin password (`nukkad123`) and require strong admin passwords; keep the Firebase project locked to your own use; and treat everything in this database as effectively public — don't put anything there you wouldn't be comfortable a customer could read.

## Verification status — read this plainly

I could not test these rules or the live database from here. This project was validated in an **offline sandbox with no network access and no Firebase emulator** (the emulator needs Java, which isn't available). So:

- **What was verified:** the full read/write integration (all six RTDB operations — `set`, `push`, `update`, `remove`, `get`, and realtime `onValue`) through a faithful in-memory mock driving the _real_ app code, plus graceful degradation when the database is unreachable — all green (`node tools/t-fb.js`: 28 assertions, 13 controls). The site was also served over local HTTP (`node serve.js`) so the ES-module Firebase loader actually runs, with path-traversal blocked.
- **What was NOT verified:** no read or write was performed against the real `nukkad-94647` database, and **`database.rules.json` was never executed** — rules run only on Google's servers. Before deploying, paste the rules into the Firebase console → Realtime Database → Rules → **Rules Playground** and confirm a representative read and write on each branch, and after adding Auth, re-test the hardened version there.

---

_Files: `database.rules.json` (the rules), `tools/t-fb.js` (the end-to-end integration test), `serve.js` (the local dev server)._
