# FleetFlow account and Administrator setup

## Existing database

The current development database was inspected before changes and already has
three `ADMIN` accounts. The application does not expose account passwords, and
they cannot be recovered from their password hashes. Sign in at
`http://localhost:5173` using an Administrator email and password that you
already know. The authenticated account's role, fetched from `/auth/me`, controls
the available pages.

Do not run the first-Administrator bootstrap against this database: it will
deliberately refuse to run whenever any Administrator account exists.

## First Administrator on a fresh development database

1. Start PostgreSQL and Redis with `docker compose up -d`.
2. Configure these values locally in `backend/.env` (never commit them):

   ```dotenv
   BOOTSTRAP_ADMIN_ENABLED=true
   ADMIN_FULL_NAME=FleetFlow Administrator
   ADMIN_EMAIL=admin@example.test
   ADMIN_PASSWORD=replace-with-a-strong-password
   ```

   Replace the example email and password before running the command.
3. From the `backend` directory, run:

   ```powershell
   .\.venv\Scripts\python.exe -m alembic upgrade head
   .\.venv\Scripts\python.exe bootstrap_admin.py
   ```
4. Remove the `BOOTSTRAP_ADMIN_ENABLED`, `ADMIN_FULL_NAME`, `ADMIN_EMAIL`, and
   `ADMIN_PASSWORD` entries from the local environment after successful
   provisioning. The bootstrap refuses to run unless explicitly enabled, when
   an Administrator already exists, or when the email is already registered.
   It only creates a new Administrator and never promotes an existing account.

The old unrestricted `promote_user.py` utility has been removed. Public account
registration may request `DRIVER`, `DISPATCHER`, or `FLEET_MANAGER` access;
Administrator accounts cannot be self-registered. Every new account remains
inactive and pending until an Administrator approves it. Only an authenticated
Administrator can change account roles through `/auth/users/{user_id}`.

## Testing roles

1. Register separate accounts using the Register tab. The registration form
   requires a full name, email, a requested non-Administrator role, and a
   password meeting the policy below. Each registration remains pending and
   inactive until an Administrator approves it.
2. Sign in as an Administrator, open **Users**, and assign the test accounts
   the `FLEET_MANAGER`, `DISPATCHER`, or `DRIVER` role. The change is saved to
   PostgreSQL and takes effect on the next login/refresh.
3. To test Driver-owned data, a Fleet Manager or Administrator must create a
   driver profile and link its `user_id` to the account's numeric ID. The
   Driver API only returns that account's own profile and assigned vehicle.
4. Sign into each account at `http://localhost:5173`. Navigation and dashboard
   content use the role returned by the backend, not a role selector.

## Password policy

New registrations and bootstrap-created accounts require at least eight
characters, one uppercase letter, one lowercase letter, one number, and one
non-whitespace special character. Whitespace-only passwords are rejected, and
password confirmation must match. The backend enforces these checks before
hashing; the frontend mirrors them while the user types. Existing accounts
continue to authenticate by verifying their stored hash, without being forced
to change a previously valid password.

## Current application scope

The project includes authentication, role-specific dashboards, vehicles,
drivers, vehicle-driver assignment, Administrator account management,
shipments, trips, route estimates, location history, and live trip updates.
Driver trip, shipment, and vehicle reads are scoped to the authenticated
driver's linked profile.

The additive migration `a6b9c43fd821` adds maintenance records and fuel logs.
The later additive migration `e7b5d9c2410a` adds an optional service-centre
field without replacing existing maintenance data. `ADMIN` and
`FLEET_MANAGER` can manage maintenance; `DISPATCHER` has read-only maintenance
access and `DRIVER` access is scoped to the assigned vehicle. Fuel endpoints
remain restricted to `ADMIN` and `FLEET_MANAGER`. Fuel quantity and recorded
cost are available; fuel-consumption analytics are not reported because
complete fill-to-fill baselines are not available. Check the target database's
Alembic revision and back it up before migrating. See
[MILESTONE2.md](./MILESTONE2.md) for API access, migration history, tracking
limitations, and local verification steps.
