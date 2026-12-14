# CSC 4710 Project 2 · Anna Johnson Flooring

The Node REST API lives in [backend](backend/). [db](db/) contains the MariaDB schema and [ER diagram](db/design.md). The API executes the ten numbered statements in [sql.txt](sql.txt) directly. Keep that file at the repository root. `frontend/` is reserved for the other maintainer.

## Local setup

Use Node.js 24, pnpm 11, and MariaDB with InnoDB (tested on MariaDB 12.3). Start the MariaDB service first. From the repository root, initialize a **fresh** database once with a MariaDB account allowed to create databases, tables and views.

```sh
mariadb -u root -p < db/setup.sql
```

This creates `csc4710` and loads `db/schema.sql`. If a DBA already created an empty database, run `mariadb -u USER -p DATABASE < db/schema.sql` instead. Neither script resets existing data. Use a dedicated runtime account with SELECT, INSERT, UPDATE and DELETE on this database. For example, as the database administrator, replace the password below before use.

```sql
CREATE USER 'flooring'@'127.0.0.1' IDENTIFIED BY 'replace-with-a-random-password';
GRANT SELECT, INSERT, UPDATE, DELETE ON csc4710.* TO 'flooring'@'127.0.0.1';
```

```sh
cd backend
pnpm install --frozen-lockfile
# Only for a fresh checkout. Preserve any existing .env.
test -f .env || install -m 600 .env.example .env
```

Set `HOST`, `DB_PORT`, `DB_USER`, `PASSWORD` and `DATABASE` in `backend/.env`. The HTTP listener uses `APP_HOST` and `PORT`. Set `FRONTEND_ORIGIN` to the browser application's exact origin, including the port. It defaults to `http://localhost:5173`.

For a fresh database, add `ADMIN_EMAIL=anna@example.org` and a private `ADMIN_PASSWORD` to the local file. For optional sample data add a separate `DEMO_PASSWORD`. Use distinct, randomly generated passwords of 12–128 characters. Run the first two commands once per database. The server only needs the database and HTTP settings after initialization.

```sh
pnpm admin
pnpm seed   # optional demo accounts, catalog, requests, installations and bills
pnpm start
```

Open [Swagger UI](http://127.0.0.1:5050/docs) or import the [OpenAPI JSON](http://127.0.0.1:5050/docs/json). These links use the default listener. Use the local API over loopback. Keep credential files private and out of Git.

## Test accounts

| Login | Password setting | Demo data |
| --- | --- | --- |
| Configured ADMIN_EMAIL | ADMIN_PASSWORD | Anna, contractor and dashboard access |
| lee@example.org | DEMO_PASSWORD | Two paid projects, one material overrun |
| jo@example.org | DEMO_PASSWORD | Two overdue bills |
| sam@example.org | DEMO_PASSWORD | Three open requests without an order |
| alex@example.org | DEMO_PASSWORD | Registered, no requests |

The demo creates accepted orders 9, 15, 13 and 24 days before seeding. Use a corresponding UTC month in `GET /dashboard/sales?month=YYYY-MM`. For a demo of the grace period, pay Jo's younger bill within 14 days of issue and refresh the overdue and problem-customer reports.

## Frontend integration

1. Use `POST /register` for new clients. Only simulated cards `tok_visa` and `tok_mastercard` are accepted. Never submit real card data. Payment records a full settlement against the current version with the registered test card. No funds move.
2. Call `POST /login`. Paste the returned token into **Authorize** in Swagger, or send `Authorization: Bearer <token>`. Sessions expire after 24 hours. Logout revokes the current session. Passwords are hashed with Argon2id. Only digests of session tokens are stored.
3. Fetch `/products` and `/projects`. Clients see their own projects and active products. Anna sees all projects and can retire products using a full `PUT` with `active: false`.
4. Refresh `GET /projects/{id}` after each action. It includes the client, rooms, photo IDs, quotes, materials, charges, negotiations, order, bill, versions and messages. Join rows by ID. The last quote is the latest. Use `order.quote_id` for the accepted agreement and `bill.version_id` for billing actions.
5. Send numeric inputs as JSON numbers. Monetary and measurement results are decimal strings. Dates are YYYY-MM-DD and timestamps are UTC. A 400 means invalid input, 401 requires login, 403 indicates a role mismatch and 404 can indicate a private project. On 409 refresh the resource before retrying.

## Verification

Run `pnpm test` from `backend/` on Linux with the MariaDB server and client binaries installed. The suite starts its own temporary socket-only database and removes it on exit. It ignores the application .env. It covers authentication, ownership, catalog history, photos, multi-room negotiation, concurrent actions, installation, revisions, disputes, simulated payment and all ten dashboard queries.
