<div align="center">

<img src="https://assetverse-16573.web.app/logo.png" alt="AssetVerse Logo" width="96" />

# AssetVerse

**Full-stack corporate asset management platform for HR teams and employees.**

Track company equipment, process asset requests with approval workflows, enforce team seat limits, and upgrade subscription plans securely with Stripe.

[![Live Demo](https://img.shields.io/badge/Live_Demo-Firebase-FFCA28?style=for-the-badge&logo=firebase&logoColor=black)](https://assetverse-16573.web.app/)
[![API Status](https://img.shields.io/badge/REST_API-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)](https://assetverse-three.vercel.app/)
[![React](https://img.shields.io/badge/React-18-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?style=for-the-badge&logo=mongodb&logoColor=white)](https://www.mongodb.com/)

[Features](#-key-features) • [Architecture](#-architecture) • [Tech Stack](#-tech-stack) • [API Endpoints](#-api-endpoints) • [Local Setup](#-local-setup)

</div>

---

## 💡 The Problem It Solves

Growing teams often lose track of laptops, accessories, and consumables across spreadsheets and chat messages. **AssetVerse** centralizes the entire lifecycle in one role-based web app:

- **HR managers** manage inventory, approve/reject requests against real-time stock and seat limits, and scale team capacity via Stripe Checkout.
- **Employees** browse available equipment, submit requests with notes, return returnable items, print asset reports, and view their team.

---

## ✨ Key Features

### 👔 HR Manager Portal
- **Full Asset CRUD:** Add, edit (with assigned-unit validation), delete (blocked if actively assigned), search, and filter by type or stock availability.
- **Request Workflow:** Approve or reject employee requests; approval atomically decrements stock, prevents double-processing, and auto-affiliates employees up to the active package limit.
- **Team Management:** View affiliated employees with both **assigned** and **pending** asset counts; removing an employee automatically returns their approved assets to stock.
- **Subscription Upgrades:** Tiered plans (**Basic – 5**, **Standard – 10**, **Premium – 20** employees) integrated with Stripe Checkout and idempotent server-side payment verification.

### 💼 Employee Portal
- **Asset Catalog:** Search and browse in-stock assets and submit requests with optional notes (duplicate pending requests prevented server-side).
- **My Assets:** Search/filter approved assets, return returnable equipment, and export a print-ready asset report via `window.print()`.
- **My Team:** View affiliated colleagues and upcoming birthdays in the current month.

### 🔐 Security & Engineering Highlights
- **Dual-Layer Auth:** Firebase ID token verification (via Firebase Admin SDK) on signup/login, issuing role-scoped custom JWTs (`7d`) for protected API calls.
- **Role-Based Access Control:** Express `requireRole("hr")` middleware and strict ownership checks on asset edits, deletions, request approvals, returns, and payment verification.
- **Data Integrity:** Atomic MongoDB conditional updates prevent negative stock, double-approvals, and double-returns; `upsert` + `$setOnInsert` keeps Stripe payment verification idempotent.
- **Serverless-Ready Backend:** Cached MongoDB connection promise with `5s` selection timeout and unified `503`/`500` error handling tailored for Vercel Functions.
- **Resilient Frontend UX:** Proper Axios interceptor cleanup (no duplicate listeners), guarded registration sync (prevents race conditions), error/retry states on profile sync and package loading.

---

## 🏗️ Architecture

```mermaid
flowchart LR
    U["Browser (React + Vite)"] --> FA["Firebase Auth"]
    U --> API["Express REST API (Vercel)"]
    FA -- "ID Token" --> API
    API -- "Verify Token" --> Admin["Firebase Admin SDK"]
    API -- "Issue / Verify" --> JWT["Custom JWT"]
    API --> DB["MongoDB Atlas"]
    API --> Stripe["Stripe Checkout"]
    Stripe -- "session_id" --> U
    U -- "POST /api/payments/verify" --> API
```

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite 5, React Router 6, TanStack Query 5, Axios, React Hook Form, Tailwind CSS 3, DaisyUI 4, Framer Motion, React Hot Toast |
| **Backend** | Node.js, Express 4, MongoDB 6 (Native Node.js Driver), JSON Web Token (`jsonwebtoken`), Firebase Admin SDK, Stripe SDK, CORS, dotenv |
| **Auth & Payments** | Firebase Authentication, Stripe Checkout (server-side session + verification) |
| **Deployment** | Firebase Hosting (client), Vercel Serverless Functions (API), MongoDB Atlas |

---

## 🔌 API Endpoints

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/` | Public | Health check (`status`, `firebaseAdmin`) |
| `GET` | `/api/packages` | Public | List subscription packages |
| `POST` | `/jwt` | Firebase Token | Exchange Firebase ID token for session JWT |
| `POST` | `/users` | Firebase Token | Create/return authenticated user profile |
| `GET` | `/api/users/profile` | JWT | Fetch logged-in user's profile |
| `GET` | `/api/assets` | JWT | List assets (supports `search`, `available=true`, `hrEmail`) |
| `POST` | `/api/assets` | HR | Add a new asset |
| `PATCH` | `/api/assets/:id` | HR (Owner) | Edit asset details & safely recalculate available quantity |
| `DELETE` | `/api/assets/:id` | HR (Owner) | Delete unassigned asset |
| `POST` | `/api/requests` | JWT | Request an in-stock asset (blocks duplicate pending) |
| `GET` | `/api/my-assets` | JWT | Employee's approved assets (`search`, `type`) |
| `GET` | `/api/requests` | HR | Incoming requests for HR's assets |
| `PATCH` | `/api/requests/:id` | HR (Owner) | Approve/reject request with seat-limit & atomic stock check |
| `PATCH` | `/api/return-asset/:id` | Owner / HR | Return a returnable asset and restore stock |
| `GET` | `/api/my-team` | JWT | Affiliated teammates and birthdates |
| `GET` | `/api/hr/employees` | HR | Employees list with assigned & pending asset counts |
| `DELETE` | `/api/hr/employees/:id` | HR | Remove employee and auto-return their assets |
| `POST` | `/create-checkout-session` | HR | Create Stripe Checkout session for a package |
| `POST` | `/api/payments/verify` | HR | Verify paid Stripe session (idempotent) & upgrade limit |

---

## 📁 Project Structure

```text
Asset-Verse/
├── backend/
│   └── server/
│       ├── index.js          # Express API, auth middleware, MongoDB & Stripe logic
│       ├── package.json
│       └── vercel.json       # Vercel serverless routing config
└── client/
    └── AssetVerse/
        ├── public/logo.png   # Brand icon & logo
        ├── src/
        │   ├── components/   # Navbar, Footer
        │   ├── contexts/     # AuthProvider (Firebase + JWT + DB profile sync)
        │   ├── firebase/     # Firebase client initialization
        │   ├── hooks/        # useAxiosPublic, useAxiosSecure
        │   ├── layouts/      # MainLayout
        │   ├── pages/        # Home, Login, JoinHR, JoinEmployee, Profile
        │   │   ├── employee/ # MyAssets, RequestAsset, MyTeam
        │   │   └── hr/       # AddAsset, AssetList, AllRequests, MyEmployeeList, UpgradePackage
        │   └── routes/       # router, PrivateRoute, HRRoute
        ├── firebase.json     # Firebase Hosting SPA config
        └── package.json
```

---

## 🚀 Local Setup

### Prerequisites
- Node.js **v18+**
- MongoDB Atlas cluster (or local MongoDB)
- Firebase project with **Email/Password** Auth enabled & a Service Account key
- Stripe account (Test mode secret key)

### 1. Clone the repository
```bash
git clone https://github.com/jahan-d/Asset-Verse.git
cd Asset-Verse
```

### 2. Run the backend
```bash
cd backend/server
npm install
```
Create `backend/server/.env`:
```env
PORT=5000
MONGO_URI=<your-mongodb-connection-uri>
JWT_SECRET=<strong-random-secret>
STRIPE_SECRET_KEY=sk_test_<your-stripe-secret-key>
FIREBASE_SERVICE_ACCOUNT=<single-line-service-account-json>
CLIENT_URL=http://localhost:5173
```
*(Alternatively, place `serviceAccountKey.json` in `backend/server/` for local dev — it is gitignored.)*
```bash
npm run dev
```

### 3. Run the frontend
```bash
cd client/AssetVerse
npm install
```
Create `client/AssetVerse/.env`:
```env
VITE_API_URL=http://localhost:5000
VITE_FIREBASE_API_KEY=<your-api-key>
VITE_FIREBASE_AUTH_DOMAIN=<your-auth-domain>
VITE_FIREBASE_PROJECT_ID=<your-project-id>
VITE_FIREBASE_STORAGE_BUCKET=<your-storage-bucket>
VITE_FIREBASE_MESSAGING_SENDER_ID=<your-sender-id>
VITE_FIREBASE_APP_ID=<your-app-id>
```
```bash
npm run dev
```

---

## 🧠 What I Learned & Planned Improvements

**Key takeaways from building & maintaining this project:**
- Handling serverless cold starts and DB connection reuse on Vercel (plus diagnosing Atlas M0 auto-pause).
- Eliminating subtle full-stack bugs: React StrictMode duplicate Axios interceptors, auth-observer signup race conditions, and non-idempotent payment callbacks.
- Writing atomic MongoDB updates so concurrent requests can't corrupt stock counts.

**Next on the roadmap:**
- Editable user profile page (`PATCH /api/users/profile`)
- Server-side pagination for large asset/request tables
- Automated API integration tests and CI build checks

---

## 👨‍💻 Author

**Jahan** — Full-Stack Developer (MERN)
- Portfolio: [jahan-d.web.app](https://jahan-d.web.app)
- GitHub: [@jahan-d](https://github.com/jahan-d)
