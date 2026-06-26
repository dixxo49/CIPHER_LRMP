# CIPHER 2.0 — Library Resource Management System

A functional prototype for intelligent library and campus resource allocation, built for the CIPHER 2.0 Hackathon (Phase 2).

The system handles study room bookings, device checkouts, conflict detection, and priority-based waitlist management across three user roles: student, staff, and admin.

---

## How to Run

### Prerequisites

- Node.js v18+
- npm

### Setup

```bash
git clone https://github.com/your-org/cipher-backend.git
cd cipher-backend
npm install
```

Create a `.env` file in the project root:

```env
PORT=3000
MONGODB_URI=your_mongodb_connection_string
```

> **No MongoDB?** That's fine. If the database is unavailable, the server automatically falls back to in-memory data so the full prototype remains runnable without any database setup.

### Start the Server

```bash
npm start
```

Open `http://localhost:3000` in your browser. You will land on the login page.

---

## Demo Login Credentials

Use these to walk through the prototype as each role:

| Role    | Email                 | Password       |
|---------|-----------------------|----------------|
| Student | anika@student.edu     | `Library2026!` |
| Staff   | mina@library.edu      | `Staff2026!`   |
| Admin   | devon@cipher.edu      | `Admin2026!`   |

Sample resources (study rooms, devices, books) and activity log entries are seeded automatically on first run.

---

## Core Logic Demonstrated

### Conflict Detection
When a booking request comes in, the system checks for time slot overlaps on the same resource for the same date. Conflicting requests are rejected with a clear error and the user is offered the option to join the waitlist.

### Priority-Based Waitlist
Waitlist entries are ranked by a calculated priority score (0–99) based on:
- Booking type: `Exam priority` (base 84) vs `Standard` (base 56)
- User role: admin (+12), staff (+8), student (+0)
- A small random variance to reflect real-world queue variation

Higher scores rank first. When a resource becomes available, the top-ranked waitlist entry is promoted.

### Allocation Flow
`Login → Browse Resources → Reserve → Conflict Check → Confirm or Join Waitlist`

Staff can process physical checkouts and returns via barcode scan (`POST /api/staff/scan`), which updates resource status in real time and triggers waitlist promotion if applicable.

### Real-Time Interface Synchronization
The frontend uses an optimized 5-second background polling engine (`syncDashboardState`) that seamlessly updates resource status badges, sidebar count indicators, the recent activity log, and waitlist ranking positions simultaneously across all active user sessions without requiring a manual page reload.

### Exam Mode
Admins can toggle a system-wide exam mode flag that adjusts booking priority scoring across the platform.

---

## Project Structure

```
cipher-backend/
├── server.js       # All API routes, schemas, and core logic
├── package.json
├── .env            # Environment variables (not committed)
├── .gitignore
└── public/         # Frontend HTML served by Express
    ├── login.html
    └── index.html
```

---

## API Overview

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/login` | Authenticate and return role-based session |
| `GET` | `/api/resources` | List all resources |
| `GET` | `/api/resources/search?q=` | Search by title, author, or category |
| `POST` | `/api/bookings` | Create a reservation (conflict-checked) |
| `POST` | `/api/bookings/waitlist` | Join waitlist for a resource |
| `GET` | `/api/waitlist?resourceId=` | View ranked waitlist for a resource |
| `GET` | `/api/dashboard/stats` | Live stats: rooms available, conflicts, bookings today |
| `GET` | `/api/activity` | Recent system activity log |
| `POST` | `/api/staff/scan` | Staff barcode scan (checkout / return) |
| `POST` | `/api/config/toggle` | Admin: toggle exam mode |

---

