# Testing Guide (live system: OMSU Alumni Track)

Run every command in **Command Prompt** inside the project folder.

## One-time setup
```
npm install
npx playwright install
```

## 1. Unit tests: `npm test`
180 tests in `tests/unit/` run against the live system's own code on your computer. The database is
replaced by a stand-in (`tests/mocks/supabase.ts`), so no real data is read or changed.

| File | What it checks |
|---|---|
| `LoginPage.test.tsx` | Sign-in, 3-wrong-password lockout messages, deactivated accounts, unverified email, sign-up only for graduates whose name/birthday/sex match, weak/mismatched passwords, terms, email code, forgot password |
| `lib-importParser.test.ts` | Importing Excel/CSV and the official tracer sheet: headers, names, birthdays typed many ways, mobile numbers, programs, MALE/FEMALE sections, totals skipped |
| `lib-alumni.test.ts` | Current job, employment status, required profile fields (incl. proof of employment), saving and changing records |
| `lib-surveys.test.ts` | Survey builder, show-if logic, required answers, templates, BSIT PEO survey |
| `lib-text.test.ts` | Name formatting, Facebook links, feedback sorting (English/Filipino), percentages |
| `lib-dates-money.test.ts` | Dates, length of service, salary in pesos |
| `lib-programs-errors.test.ts` | Programs, roles, password strength, error messages |
| `Inputs.test.tsx` | Mobile number field, password strength meter |

## 2. Load test: `npm run test:load`
Runs against **https://omsualumnitrack.site**. Simulates 20 users browsing at the same time for
60 seconds. Users arrive one after another over the first 20 seconds (as real visitors do); each user
opens a page like a browser (page + JavaScript + CSS, the last two only once because browsers keep
them), waits 1 second, and opens another page. It first prints your download speed to the site.
Two times are shown for every request: **Server** (time until the server starts answering, also
called time to first byte) and **Total** (server time plus downloading the file on your own
connection). Passes when there are no errors and the server starts answering 99% of requests in
under 2 seconds. On a slow home connection the Total time can be much higher; that is your internet
speed, not the system.

Change the load: `set USERS=30&& set DURATION=90&& npm run test:load`

Timeouts (`CONNECT_TIMEOUT`, `BODY_TIMEOUT`) come from your own internet connection, not the
server: use fewer users on a slow connection (`set USERS=10&& npm run test:load`). Do **not** flood
the site from one computer (thousands of requests per second): Vercel's firewall treats that as an
attack and answers "403 Forbidden". One run downloads about 5 MB.

## 3. Compatibility test: `npm run test:compat`
Runs against **https://omsualumnitrack.site** in Chromium (Chrome, Edge), Firefox and WebKit
(Safari) on 6 screen sizes (18 combinations). Checks the landing page, FAQ, Terms of Use and
Privacy Policy pop-ups, the sign-in panel (empty-field check, show password, forgot password),
the sign-up panel (all fields, password strength) and a direct link to an inner page: no script
errors and no sideways scrolling. Nothing is submitted to the server.

Optional, also sign in and open every menu page with a **test** account:
```
set TEST_EMAIL=your-test-account@example.com
set TEST_PASSWORD=its-password
npm run test:compat
```
Make sure the password is correct: three wrong passwords lock the account for 30 minutes.

## Run everything
```
npm run test:all
```
