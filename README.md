# CSC-4710 Project 2 - Flooring Sales & Installation Management

A database-driven web application for a flooring sales and installation business operated by **Anna Johnson**. Clients can request projects involving multiple rooms and flooring products; Anna can manage the catalog, prepare and negotiate quotes, track installation orders, issue and revise bills, and review business reports.

**Course:** CSC-4710 · **Repository:** [arian0418/CSC-4710-project-2](https://github.com/arian0418/CSC-4710-project-2)

> **Development status:** Arian's frontend implementation is now present in `frontend/`, alongside Timo's existing backend and database. API contracts have been reviewed; all 10 frontend helper tests passed; live database/browser verification remains pending.

## Project requirements

### Client and contractor workflow

1. **Client registration and authentication:** Clients register with their name, address, phone, email, and simulated card token. Each account receives a unique ID. The API provides login, session lookup, and logout.
2. **Flooring catalog:** Anna manages flooring products, including category, manufacturer/brand, material, color, price, pricing unit, dimensions, coverage, and description.
3. **Project requests:** Clients enter a service address, preferred installation dates, budget, notes, and one or more rooms or areas. Each room specifies its dimensions or area, product, existing floor, removal requirement, and optional installation pattern. Projects may include up to five photos.
4. **Quotes and negotiation:** Anna can reject a request or issue a quote with materials, waste allowance, labor, and additional charges or discounts. Clients can accept, reject/cancel, or counter a quote. Historical proposals and responses must remain available.
5. **Orders and installation:** Accepting a quote creates an order. Anna records scheduling, status, actual material usage, installed area, and completion details.
6. **Billing and payment:** Anna issues a bill, revises it when appropriate, and responds to disputes. Clients can dispute or pay the bill. Previous bill versions and discussion history remain stored.
7. **Anna's dashboard:** Ten reports must be viewable through the website, not only through a database tool.

The graphical website is implemented; end-to-end verification and the demonstration remain outstanding.

## Technology

| Layer | Current implementation |
| --- | --- |
| Backend | Node.js 24+, Fastify 5, JavaScript ES modules |
| Database | MariaDB/MySQL-compatible SQL, `mariadb` Node.js connector |
| Authentication | Argon2 password hashing, bearer sessions |
| API documentation | OpenAPI / Swagger UI |
| Validation | TypeBox schemas |
| Frontend | HTML, CSS, JavaScript ES modules, Node.js static server |
| Tests | Node.js test runner; shell script starts a temporary MariaDB instance |

The backend defaults to `http://127.0.0.1:5050`. Swagger UI is available at `http://127.0.0.1:5050/docs`. CORS currently defaults to `http://localhost:5173` for the planned frontend.

## Repository structure

```text
CSC-4710-project-2/
├── backend/
│   ├── .env.example       # Environment variable template
│   ├── package.json       # Node version, dependencies, scripts
│   ├── pnpm-lock.yaml
│   ├── src/
│   │   ├── app.js         # Fastify setup, route registration, Swagger
│   │   ├── server.js      # Application startup
│   │   ├── db.js          # MariaDB pool and transaction utilities
│   │   ├── auth.js        # Registration, login and sessions
│   │   ├── catalog.js     # Flooring product operations
│   │   ├── projects.js    # Requests and room management
│   │   ├── photos.js      # Project photo handling
│   │   ├── quotes.js      # Quotations and negotiation
│   │   ├── orders.js      # Installation orders
│   │   ├── billing.js     # Bills, disputes and payments
│   │   └── dashboard.js   # Website dashboard report endpoints
│   ├── scripts/
│   │   ├── admin.js       # Create contractor account
│   │   ├── seed.js        # Populate demonstration records
│   │   └── fixtures.js    # Seed source data
│   └── test/              # API tests and MariaDB test runner
├── db/
│   ├── schema.sql         # Relational tables, keys, checks and views
│   ├── setup.sql          # Database creation and schema loading
│   └── design.md          # Mermaid ER diagram and design assumptions
├── frontend/
│   ├── index.html         # Website entry point
│   ├── style.css          # Responsive styling
│   ├── app.js             # Client and contractor workflows
│   ├── api.js             # API integration
│   ├── server.js          # Local website server
│   ├── package.json       # Startup and test scripts
│   ├── api.test.js        # Helper regression tests
│   └── README.md          # Frontend instructions
├── sql.txt                # Numbered dashboard SQL queries
├── .gitignore
└── README.md
```

## Requirements

Install:

- **Node.js 24 or newer** and **npm** (the project also contains a pnpm lockfile).
- **MariaDB or a compatible MySQL server**, running and accessible to your database account.
- A SQL client such as the `mariadb` command-line client or MySQL Workbench for initial setup.

**XAMPP is not required** if a database server is already installed. SQL tools are for setup/debugging; the assignment requires normal application operations through the website.

## Installation and database setup

### 1. Clone the repository

```bash
git clone https://github.com/arian0418/CSC-4710-project-2.git
cd CSC-4710-project-2
```

### 2. Create the database and tables

Execute `db/schema.sql` against a new database named `csc4710`. One option with the MariaDB CLI, from the repository root, is:

```bash
mariadb -u root -p -e "CREATE DATABASE IF NOT EXISTS csc4710 CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mariadb -u root -p csc4710 < db/schema.sql
```

Alternatively, `db/setup.sql` provides `CREATE DATABASE`, `USE`, and a MariaDB client `SOURCE db/schema.sql` directive. Run it from the repository root in a client that supports `SOURCE`, or open the schema in Workbench and execute it against `csc4710`.

**Important:** The schema uses `CREATE TABLE` without `IF NOT EXISTS`; initialize it on an empty database rather than rerunning it over populated tables.

### 3. Configure environment variables

From the repository root:

```powershell
cd backend
Copy-Item .env.example .env
```

Edit `backend/.env` for your local database:

```dotenv
PORT=5050
APP_HOST=127.0.0.1
HOST=127.0.0.1
DB_PORT=3306
DATABASE=csc4710
DB_USER=root
PASSWORD=YOUR_LOCAL_DATABASE_PASSWORD

ADMIN_EMAIL=anna@example.org
ADMIN_PASSWORD=CHOOSE_A_STRONG_ADMIN_PASSWORD
DEMO_PASSWORD=CHOOSE_A_STRONG_DEMO_PASSWORD
```

Replace the illustrative values with your own. Passwords for the admin/seed scripts must be **12-128 characters**. Never commit `.env`, credentials, session tokens, or real payment details. The code uses simulated card tokens (`tok_visa` and `tok_mastercard`), not actual card numbers.

### 4. Install dependencies and start the backend

With the terminal in `backend/`:

```bash
npm install
npm start
```

When the database is reachable, the application starts on the configured address. Open:

- **API documentation:** http://127.0.0.1:5050/docs
- **API base URL:** http://127.0.0.1:5050

The backend starts only when its database connectivity check succeeds.

### 5. Create the contractor and optional sample data

From `backend/`, after setting `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `DEMO_PASSWORD` in `.env`:

```bash
npm run admin
npm run seed
```

- `npm run admin` adds Anna Johnson's contractor account.
- `npm run seed` adds sample flooring products, clients, projects, orders, installations, and billing data for development and report testing.

**Run these scripts on a fresh development database.** They insert records and are not intended as repeatable database resets. The admin login uses the configured `ADMIN_EMAIL` and `ADMIN_PASSWORD`. Seeded client passwords use `DEMO_PASSWORD`; check `backend/scripts/fixtures.js` for the generated sample names.

## Using the application

**Current state:** Start Timo's backend first, then open a separate PowerShell terminal at the repository root and run:

```powershell
cd frontend
npm start
```

Open **http://localhost:5173**. No frontend dependencies are required.

The frontend provides interfaces for account registration/login, catalog browsing, project requests, room entry, photo upload, quote review and negotiation, orders, billing, payment, and quote/bill history. Anna's contractor view provides interfaces for product management, quote preparation, order completion, bill management, and the ten dashboard reports.

API authentication uses a bearer token from `POST /login`:

```text
Authorization: Bearer <token-from-login>
```

For route definitions and request/response shapes, use the generated API documentation at `/docs`.

## Anna Johnson's dashboard queries

The ten statements in **`sql.txt`** are labeled in the order required by the assignment. The backend loads them in `backend/src/dashboard.js` and exposes contractor-only routes.

| # | Report | API endpoint |
| --- | --- | --- |
| 1 | Best Customers | `GET /dashboard/best-customers` |
| 2 | Window Shoppers | `GET /dashboard/window-shoppers` |
| 3 | This Month's Flooring Sales | `GET /dashboard/sales?month=2026-03` |
| 4 | Registered but Inactive Clients | `GET /dashboard/inactive` |
| 5 | Largest Flooring Project | `GET /dashboard/largest` |
| 6 | Most Popular Flooring Materials | `GET /dashboard/popular` |
| 7 | Material Cost Analysis | `GET /dashboard/overruns` |
| 8 | Overdue Bills | `GET /dashboard/overdue` |
| 9 | Problem Customers | `GET /dashboard/problem-customers` |
| 10 | Excellent Customers | `GET /dashboard/excellent-customers` |

The monthly sales query requires a `YYYY-MM` month parameter. These routes require an authenticated contractor session. The website dashboard provides controls for all ten reports; live results still require verification.

## Database design

The relational schema is defined by **`db/schema.sql`**, with an ER diagram and assumptions in **`db/design.md`**.

Major tables include `users`, `sessions`, `products`, `projects`, `rooms`, `photos`, `quotes`, `materials`, `charges`, `negotiations`, `orders`, `installations`, `bills`, `bill_versions`, `bill_messages`, and `payments`. Database views include `quote_totals` and `billing`.

The design maintains historic quote and billing records instead of overwriting earlier versions. It uses primary and foreign keys, uniqueness rules, check constraints, and transactional API operations.

## Testing

Backend tests live in `backend/test/`. On a **Linux or compatible shell environment** with MariaDB server/client utilities available, run from `backend/`:

```bash
npm test
```

The test script uses `sh`, `mariadb-install-db`, and `mariadbd` to start a temporary local test database, then runs `node --test`. **It is not a native Windows PowerShell test runner.** The command's success has not been independently verified here; run it locally and inspect its output.

For project grading, the dashboard demonstration must be completed **through the website**: show a meaningful query result, explain it, change relevant data using the website, rerun the same report, and explain the changed result. Both the before and after results must contain meaningful data.

### Frontend verification

From `frontend/`, run `npm test` for the ten helper regression tests. API route and payload definitions were reviewed against the existing backend. The uploaded repository ZIP was tested using Node.js 22.16.0: all 10 frontend helper tests passed, app.js and server.js passed syntax checks, and the frontend HTTP server returned 200. Browser navigation was blocked by the environment (ERR_BLOCKED_BY_ADMINISTRATOR). Full backend/database testing was blocked by missing MariaDB, unavailable cached Fastify dependencies, and the environment's Node version being below the backend's Node 24 requirement. Database persistence and before/after report results remain unverified. Follow `frontend/README.md` for the integration checklist. No passing end-to-end result is claimed.

## Submission checklist

The assignment requires:

- **Project PDF:** title “Project 2”; both partners' names and Access IDs; video URL; E-R diagram; relational schema.
- **`sql.txt`:** SQL statements for each of the ten numbered dashboard queries.
- **Demonstration video:** both partners participate. Show website features and explain dashboard results before and after relevant changes; no need to show application source code.
- **ZIP archive:** all project source code, `sql.txt`, database setup scripts, and this README.
- **README details:** software, database settings, installation, initialization, startup, website URL, test accounts, partner contributions, and hours worked together.

**For the final submission:** Confirm the frontend startup and website URL on the demonstration machine; confirm tested demo account credentials; and update the assigned responsibilities with actual completed contributions and record collaboration hours.

## Team contributions

The project is divided into frontend and backend responsibilities.

### Arian Azad - Frontend developer

- Design and implement the complete client and contractor website in `frontend/`.
- Build registration, login, catalog browsing and management, multi-room project requests, and photo uploads.
- Build interfaces for quote creation, negotiation, acceptance and rejection, installation orders, project completion, billing, disputes, simulated payments, and historical records.
- Implement Anna Johnson's dashboard interface for all ten required SQL reports, including the month/year filter.
- Connect the frontend to Timo's backend API, handle authentication, validation, loading states, and errors, and test the integrated website.
- Prepare the frontend portion of the demonstration.

### Timo - Backend developer

- Develop and maintain the backend API and database integration.
- Implement server-side authentication, authorization, validation, and business workflows.
- Maintain the relational database schema, database setup scripts, and dashboard SQL queries.
- Provide API documentation and support backend testing and frontend integration.
- Prepare the backend-related portion of the website demonstration.

Both partners will collaborate on integration, end-to-end testing, and the required submission materials. These are assigned responsibilities, not a claim that all work is already completed.

**Approximate hours spent working together:** To be recorded before submission.

## Project scope

Remote hosting, a separate user's manual, and a developer's manual are specified in the assignment as **honors-only** components. The core project requires the functional website, relational design, ten reports, and required submission materials.

---

*CSC-4710 - Wayne State University · Project 2*
