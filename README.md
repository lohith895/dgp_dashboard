# 🏛️ DGP Financial Dashboard

Enterprise financial dashboard for the **Andhra Pradesh Police Department (DGP Office)**. It connects Tally Prime accounting companies, which run on on-premises Windows machines, to an always-available web dashboard. Police leadership and district unit officers use it to track income, expenditure, cash and bank balances, stock and assets across 26 districts and specialised units.

Built at **GNCS Private Limited**.

## ✨ Features

- **Live Tally Prime sync**: custom TDL/XML collections pull daybook, ledgers, group summaries, opening balances and closing stock from Tally, polled automatically
- **In-memory cache**: dashboard queries are served from RAM and keep working from the last good snapshot when Tally is offline
- **Financial KPIs**: income and expenditure statements, profit, net worth and working capital by unit and month
- **Cash and bank balances**, plus **stock and inventory valuation**
- **Analytics**: Chart.js visualisations, unit-to-unit comparison and benchmarking
- **Ledger explorer** with multi-level drilldowns down to individual vouchers
- **Forensic audit suite** (7 modules), including spreadsheet-driven bank reconciliation, purchase scrutiny and cash inspection
- **Asset master**: identification, legal, land and boundary records for police welfare assets
- **Fuel stations registry** with GPS mapping across 7 retail fuel brands
- **Security**: RBAC with a 7-admin quota, district-level data isolation, Argon2 password hashing, JWT sessions, 20-minute inactivity auto-logout, email-based password recovery and audit logging

## 🧱 Tech stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Vite, Chart.js, SheetJS (xlsx) |
| Backend | Node.js, Express, fast-xml-parser |
| Data | MongoDB (Mongoose), in-memory cache |
| Accounting | Tally Prime with custom TDL / XML requests |
| Auth | Argon2, JSON Web Tokens, Nodemailer |
| Testing | Playwright |
| Hosting | Ubuntu server (web) ↔ Windows machines running Tally |

## 🗺️ Architecture

```
Tally Prime (Windows, per unit) ──XML/TDL──▶ Node.js + Express ──▶ in-memory cache ──▶ React dashboard
                                                   │
                                                   └──▶ MongoDB (users, units, assets, fuel stations, audit logs)
```

## 🚀 Getting started

```bash
npm install
# create a .env with MONGODB_URI, JWT_SECRET, Tally host/port and SMTP settings
npm run build      # build the React frontend
npm start          # start the API + dashboard
```

Seed an admin with `node server/seed-admin.js`, then run the tests with `npx playwright test`.

## 📡 Main API routes

| Route | Purpose |
|---|---|
| `POST /api/auth/*` | Login, logout, password recovery |
| `GET /api/data` | Dashboard data for the signed-in user's units |
| `GET /api/dgp/daybook`, `/api/dgp/opb`, `/api/dgp/stock` | Raw Tally extracts |
| `POST /api/refresh` | Force a re-sync from Tally |
| `/api/admin/*` | Users, units and admins |
| `/api/assets/*`, `/api/fuel-stations/*` | Asset master and fuel station registry |
| `GET /api/status` | Tally connection and cache health |
