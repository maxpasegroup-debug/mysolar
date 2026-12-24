# MY SOLAR

MY SOLAR serves the solar directory, customer dashboard and business workspaces. Install dependencies from the repository root with Node.js 22.14 or later.

```sh
npm ci
```

## Local development

For private AI assistance, see [Run and train Ummukulsu](docs/UMMUKULSU_BRAIN.md). The existing API manages one shared Python helper for V-CEO, customer support and automation reviews. The helper needs no separate port or start command.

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

## Email and Google sign-in

All registrations, including Google signup, and password resets use a six-digit code sent through the configured mail worker. For Resend, set `RESEND_API_KEY`, a verified `MAIL_FROM` sender and `DATA_ENCRYPTION_KEY` on the server and worker. Use the full Resend secret beginning with `re_`. The key ID and masked CSV export cannot authenticate. With mail configured, `npm run dev` starts the worker alongside the API. Restart the development server after editing the environment. Resend uses SMTP by default. If your host blocks SMTP, set `RESEND_USE_HTTPS=true` on the service sending mail to use the Resend HTTPS API. An explicit `SMTP_HOST` or `SMTP_PASSWORD` keeps SMTP delivery.

For a single Railway API service, use `npm run start --workspace=@my-solar/server -- --with-mail` as the start command. Check startup logs for `MY SOLAR mail worker started`. For a separate worker service, run `npm run worker:mail` there and omit `--with-mail` on the API. Both services must share the database and encryption settings. A worker event with `SMTP_ACCEPTED` or `RESEND_ACCEPTED` confirms provider acceptance. Check Resend's dashboard for delivery status.

Customers, business users and administrators sign in with email and password or Google. MFA and administrator grants still apply. Email signup collects a company name for new business owners. After verification, new owners continue in the same modal to complete company details, location, listing preferences, products and team planning. Continue and Finish later save a private encrypted draft. Open Company setup from Business Home to resume. Only Submit for review creates the company and requests independent review. If a later request fails, the owner can retry or open the saved company in Company setup. Registration does not activate the company, publish the listing, invite staff or start a subscription. Invited staff and private demo accounts skip company registration.

Apply migration `061_google_identity.sql` through `npm run db:migrate` before enabling Google. Configure a Google OAuth web application with the exact redirect URI `${APP_ORIGIN}/google/callback` and set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and the existing `DATA_ENCRYPTION_KEY` on the API. Leave the Google credentials unset for email-only access. Google sign-in accepts verified Gmail and Google Workspace addresses. First sign-in links an existing verified matching email only after account checks succeed. Google-created users can set a password through email recovery before password-protected account changes.

Before switching an existing deployment, confirm that former PIN users have a verified, reachable recovery email. They can use Forgot password to set a password. Accounts without a verified address need identity verification by support. Keep the existing user records and historical credentials intact. Never infer identity from a contact phone.

## Platform admin setup

Register a Business account with an email you control and complete email verification. Use a separate password for each environment. For an existing account use its current password.

1. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` temporarily in the local ignored `.env` or in the private environment of a one-off server job. Keep both out of client variables and source control.
2. Run `npm run admin:setup` against the intended database. It verifies the current password and checks that the Business account is active, email-verified and outside the private demo. A new grant revokes existing sessions and records an audit event. Repeating setup leaves an existing grant and sessions unchanged.
3. Clear both variables after setup. Sign in through Admin Login with the verified account and complete MFA if enrolled.

Setting variables alone has no effect on login. Setup never creates accounts or changes passwords. The existing operator command `npm run admin:revoke` accepts a JSON object with `email` and `reason` on stdin.

For a forgotten password on a local development database, set `ADMIN_EMAIL` and a new `ADMIN_PASSWORD` temporarily for one invocation of `npm run admin:reset-local`. This command requires an active Business account with an existing platform grant and loopback app and database addresses. It changes that account’s password for both Business and Admin Login, signs out its sessions and invalidates outstanding reset codes. It preserves MFA, email verification and permissions. Remove the temporary variables after use.

## Private sample workspace

Verified Business accounts without a company see twelve interactive sample charts at `/distributor/dashboard?view=business`. Each chart covers 180 days. The customer, quotation, order, purchase, service and supplier bill charts use the same samples as their menus. All 36 operational menu previews include searchable, paginated records and status filters. Owners can edit their own preview records, change statuses, and confirm deletions. The six record-backed charts retain the daily timeline after a deletion. The API creates each account’s snapshots on first use through `/api/auth/business-preview` using the existing `private_demo_sections` table. These samples never create live invoices, company memberships or other operational records.

Deploy the client and API together with migration 062 applied. Each environment prepares its own snapshots for the signed-in account. No password, production seed job or demo email setting is needed.

Verified customer and Business accounts can open the sample workspace at `/account/preview` from Account security. **Return to workspace** opens their regular dashboard. The role previews show fictional records. The owner preview lets verified business owners manage their own records. Customer, staff and platform previews remain read-only. Opening a preview preserves the account’s company memberships and permissions.

On first use of each role preview, the API stores 108 sample records per section for the signed-in user. There are seven customer sections, eight Business owner sections and six platform admin sections. GraphQL and REST reads share authorization and data isolation at `/api/auth/private-demo?view=owner&section=leads`. Both preview APIs accept owner-only PATCH and DELETE requests with a record reference and revision. The snapshots use the existing `062_private_demo.sql` migration.

An existing `PRIVATE_DEMO_EMAIL` setting restricts the matching Business account to samples. Use an empty value for normal account behavior. Clearing an existing value and restarting the API restores that account’s ordinary workspace according to its existing permissions. Development and production keep separate verification and account state.

After building, run the following check with local PostgreSQL, Chromium and a matching ChromeDriver installed. It starts a disposable cluster and uses a test mailbox.

```sh
PRIVATE_DEMO_BROWSER=1 POSTGRES_BIN=/usr/lib/postgresql/18/bin node scripts/verify-postgres.mjs private-demo.integration.test.mjs private-demo.browser.test.mjs
```

## Railway AI build

Use the repository root as the build context. On an automatic deployment from the connected branch, the [Dockerfile](Dockerfile) runs [the shell installer](scripts/railway-brain.sh) on Linux x86-64.

1. Install the Python environment and verify the pinned CPU runtime.
2. Download the 1.83 GB Qwen3-1.7B checkpoint and the [HPLT English to Malayalam model](https://huggingface.co/HPLT/translate-en-ml-v2.0-hplt_opus) and tokenizer (about 310 MB). Verify the pinned SHA-256 digests and convert the translation model to int8 for CPU use. This layer can be reused when application code changes.
3. Train the solar classifier, topic adapter and calculation policy from repository inputs and run their evaluations.

The image must answer a question and translate a numbered reply into Malayalam through the API's Python worker as the unprivileged runtime user. Look for `Ummukulsu build check passed` in the build log. Failed checks stop the build. Model files and the Python environment stay in the image, outside Git. A cold build requires access to GitHub, PyPI and Hugging Face. The API starts without downloading or training weights.

The image defaults to `SIA_PROVIDER=ummukulsu`, `UMMUKULSU_LOCAL_LLM=true`, `UMMUKULSU_PYTHON=/opt/ummukulsu/bin/python` and `SIA_TIMEOUT_MS=25000`. Service variables override these defaults. Keep the existing `DATA_ENCRYPTION_KEY` for saved chats. The global AI switch, setup chat access and automation permissions remain separate. See [Ummukulsu configuration](docs/UMMUKULSU_BRAIN.md).

Optional speech models are built separately. Set `SIA_VOICE_ENABLED=true` at build time to include [read-aloud and pronunciation weights](docs/VOICE_MODELS.md) or `SIA_WHISPER_ENABLED=true` for the CPU transcription worker and Whisper Small. Both can be enabled together. `SIA_VOICE_DOWNLOAD=false` skips the read-aloud download for services with an existing voice volume. Custom model paths must point to populated directories. Rebuild after changing these flags.

Keep database migrations in the existing pre-deploy command. The default container command runs `npm start`. Existing separate service start commands can override it.

## Verification and production runners

```sh
npm test
npm run check
npm run build
npm start
```

`npm run start:client` and `npm run start:server` run the built services separately. In production configure HTTPS `APP_ORIGIN`, a private `SERVER_URL` and the public client port. When the API runs in a separate container, set `API_HOST` to its private listening interface. Use `/readyz` for database readiness. Workers and pre-deployment migrations have their own commands in [package.json](package.json). Run the database integration suite against a disposable local PostgreSQL cluster with `npm run test:localdb` and `POSTGRES_BIN` set to the directory containing its binaries. Operational details are in the [operations runbook](docs/RELEASE_OPERATIONS_RUNBOOK.md).
