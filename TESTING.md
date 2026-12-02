# Testing Guide

All commands run from **Command Prompt** (or PowerShell) inside the project folder.

## One-time setup
```
npm install
npx playwright install
```
(`npx playwright install` downloads Chromium, Firefox and WebKit/Safari for the compatibility test.)

## 1. Unit tests
```
npm test
```
142 tests in `tests/unit/` covering every page: login and roles, every menu page for admin and alumni,
mobile menu and sidebar, Tracer Survey form, Alumni Records filters/search/details popup/CSV export,
analytics numbers (employment and tracked rate per course and batch), announcements (post, delete, course visibility),
Job Board (filters, show more, post form), Settings (validation, picture upload), Home, Contact,
College Officials, and data integrity.
Use `npm run test:watch` to re-run automatically while you edit code.

## 2. Load test
```
npm run test:load
```
Builds the app, serves the production build and sends 100 concurrent connections for 20s to each route.
It passes if there are 0 errors and p99 latency is under 2000 ms. To change the load in Command Prompt:
```
set CONNECTIONS=500
set DURATION=30
npm run test:load
```
(PowerShell: `$env:CONNECTIONS=500; $env:DURATION=30; npm run test:load`)

## 3. Compatibility test
```
npm run test:compat
```
Opens every admin and alumni page, searches records, opens a record's details, and submits the tracer
survey in Chromium, Firefox and WebKit (Safari engine) across desktop, laptop, tablet and phone sizes. It checks for JS errors, sideways scrolling and broken charts.

## Run everything
```
npm run test:all
```

## Bugs found by the tests (all fixed)
Each fix has a test named **"FIXED: ..."** so the bug cannot come back unnoticed.

| # | Where | Bug | Fix |
|---|---|---|---|
| 1 | Login | Admin email with a wrong password logged in as alumni | Admin emails now require their own password |
| 2 | Tracer Survey | Employment, course and feedback answers were not saved | All answers are saved and shown again when reopened |
| 3 | CSV export | Commas in company/job names shifted the columns | Values are quoted properly (opens correctly in Excel) |
| 4 | CSV export | A line break in a company name split a row in two | Line breaks become spaces; file is UTF-8 for names like NUÑEZ |
| 5 | Announcements | Deleting a new post could delete another notice | Every post gets a unique ID |
| 6 | Job Board | Posted jobs never appeared in the list | New jobs appear at the top with all details |
| 7 | Job Board | Alumni could see "Post a Job" | Only admin accounts can post jobs |

The build is also split into smaller files (largest 372 KB instead of 852 KB), so the site loads faster
and the "chunks larger than 500 kB" warning is gone.
