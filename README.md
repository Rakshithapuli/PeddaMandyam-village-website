# Peddamandyam Gram Panchayat – 22 Villages Digital Portal

Full-stack web application with cleanly separated **Frontend** (`HTML`, `CSS`, `JS`) and **Backend** (`Node.js`, `Express`, `MySQL`, `JWT RBAC`).

---

## Project Folder Structure

```text
peddamandyam-panchayat/
│
├── frontend/                     # FRONTEND (HTML + CSS + JS + Images)
│   ├── index.html                # HTML Part — Dashboard, Citizen Portal, Modals, Super Admin Pages
│   ├── css/
│   │   └── style.css             # CSS Part — Banner, Sidebar, 7 KPI Cards, 4-Col Villages, Print CSS
│   ├── js/
│   │   ├── i18n.js               # JS Part 1 — English + Telugu (తెలుగు) language dictionary
│   │   ├── api.js                # JS Part 2 — Fetch API client (auto-connects to localhost:5000)
│   │   └── app.js                # JS Part 3 — UI controller, CRUD, Calculator, CSV Export, Print
│   └── assets/
│       ├── leader.jpg            # Hero banner portrait
│       └── signboard.jpg         # పెద్దమండ్యం / PEDDAMANDYAM highway signboard
│
├── backend/                      # BACKEND (Node.js + Express REST API)
│   ├── server.js                 # Express server entry point (Port 5000)
│   ├── initDb.js                 # Auto-creates MySQL tables & seeds 22 villages + default users
│   ├── package.json              # Backend dependencies
│   ├── config/
│   │   └── modules.js            # 22 villages exact order, streetlight survey defaults, 15 modules
│   ├── middleware/
│   │   └── auth.js               # JWT authentication & role permissions (super_admin/admin/secretary/staff/citizen)
│   ├── utils/
│   │   └── audit.js              # Audit trail logger
│   └── routes/
│       ├── auth.js               # Login, Normal User Register, Super Admin User Management
│       ├── public.js             # Public KPIs, 22-village Streetlight Survey, Citizen Grievance & Tracker
│       ├── villages.js           # 22 Villages CRUD, Stats, Streetlight Survey Updates
│       ├── records.js            # All 15 Modules CRUD + Super Admin Portal Issues
│       ├── estimations.js        # Super Admin Roads & Drainage Measurements & Cost Calculator
│       └── cms.js                # Super Admin Dynamic Schemes & Website Settings CMS
│
├── config/                       # DATABASE & ENVIRONMENT CONFIG
│   ├── .env                      # MySQL credentials, PORT, JWT_SECRET
│   ├── db.js                     # MySQL2 connection pool
│   └── schema.sql                # Reference SQL schema
│
└── package.json                  # Root helper scripts
```

---

## How to Run in VS Code

### Prerequisites
1. **Node.js** installed (`node -v`).
2. **MySQL Server** running locally on `127.0.0.1:3306` with database `peddamandyam_panchayat`.
3. Open folder `c:\Users\dell\Downloads\peddamandyam-panchayat` in **VS Code** (`File → Open Folder`).

---

### Option A: Run Both Frontend + Backend Together (Recommended)
1. Open the VS Code Terminal (`Ctrl + ~`).
2. Install dependencies (only needed once):
   ```powershell
   npm install
   cd backend
   npm install
   cd ..
   ```
3. Initialize/verify the database and start the server:
   ```powershell
   npm start
   ```
   *(For auto-reload while editing backend code, run `npm run dev`)*
4. Open **http://localhost:5000** in your browser.

---

### Option B: Run Backend and Frontend Separately in VS Code
1. **Start Backend** in VS Code Terminal:
   ```powershell
   cd backend
   npm run dev
   ```
   Backend API runs on **http://localhost:5000**.
2. **Start Frontend** separately:
   - Right-click `frontend/index.html` in VS Code → **Open with Live Server** (runs on `http://127.0.0.1:5500/frontend/index.html`).
   - `frontend/js/api.js` automatically detects Live Server and connects all API requests to `http://localhost:5000`.

---

## Default Role Accounts (Seeded Automatically)

| Role | Email | Password |
| :--- | :--- | :--- |
| **Super Admin** | `superadmin@peddamandyam.local` | `SuperAdmin@2026` |
| **Admin** | `admin@peddamandyam.local` | `Admin@2026` |
| **Panchayat Secretary** | `secretary@peddamandyam.local` | `Secretary@2026` |
| **Village Staff** | `staff@peddamandyam.local` | `Staff@2026` |
| **Normal User** | `user@peddamandyam.local` | `User@2026` |
