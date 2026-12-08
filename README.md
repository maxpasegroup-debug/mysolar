# MY SOLAR

MY SOLAR serves the solar directory, customer dashboard and business workspaces. Install dependencies from the repository root with Node.js 22.14 or later.

```sh
npm ci
```

## Local development

Keep the PostgreSQL credentials, session secret and optional service credentials in the root `.env` (or `server/.env` for a separately launched API). The settings are listed in [.env.example](.env.example). The server validates the configured session secret at startup. The value must be random and at least 64 characters. Configure the public origin and internal API address in `client/.env.local` using [the client environment example](client/.env.example). Next.js reads `SERVER_URL` only in its server runtime.

Run the workspaces in two terminals from the repository root.

```sh
npm run dev:server
npm run dev:client
```

The API uses nodemon and listens on `127.0.0.1:3001`. Next.js uses webpack for development on the shared drive and Turbopack for production builds. Open the Next.js client at <http://localhost:3000>. `npm run dev` starts both processes. A change to the public origin requires the same `APP_ORIGIN` in both environments. A change to `API_PORT` requires the matching `SERVER_URL` in the client environment. A reverse proxy can supply the validated client address when it overwrites forwarding headers. In that configuration enable `TRUST_INGRESS_CLIENT_IP` on the client and set the API's `TRUST_PROXY_HOPS` to match the trusted chain.

```sh
npm run db:migrate
npm run db:seed:catalogue
npm run db:seed:companies
```

The seeds populate a local development database. The company seed can be rerun without duplicating records.

For the business owner demo, sign in as `owner@workspace-demo.example.invalid` and create the draft company `MY SOLAR Demo Workspace` with that business email on a fresh database. Run `npm run db:seed:owner` from the project root, then open the owner dashboard. This adds a local demo plan, team and connected sample records. Rerunning the command preserves changes made in the workspace.

## Code layout

- `client/app` contains the Next.js App Router pages, dynamic marketplace listings and same-origin route handlers.
- `client/components` contains shared layouts and HeroUI v2 components. `client/lib` contains typed marketplace queries, navigation helpers and the server-only API connection.
- `client/public` holds static assets and standalone public helpers. `client/features` groups the existing workspace flows by domain. Next.js compiles the presenters into a lazy-loaded workspace module. The development runner uses Next’s webpack mode for Fast Refresh and rebuilds that module when a feature changes. Production builds use Turbopack.
- `server/routes`, `server/controllers`, `server/models` and the domain modules implement the API. `server/config` and `server/utils` contain configuration and shared validation. PostgreSQL migration files live in `server/db/migrations`.
- `tests` contains the unit and integration suites. `docs` contains operations, deployment and support guides.

GraphQL queries at `POST /api/graphql` read application data. REST commands continue to submit forms and update records. The browser bootstraps with `GET /api/auth/session`, keeps the CSRF value in memory and sends it on subsequent API calls. Its HttpOnly session cookie is verified against the session database for expiration, revocation and account context. Downloads also send the CSRF header. The Razorpay webhook verifies the provider signature on its original request bytes.

## Email verification and PIN sign-in

Email signup and account recovery use a six-digit code sent through the configured mail worker. For Resend, set `RESEND_API_KEY`, a verified `MAIL_FROM` sender and `DATA_ENCRYPTION_KEY` on the server and worker. Start the worker with `npm run worker:mail`. Existing SMTP configuration is also supported.

Customers sign in with their registered mobile number and PIN. Email users sign in with their password. Either sign-in method still requires an authenticator or recovery code when the account has MFA enabled. A forgotten PIN can be recovered through the account’s verified email. Accounts without a verified recovery address can contact support.

## Verification and production runners

```sh
npm test
npm run check
npm run build
npm start
```

`npm run start:client` and `npm run start:server` run the built services separately. In production configure HTTPS `APP_ORIGIN`, a private `SERVER_URL` and the public client port. When the API runs in a separate container, set `API_HOST` to its private listening interface. Use `/readyz` for database readiness. Workers and pre-deployment migrations have their own commands in [package.json](package.json). Run the database integration suite against a disposable local PostgreSQL cluster with `npm run test:localdb` and `POSTGRES_BIN` set to the directory containing its binaries. Operational details are in the [operations runbook](docs/RELEASE_OPERATIONS_RUNBOOK.md).
