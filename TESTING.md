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
41 tests in `tests/unit/`: login and roles, role-based navigation, profile saving to localStorage,
record filtering and course scoping, analytics totals, announcements, settings validation and data integrity.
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
Runs login, dashboard, records search and sign-out in Chromium, Firefox and WebKit (Safari engine)
across desktop, laptop, tablet and phone sizes. It checks for JS errors, sideways scrolling and broken charts.

## Run everything
```
npm run test:all
```
