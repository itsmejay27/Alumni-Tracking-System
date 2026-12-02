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
133 tests in `tests/unit/` covering every page: login and roles, every menu page for admin and alumni,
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

## Known bugs found by the tests
Tests named **"KNOWN BUG: ..."** pass while the bug still exists. When you fix a bug, its test turns
red; then change `it.fails(` to `it(` in that test so it guards the fix.

| # | Where | Bug |
|---|---|---|
| 1 | Login | `admin@omsc.edu.ph` with a **wrong** password still logs in, as an alumni account |
| 2 | Tracer Survey | Employment answers (status, company, job title, course, year) are **not saved** on submit |
| 3 | CSV export | Company/job names with a **comma** (e.g. `pte.,  Ltd.`) shift the columns (5 records) |
| 4 | CSV export | A **line break** in a company name (record `csv-36`) splits that alumnus across two lines |
| 5 | Announcements | After a delete, a new post reuses an existing ID, so deleting it **also deletes another notice** |
| 6 | Job Board | A posted job **never appears** in the list (only an alert is shown) |
| 7 | Job Board | **Alumni** can see the "Post a Job" button |
