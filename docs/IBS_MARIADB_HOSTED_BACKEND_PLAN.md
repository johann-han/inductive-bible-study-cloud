# IBS and Kerygma — Hosted MariaDB backend

Status: database schema and validation design. Not deployed.

## Why this route is being evaluated

The Africanhost DirectAdmin database screen supplied on 3 December 2026 shows:

- MariaDB 10.11.19.
- Two of three database slots used, leaving one slot at the time of the screenshot.
- Combined displayed size of the two existing databases: 36.27 MB.
- Database hostname: localhost, with the displayed Unix socket path.
- The existing WordPress databases are not to be altered.

The public hosting package listing describes a Standard Hosting tier with three MySQL databases, five subdomains and 1 GB of disk space. The user's exact active package and remaining disk quota have not yet been confirmed in the hosting client area. Do not treat the package listing as proof of the user's exact quota.

A dedicated database can hold both IBS and Kerygma. Separate table groups keep the applications logically separated without consuming two database slots.

## Target architecture

- IBS and Kerygma remain on their current application hosting while the database backend is evaluated.
- A dedicated API subdomain on the website hosting server serves the PHP 8.3 API over HTTPS.
- The PHP API connects to MariaDB locally through localhost or the hosting account's local database socket.
- Browser applications communicate with the PHP API over HTTPS. They must never connect to MariaDB directly.
- No database port is opened to the public internet.
- The current WordPress databases and their users remain untouched.

The proposed API host is api.woordvanlewe.co.za, subject to confirmation that a subdomain slot is available and that DirectAdmin can issue SSL for it. Do not create the subdomain until the hosting quota has been confirmed.

## MariaDB compatibility notes

The target shown by the user is MariaDB 10.11.19. MariaDB's JSON type is a LONGTEXT alias with JSON validation support; it is not stored as MySQL's binary JSON representation. The schema uses JSON columns, checks that the relevant documents are JSON objects, and keeps the complete payload intact. Application code must not rely on MySQL-only JSON storage behaviour.

The schema uses InnoDB, foreign keys and DATETIME(6) values interpreted as UTC. The application must set database sessions to UTC and bind user data through PDO prepared statements.

## Tables created by the proposed schema

| Table | Purpose |
|---|---|
| ibs_users | Invitation-only app accounts, role, status and password hash |
| ibs_user_sessions | Hashed opaque session token, CSRF token hash, expiry and revocation |
| ibs_invitation_tokens | Hashed one-time invitation tokens |
| ibs_rate_limits | Persistent login, invitation and access-request rate-limit buckets |
| study_records | IBS per-user book/chapter notes, all four stages, JSON metadata and soft deletion |
| kerygma_sermons | Kerygma per-user sermon payload and soft deletion |
| ibs_access_requests | Public requests for access, privately reviewed by administrators |
| ibs_schema_migrations | Version of the schema applied |

The study_records.sections JSON document keeps the existing metadata structure, including scripture markups, cross-references, related passages, verse maps, outline data, version history, evidence links, study claims, stage reviews and unrecognised future keys. Doctrine is supported directly as an active stage in the new schema while the original JSON marker fields remain available for round-trip compatibility.

Kerygma sermon_data is stored as a JSON object without flattening or discarding nested sermon fields.

## Authentication and ownership design

The new backend must not accept user_id as authority from a browser request.

- PHP verifies the session token against ibs_user_sessions.
- Session tokens are random, high-entropy values; only SHA-256 token hashes are stored.
- Session cookies are Secure, HttpOnly and SameSite=Lax, with a host-only __Host- cookie name where the HTTPS subdomain deployment supports it.
- The API must check the exact Origin allowlist and use a CSRF header on state-changing requests.
- The server takes the owner ID from the verified session, never from submitted JSON.
- Every read, insert, update, soft-delete and restore query scopes to the authenticated owner ID.
- Passwords are stored only as hashes generated with PHP password_hash() and verified with password_verify(). The API must use PDO prepared statements.
- Invitations are one-time tokens; only the token hash is stored. Public self-registration remains disabled.
- Administrator permissions are checked server-side for invitation management and access-request review.
- Login, invitation and access-request operations require rate limits.

The schema is a data foundation only. Authentication routes, CRUD endpoints, API CORS policy and frontend adapters must pass separate tests before the applications use this database.

## Existing Supabase data and identity compatibility

The existing Supabase project was previously audited using read-only aggregate counts:

- study_records: 10 total, 8 active and 2 soft-deleted.
- kerygma_sermons: 3 total, all active.

No record contents have been imported into this branch, and no export from the hosted project is included in source control.

The new schema uses CHAR(36) UUID identifiers so existing Supabase user_id values can be retained during an approved migration. However, Supabase password hashes are not to be copied into the new authentication service. Existing users will need a controlled invitation/password-reset flow. Before data import, map each existing Supabase user UUID to a verified email address and an account in ibs_users.

A future transfer must be explicitly approved, exported to a private transfer location, checksummed, imported in a transaction and reconciled by record counts plus per-record identities. The 13 source records must be re-counted at migration time because the earlier counts are not a substitute for a current export manifest. Do not automatically upload preview-local drafts.

## Hosting prerequisites to verify before creating the database

1. Confirm the exact active hosting package and remaining disk quota in the hosting client area.
2. Confirm that one database slot is still available.
3. Confirm that PHP 8.3 has PDO and pdo_mysql enabled.
4. Confirm that HTTPS/Let's Encrypt can be issued for the API subdomain.
5. Confirm the API subdomain quota and whether it can be created without affecting the existing study.woordvanlewe.co.za site.
6. Confirm that the hosting account permits PHP API requests from the Render-hosted application origins. No remote MySQL access is required.

Only after these checks should the dedicated database and API subdomain be created. Use a new database user with access only to the dedicated IBS database. Do not reuse a WordPress database user.

## Review and validation

The initial SQL migration is tested against MariaDB 10.11.19 in a disposable CI service. The PHP integration test checks table creation, the four IBS stages, preservation of unknown JSON metadata, JSON validation, pending-request uniqueness and foreign-key enforcement.

This CI test does not connect to the user's hosting account and does not verify the host's PHP extensions, storage, TLS or network configuration.

## Rollout boundary

This branch does not:

- Create a database or user in DirectAdmin.
- Upload PHP files to the hosting account.
- Alter either existing WordPress database.
- Change the Render production environment.
- Change the current Supabase project or its authentication settings.
- Read, export or transfer study/sermon record contents.
- Change or merge main.

The Supabase project remains the current source of truth until an explicitly approved migration and cutover has been completed and validated.
