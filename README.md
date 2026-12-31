# cookbook (Kuchárska kniha)

cookbook is a self-hosted family cookbook with a Slovak user interface. Some members of the family add recipes, everyone else browses, searches and cooks from them. The application is developed with AI assistance.

## Deployment

### Images

One `Dockerfile`, built on Docker Hardened Images (`dhi.io/node`), has two targets:

- **`runtime`**, the app. It holds only the built server output (`.output`, with the server dependencies Nitro traced, sharp's native files among them) on the minimal Node image: no shell, no npm, no Prisma CLI. It runs as the non-root user `1000`, listens on port `3000` (`PORT`) and stores recipe pictures in `/data/uploads` (`UPLOAD_DIR`).
- **`migrate`**, one-shot. It holds the Prisma CLI and `prisma/migrations`, runs `prisma migrate deploy` and exits. With no new migrations it changes nothing, so it can run on every start.

Pulling `dhi.io` images needs `docker login dhi.io` with a Docker account. `@tfilo/tope-ui` comes from GitHub Packages, so the build also needs a token with `read:packages` (see [Development with Compose](#development-with-compose)). It is passed as a build secret, which is mounted only while npm installs packages and never stored in the image:

```sh
export NODE_AUTH_TOKEN=<your token>
docker build --secret id=NODE_AUTH_TOKEN,env=NODE_AUTH_TOKEN --target runtime -t cookbook .
docker build --secret id=NODE_AUTH_TOKEN,env=NODE_AUTH_TOKEN --target migrate -t cookbook-migrate .
```

The images are built for the platform they are built on; add `--platform linux/arm64` (or `linux/amd64`) to build for another one.

Publishing a GitHub release builds both images and pushes them to one Docker Hub repository, `<DOCKER_USER>/cookbook`: the runtime image tagged with the release's tag and `latest` (for example `1.0.0`), the migration image with the same tags ending in `-migrations` (for example `1.0.0-migrations` and `latest-migrations`) (`.github/workflows/docker.yaml`, `linux/amd64` only). The workflow needs two repository secrets: `DOCKER_USER`, the Docker Hub user, and `DOCKER_PASSWORD`, a Docker Hub [access token](#docker-hub-access-token). The same account also pulls the `dhi.io` base images. Create the `cookbook` repository on Docker Hub first, or let the first push create them, depending on the account's settings.

#### Docker Hub access token

Never use the account's password as `DOCKER_PASSWORD`. Create a token only for this workflow, so that it can be revoked on its own, and give it an expiration date:

- **Personal account:** a personal access token with the **Repo Read & Write** permission. The workflow never deletes anything, so do not choose **Repo Read, Write, Delete**. Such a token can push to every repository of the account; it cannot be limited to `cookbook`.
- **Organization:** an organization access token with **Read public repositories** and, on the `cookbook` repository only, **Image Push**. Set `DOCKER_USER` to the organization's name, and create the `cookbook` repository first, because this token cannot create it.

#### Deploying by digest

Anyone who holds the Docker Hub token can overwrite a tag, `1.0.0` as well as `latest`. A digest names the exact content of an image, so with one the server never runs anything else. In production, set both images by digest in the `.env` beside `compose.production.yaml`:

```sh
COOKBOOK_IMAGE=<user>/cookbook:1.0.0@sha256:<digest of the runtime image>
COOKBOOK_MIGRATE_IMAGE=<user>/cookbook:1.0.0-migrations@sha256:<digest of the migration image>
```

Docker then pulls by the digest alone; the tag only tells people which release it is. The two images have different digests, and both must come from the same release.

Take the digests from the release's own run of the Docker workflow (the repository's Actions tab): the "Build and push" step of each of its two jobs, `runtime` and `migrate`, prints the digest it pushed under "Digest". You can also ask Docker Hub, but that shows what the tag points at now, so compare it with the run:

```sh
docker buildx imagetools inspect <user>/cookbook:1.0.0 --format '{{.Manifest.Digest}}'
docker buildx imagetools inspect <user>/cookbook:1.0.0-migrations --format '{{.Manifest.Digest}}'
```

Do not use `latest` in production: it changes with every release, so you cannot tell which version runs, and the app and its migrations may come from different releases.

### Health check

The runtime image has a built-in `HEALTHCHECK`: every 30 seconds `docker/app/healthcheck.js` calls the app's `GET /health`, which answers `200 ok` only when the app is up **and** its database answers, and `503 unavailable` otherwise. `docker ps` then shows the container as `healthy` or `unhealthy`, and `docker compose up --wait` waits until it is healthy. `/health` needs no login and tells nothing beyond whether the app is ready; a reverse proxy or monitoring can use it too.

### Compose

`compose.production.yaml` is an example production stack. Copy it to the server and put a `.env` beside it with the variables below; Compose reads that file to fill in the stack's `${...}` values.

- `migrate` runs first on every `docker compose -f compose.production.yaml up -d`, and `app` starts only after it exited successfully (`service_completed_successfully`). A failed migration leaves the app stopped, with the reason in `docker compose -f compose.production.yaml logs migrate`. When Docker itself restarts the app (after a reboot, thanks to `restart: unless-stopped`), `migrate` does not run; that is safe, because only a new image brings new migrations, and a new image is started with `up -d`.
- The PostgreSQL database is external: `DATABASE_URL` points at it. The stack runs no database of its own.
- `UPLOAD_DIR` is `/data/uploads` on the `uploads` volume, so pictures survive a new image. Back that volume up together with the database.
- The app's port is published on `127.0.0.1:3000` only, for the reverse proxy on the same host.
- Both services run with only the access they need: a read-only root filesystem (`read_only`), no Linux capabilities (`cap_drop: [ALL]`) and no way to gain new privileges (`no-new-privileges`). The app writes only to the `uploads` volume and `migrate` only to the database, so neither has a writable `/tmp`. If you change an image so that it needs scratch space, add `tmpfs: [/tmp]` to that service.
- Both services have a memory, CPU and process limit, so neither can take down the rest of the host. See [Resource limits](#resource-limits).
- `COOKBOOK_IMAGE` and `COOKBOOK_MIGRATE_IMAGE` choose the images (default `cookbook` and `cookbook-migrate`), for example `<user>/cookbook:1.0.0@sha256:…` and `<user>/cookbook:1.0.0-migrations@sha256:…` from Docker Hub (see [Deploying by digest](#deploying-by-digest)). Build or pull both from the same commit or release, so the migrations match the app.

#### Resource limits

| Service   | Memory                                     | CPUs                               | Processes and threads |
| --------- | ------------------------------------------ | ---------------------------------- | --------------------- |
| `app`     | `COOKBOOK_MEMORY_LIMIT`, 2560 MB (`2560m`) | `COOKBOOK_CPU_LIMIT`, 1 by default | 256                   |
| `migrate` | 256 MB                                     | 1                                  | 256                   |

The memory limit includes swap. When the app needs more, only its container is stopped, and `restart: unless-stopped` starts it again. An Import or an upload running at that moment is lost and has to be repeated.

The app's default leaves room for an Import of a 500 MB Backup while Users log in and upload several of the largest HEIC photos: together they needed up to about 1.9 GB. One HEIC photo of 64 megapixels alone takes the app to about 1 GB, and four at once to about 1.4 GB although they are processed one at a time, so do not set the limit lower unless nobody uploads such photos. Set the limits in `.env`, for example `COOKBOOK_MEMORY_LIMIT=4g` and `COOKBOOK_CPU_LIMIT=2`, and run `up -d` again:

- **Raise the memory limit when you raise `ARGON2_MEMORY`.** Up to 4 passwords are hashed at once, each with that much memory, so add 4 times the increase: for `ARGON2_MEMORY=262144` (256 MiB instead of 64), 768 MB.
- **Raising `BACKUP_MAX_MB` may need more memory too**, because a larger Backup usually holds more Recipes, and the Import keeps all of them in memory. Pictures matter less: the ZIP stays on disk, and they are processed one at a time. The default was enough for 8,000 Recipes of about 4 KB each; 13,000, close to the 50 MB that `cookbook.json` may have, needed about 3 GB, so set `4g` for a Backup that large.
- **Raise the memory limit when the app is stopped for lack of memory:** `docker inspect` then shows a growing `RestartCount`, and the host's kernel log an `oom-kill`.
- **Raise the CPU limit** for faster picture processing and logins when many Users are active. Docker refuses to start the app with more CPUs than the host has.

### Environment variables in production

The app reads the variables described in [Environment variables](#environment-variables), from the container's environment (there is no `.env` inside the image). In `compose.production.yaml`, `DATABASE_URL`, `REGISTRATION_ENABLED`, `APP_URL`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` and `PASSWORD_PEPPER` must be set, or the stack refuses to start; `UPLOAD_DIR` is fixed to the volume. The stack also reads:

| Variable                 | Description                                      | Default             |
| ------------------------ | ------------------------------------------------ | ------------------- |
| `TZ`                     | Time zone the server takes "now" from (ADR-0001) | `Europe/Bratislava` |
| `COOKBOOK_IMAGE`         | Runtime image the stack runs                     | `cookbook`          |
| `COOKBOOK_MIGRATE_IMAGE` | Migration image the stack runs                   | `cookbook-migrate`  |
| `COOKBOOK_MEMORY_LIMIT`  | Most memory the app may use, such as `4g`        | `2560m`             |
| `COOKBOOK_CPU_LIMIT`     | Most CPUs the app may use, such as `2` or `1.5`  | `1`                 |

> **Keep `REGISTRATION_ENABLED=true` for the first run, and keep everyone else out until you have registered.** The first User ever registered becomes the Admin, whoever that is. Follow the steps in [First run](#first-run).

> **Email needs an encrypted connection to the mail server.** Port 465 uses TLS from the start; any other port must offer STARTTLS, and the certificate must be valid for `SMTP_HOST`. After upgrading from a version without `SMTP_REQUIRE_TLS`, a mail server without TLS stops receiving email until you set `SMTP_REQUIRE_TLS=false`. Do that only on a trusted local network.

### Reverse proxy and login rate limiting

Put the app behind a reverse proxy that terminates HTTPS: the session cookie is `Secure`, so without HTTPS nobody can stay logged in. Set `APP_URL` to the public `https://` address. Limit the size of request bodies in the proxy to 11 MB (nginx `client_max_body_size 11m`), except for the [Import](#import): a recipe picture may be up to 10 MB, and the app itself refuses an upload above that, with a little room for the form around it, before reading it. Forms need far less: the app reads at most 2 MB of any other request and answers a larger one with `413`, so give `/_serverFn/` a limit of 2 MB in the proxy too. The proxy's limits stop a larger body even before it reaches the app.

The app itself slows down repeated failed logins to one User, whatever addresses they come from; see [Failed logins](#failed-logins). It has no limit per address. That is the proxy's job: it limits how often one address may send forms (login, Registration, "Zabudnuté heslo"), and fail2ban bans addresses that keep hitting that limit. Every form is a `POST` to `/_serverFn/…` (the function ids change with every build), so the limit applies to `POST` requests under that path. An nginx example:

```nginx
# In the http block: one bucket per client address, for POST requests only.
map $request_method $form_limit_key {
    POST    $binary_remote_addr;
    default '';
}
limit_req_zone $form_limit_key zone=forms:10m rate=30r/m;

server {
    listen 443 ssl;
    server_name cookbook.example.com;
    # ssl_certificate and ssl_certificate_key here
    client_max_body_size 11m;
    # For a year, browsers open the site only over HTTPS.
    add_header Strict-Transport-Security "max-age=31536000" always;

    location /_serverFn/ {
        # As the app's own limit.
        client_max_body_size 2m;
        limit_req zone=forms burst=20 nodelay;
        limit_req_status 429;
        proxy_pass http://127.0.0.1:3000;
        include proxy_params;
    }

    location = /backup-import {
        # As BACKUP_MAX_MB.
        client_max_body_size 500m;
        # Pictures are processed before the app answers.
        proxy_read_timeout 10m;
        proxy_pass http://127.0.0.1:3000;
        include proxy_params;
    }

    location / {
        proxy_pass http://127.0.0.1:3000;
        include proxy_params;
    }
}
```

The Import has a location of its own, because a Backup is far larger than a picture. Keep nginx's request buffering on (its default) there: Node gives a request 5 minutes to arrive in full, which a large file on a slow connection can exceed. With buffering, nginx takes the time and the app gets the file from it quickly.

nginx logs every refused request to its error log (`limiting requests, excess: … by zone "forms", client: <address>`), and fail2ban's stock `nginx-limit-req` filter reads exactly that. Enable it in `/etc/fail2ban/jail.local`:

```ini
[nginx-limit-req]
enabled  = true
port     = http,https
logpath  = /var/log/nginx/error.log
findtime = 10m
maxretry = 10
bantime  = 1h
```

Tune `rate`, `burst` and `maxretry` to your Users: a person filling in forms stays far below 30 a minute, while a password-guessing script runs into the limit at once and is banned soon after.

#### Failed logins

The proxy's limit does not stop someone who guesses one User's password from many addresses, so the app counts failed logins itself, in the database:

- After 10 failed logins within 15 minutes, it refuses every login for 1 minute, even one with the right password. The first failure after a wait starts one twice as long, up to 15 minutes. Attempts during a wait do not make it longer. Times are local wall-clock times (ADR-0001), so in a time zone with daylight saving a wait that is running when the clocks go back in autumn ends early instead of lasting an hour longer. A wait from the hour that repeats can apply once more when the clock reaches its time again, for at most a minute longer than the first time.
- A successful login or a new password, whether from a password reset or changed in the Profile, clears the count. "Zabudnuté heslo" works during a wait, so a User who is being attacked can always get in that way. Otherwise the count ends 15 minutes after the last failure, or 15 minutes after the last wait.
- A User's username and email share one count, in any letter case. A username or email that no User has is counted and refused the same way, so a refusal does not tell whether a User exists.
- The login page says "try again later" only to someone who used up the attempts of the very username or email they typed. When the wait was caused through the User's other one, or partly through each, even the right password is refused as a wrong one. Anything else would tell an attacker which email belongs to which username. So the message about a wrong password always adds that the right one may be refused for a while too, and to try again in 15 minutes or use "Zabudnuté heslo".
- What cannot be hidden is that a count starts again early: whoever is guessing at that moment can tell that the User exists and has just logged in or set a new password. Whoever watches the counts of a username and an email start again together can also tell that they belong to one User.
- Anyone who knows a username or an email can cause these waits for its User. That is the price of the limit, and why the waits are short.

These counts do not hold what was typed, only a number made from it with `PASSWORD_PEPPER`. The counts of made-up ones take at most about 130 MB of the database, and a few times that during a flood of failed logins, until PostgreSQL's vacuum removes the dead rows. The hourly [cleanup](#cleanup-of-unusable-data) deletes those that ended.

Each failed login that starts a wait logs `Too many failed logins: refusing more of the same for <n> min`. The line names nobody and does not say whether a User exists. It does not repeat what was typed either, because people sometimes type a password there.

### First run

**Whoever registers first becomes the Admin**, without anyone's Approval. If the app is already reachable from the internet, that can be a stranger. So let only yourself in until you have registered:

1. Set up the [reverse proxy](#reverse-proxy-and-login-rate-limiting), but let it accept only your own address. In nginx, add two lines to the `server` block and reload nginx:

    ```nginx
    server {
        # The rest as in the example above.
        allow 203.0.113.7; # your own address, as nginx sees it
        deny all;
    }
    ```

    Everyone else now gets `403`. If you get it too, nginx's access log shows the address to allow (it may be an IPv6 one). Register through the proxy, at `APP_URL`, not at `127.0.0.1:3000`: the verification link in the email leads to `APP_URL`.

2. Set `REGISTRATION_ENABLED=true` in `.env` and start the stack with `docker compose -f compose.production.yaml up -d`. Open `APP_URL`, register, follow the link in the email and log in. Check on the Používatelia page that you are the Admin (Správca) and the only User.
3. Set `REGISTRATION_ENABLED=false`, unless visitors should keep registering on their own, and run `docker compose -f compose.production.yaml up -d` again. You can add other Users from the Používatelia page either way.
4. Only then open the proxy to everyone: remove the `allow` and `deny` lines and reload nginx.

**If someone else registered first**, do not keep that database: they are its Admin. Restrict the proxy as in step 1, stop the app and delete its pictures with `docker compose -f compose.production.yaml down -v`, replace the database with an empty one (drop it and create it again), and continue with step 2. `migrate` creates the tables again.

### Export

An Admin downloads the whole cookbook from the "Export" section of the Profile page as a **Backup**: one ZIP with every Recipe of every User and its pictures, and all Categories, Tags, Unit groups and Units. Its format is described in [docs/backup-format.md](docs/backup-format.md). It contains the email addresses of the Recipes' Authors and Editors, so keep it safe.

A Backup does not replace backing up the database and the `uploads` volume, because it holds no Users.

A picture whose file is missing on the server is left out of the Backup, and the app's log names it and its Recipe. If the Export fails halfway, the download breaks off and the log says why.

### Import

An Admin adds everything in a Backup to the cookbook in the "Import" section of the Profile page. Every Recipe in it becomes a new one, and existing ones never change, so importing the same file twice adds its Recipes twice. A Recipe whose Author is not a User here goes to that Admin. When anything in the file is wrong, nothing is imported and the page lists every problem. [docs/backup-format.md](docs/backup-format.md) describes the file and [what the Import does](docs/backup-format.md#what-the-import-does).

- The Import reads a Backup of at most `BACKUP_MAX_MB` (500 MB by default). For a larger one, raise both that variable and the proxy's `client_max_body_size` for `/backup-import`.
- While it runs, it needs free space on the `uploads` volume for the ZIP as well as for the new pictures. It keeps its temporary files in `imports` in `UPLOAD_DIR`; leftovers of a crash are deleted when the server starts.
- One Import runs at a time, and it goes on even when the browser or the proxy stops waiting. After a lost connection, check Recepty before trying again.

### Security headers

The app sends these headers itself, so do not repeat them in the proxy: a second `Content-Security-Policy` applies on top of the app's, and can block its scripts.

| Header                    | Value                                                                                                                                             | Sent with                                  |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `Content-Security-Policy` | Scripts only from the app, with a new nonce for each page; styles from the app and inline; images from the app and `data:`; no showing in a frame | HTML pages                                 |
| `X-Content-Type-Options`  | `nosniff`                                                                                                                                         | every response                             |
| `Referrer-Policy`         | `same-origin`                                                                                                                                     | every response                             |
| `Permissions-Policy`      | `geolocation=(), camera=(), microphone=()`                                                                                                        | every response                             |
| `Cache-Control`           | `private, no-store`                                                                                                                               | HTML pages and answers of server functions |

The app does not send `Strict-Transport-Security`: it belongs to the proxy, which terminates HTTPS, as in the example above.

## For developers

Development and CI run on Linux and macOS only. Windows is not supported.

### npm scripts

Run scripts with `npm run <script>` from the repository root.

| Script          | Description                                                                          |
| --------------- | ------------------------------------------------------------------------------------ |
| `dev`           | Generate the Prisma client and start the development server                          |
| `build`         | Generate the Prisma client and build the application                                 |
| `start`         | Start the production build (reads `.env` if present)                                 |
| `typecheck`     | Generate the Prisma client and run the TypeScript compiler                           |
| `lint`          | Check ESLint rules across the repository                                             |
| `lint:fix`      | Fix ESLint issues across the repository                                              |
| `prettier`      | Check formatting across the repository                                               |
| `prettier:fix`  | Format every file in the repository                                                  |
| `test`          | Run the Vitest unit and integration tests once                                       |
| `test:watch`    | Run the Vitest tests in watch mode                                                   |
| `test:e2e`      | Build the app (unless `CI` is set) and run the Playwright tests                      |
| `services:up`   | Start PostgreSQL and MailDev with Docker Compose                                     |
| `services:down` | Stop the Compose services (data is kept)                                             |
| `db:generate`   | Generate the Prisma client into `src/generated/prisma`                               |
| `db:migrate`    | Create and apply a migration with `prisma migrate dev` (interactive terminal only)   |
| `db:migration`  | Create a migration from schema changes without prompts, then apply it in development |
| `db:check`      | Fail, printing the missing SQL, when the migrations do not match the schema          |
| `db:deploy`     | Apply pending migrations (no new migrations are created)                             |
| `prepare`       | Configure Husky hooks                                                                |

### Main technologies

- **Application:** TypeScript, React, TanStack Start/Router, Vite, and Nitro.
- **Data and forms:** TanStack Query, TanStack Form, and Zod.
- **Database:** PostgreSQL 19 and Prisma with the PostgreSQL adapter.
- **Interface:** `@tfilo/tope-ui`, Tailwind CSS, and i18next; Slovak translations, English source and documentation.
- **Server utilities:** Node.js native Argon2id, Sharp images, yazl and yauzl ZIP files, and Nodemailer/Handlebars email.
- **Tooling:** Vitest, Playwright, ESLint, Prettier, Docker Compose, and GitHub Actions.

### Environment variables

All configuration is read and validated in one place, `src/config/env.server.ts`. If a variable is missing or invalid, the server refuses to start and lists every problem. The check that `SMTP_USER` and `SMTP_PASSWORD` are set together runs only once every other variable is valid, so it can show up on a later start. For development, copy `.env.example` to `.env`; the dev server and `npm start` read it. In containers, set the variables in the environment.

| Variable                        | Required | Description                                                                                                                                                                                                                                                                                                                       | Example                                                                   |
| ------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `DATABASE_URL`                  | yes      | PostgreSQL connection URL                                                                                                                                                                                                                                                                                                         | `postgresql://cookbook:cookbook@localhost:5432/cookbook`                  |
| `REGISTRATION_ENABLED`          | yes      | `true` or `false`. Whether visitors can register on their own                                                                                                                                                                                                                                                                     | `true`                                                                    |
| `APP_URL`                       | yes      | Public base URL of the app, used to build links in emails                                                                                                                                                                                                                                                                         | `https://cookbook.example.com`                                            |
| `SMTP_HOST`                     | yes      | SMTP server host                                                                                                                                                                                                                                                                                                                  | `smtp.example.com`                                                        |
| `SMTP_PORT`                     | yes      | SMTP server port: a whole number from 1 to 65535                                                                                                                                                                                                                                                                                  | `587`                                                                     |
| `SMTP_USER`                     | no       | SMTP user name. Leave empty, together with `SMTP_PASSWORD`, for a server without authentication                                                                                                                                                                                                                                   | `mailer`                                                                  |
| `SMTP_PASSWORD`                 | no       | SMTP password. Required when `SMTP_USER` is set                                                                                                                                                                                                                                                                                   | `secret`                                                                  |
| `SMTP_FROM`                     | yes      | Sender of all emails. Quote it in `.env` when it contains spaces or `<>`                                                                                                                                                                                                                                                          | `"Kuchárska kniha <noreply@example.com>"`                                 |
| `SMTP_REQUIRE_TLS`              | no       | `true` or `false`. With `true`, the default when empty, email is sent only over an encrypted connection with a valid certificate. `false` allows an unencrypted one, for MailDev or a mail server on a trusted local network                                                                                                      | `true`                                                                    |
| `UPLOAD_DIR`                    | yes      | Directory for uploaded recipe pictures, outside the public folder                                                                                                                                                                                                                                                                 | `/data/uploads`                                                           |
| `BACKUP_MAX_MB`                 | no       | Largest Backup the Import reads, in MB (1 MB = 1024 × 1024 bytes), as a ZIP and unpacked: a whole number from 1 to 10000. Defaults to `500`. Raise the proxy's limit for `/backup-import` with it                                                                                                                                 | `500`                                                                     |
| `NEW_RECIPES_NOTIFICATION_TIME` | no       | Local time `HH:mm` (in `TZ`) when the daily New recipes notification emails each User the Recipes others added in the past 24 hours. Defaults to `18:00`                                                                                                                                                                          | `18:00`                                                                   |
| `PASSWORD_PEPPER`               | yes      | Secret, at least 32 characters, mixed into every password hash, and into how [failed logins](#failed-logins) are counted, and never stored in the database. Generate it with `openssl rand -base64 32`. Changing or losing it makes every stored password stop matching, so keep it, and back it up, for the life of the database | `dGhpcyBpcyBub3QgYSByZWFsIHBlcHBlciwgbWFrZSBvbmU=`                        |
| `ARGON2_MEMORY`                 | no       | Argon2id memory cost of new password hashes, in KiB. Defaults to `65536` (64 MiB). At least 8 for each lane of `ARGON2_PARALLELISM`                                                                                                                                                                                               | `65536`                                                                   |
| `ARGON2_PASSES`                 | no       | Argon2id passes of new password hashes. Defaults to `3`                                                                                                                                                                                                                                                                           | `3`                                                                       |
| `ARGON2_PARALLELISM`            | no       | Argon2id lanes of new password hashes. Defaults to `1`                                                                                                                                                                                                                                                                            | `1`                                                                       |
| `SHADOW_DATABASE_URL`           | no       | Empty database that `db:migration` and `db:check` replay migrations into. Not read by the app. Prisma empties it on every run, so never point it at real data                                                                                                                                                                     | `postgresql://cookbook:cookbook@localhost:5432/cookbook_shadow` (default) |

> **Keep `REGISTRATION_ENABLED=true` for the first run.** The first User ever registered becomes the Admin, whoever that is, so on a server follow the steps in [First run](#first-run). Once that Admin exists, you can turn Registration off and add other Users from the Používatelia page.

> **Changing the Argon2 parameters reaches an existing password at its User's next login.** Every stored hash keeps the parameters it was made with, so existing passwords keep working. A successful login then hashes the same password again with the current parameters, which nobody notices: sessions, password links and a pending email change stay. A password set or changed after the change gets them at once.
>
> **Until a User has logged in again, the time of a refused login can reveal that they exist:** their old hash is checked with the old parameters, but an unknown username or email costs as much as the current ones. A User who does not log in, for example one whose session is still valid, keeps the old hash. To close the gap for an Active User, have them log out and log in again, or set a new password; one an Admin created who has no password of their own yet can only set one. For a Pending or Disabled User it stays open until they are approved or enabled and then do the same.

> **Serve the app over HTTPS.** The session cookie is `Secure`, so browsers send it only over HTTPS (and to `http://localhost` during development). Without HTTPS nobody can stay logged in.

> **Set `TZ` to your time zone**, for example `TZ=Europe/Bratislava`. Dates and times are stored as local wall-clock time (ADR-0001), and the server takes "now" from its own time zone, which is UTC in most containers.

### Cleanup of unusable data

The app's server deletes data that can no longer be used: expired sessions, and email verification links (for Registration and email changes) and password links (for "Zabudnuté heslo" and created Users) 7 days after they expire, used or not. Until then, opening such a link still says it was used or has expired; to keep links longer or shorter, change `EXPIRED_LINK_KEPT_DAYS` in `src/auth/link-token.server.ts`. It also deletes the counts of [failed logins](#failed-logins) that ended.

It also deletes, with their files, the recipe pictures uploaded or rotated in the Recipe form but never saved with a Recipe, 24 hours after they were uploaded (`PENDING_UPLOAD_HOURS` in `src/recipes/pictures.server.ts`). A Recipe form left open longer cannot save the pictures it uploaded or rotated before; the form then asks for them to be added again.

The cleanup runs once when the server starts and then every hour, from the Nitro plugin `src/nitro/cleanup.server.ts`, so production needs no separate job or manual step. To change how often it runs, change `CLEANUP_INTERVAL_MS` there. Each run deletes only rows that can no longer be used, so runs from several app instances at the same time are safe.

### Development with Compose

`compose.yaml` runs the services the app needs for development and testing:

- **PostgreSQL 19** on `localhost:5432` (user and password `cookbook`). On first start it creates four databases: `cookbook` for development, `cookbook_test` for Vitest, `cookbook_e2e` for Playwright and `cookbook_shadow`, the empty shadow database Prisma needs to compare the migrations with the schema.
- **MailDev 2.2.1**: SMTP on `localhost:1025`, web UI and REST API on <http://localhost:1080>. Every email the app sends lands here.

First run:

`@tfilo/tope-ui` is installed from GitHub Packages, which needs a token even for public packages. Create a [personal access token (classic)](https://github.com/settings/tokens) with the `read:packages` scope and export it as `NODE_AUTH_TOKEN` before installing; `.npmrc` reads it from the environment. Keep the token out of the repository, for example in your shell profile.

```sh
export NODE_AUTH_TOKEN=<your token>   # needed by npm ci and npm install
npm ci
cp .env.example .env
npm run services:up        # docker compose up -d --wait
npm run db:deploy          # apply migrations to the development database
npm run dev                # http://localhost:3000
```

Tests need the Compose services running:

```sh
npm test                   # Vitest against cookbook_test; migrates it first and empties every table before each test
npx playwright install chromium   # once
npm run test:e2e           # builds the app, starts it on port 3100 against cookbook_e2e and MailDev, runs Playwright
```

`npm run test:e2e` builds into `.output`, the same folder `npm start` serves, so it replaces any build you made before. Run `npm run build` again before `npm start` if you need your own build. With `CI` set, it skips the build and tests the existing `.output`, so a pipeline runs `npm run build` once, then tests and ships that same build.

Override the test databases with `TEST_DATABASE_URL` and `E2E_DATABASE_URL`, and MailDev with `MAILDEV_URL`. In Playwright tests, read emails with the helpers in `e2e/maildev.ts`.

The databases are created only when the `postgres-data` volume is new. To start from scratch, run `docker compose down -v`. You don't need to for `cookbook_shadow`: on an older volume, `db:migration`, `db:check` and `db:migrate` create it the first time they run.

After changing `prisma/schema.prisma`, run `npm run db:migration -- <change>` to create a migration, where `<change>` is snake_case (for example `recipe_picture`). It asks nothing, so agents can run it too. It writes Prisma's SQL to `prisma/migrations/<timestamp>_<change>/migration.sql`, refuses when the schema has nothing to migrate, and then applies the migration to the development database with `prisma migrate deploy` (with no `DATABASE_URL` it prints `npm run db:deploy` as the next step instead). Edit the SQL before committing when the change needs data moved, then check with `npm run db:check` that the migrations still build the schema. `npm run db:migrate -- --name <change>` (`prisma migrate dev`) still works, but only in an interactive terminal. Every primary key uses `@default(dbgenerated("uuidv7()")) @db.Uuid`. Every date and time, system timestamps included, is `DateTime @db.Timestamp(0)` with no default, holding wall-clock time (ADR-0001); convert values with `toDbDateTime`/`fromDbDateTime` from `src/date-time.server.ts`.

### CI/CD Pipeline

GitHub Actions runs `.github/workflows/ci.yml` on every pull request and on every push to `main`. A newer push to the same branch or pull request cancels the run it replaces. The workflow needs no repository secrets.

One job on Ubuntu with Node.js 26 runs these steps in order. Each check is its own step, so a red run names the check that failed:

1. **Install:** `npm ci` from the lockfile, with the npm cache restored. The workflow's `GITHUB_TOKEN` (with `packages: read`) authenticates to GitHub Packages; the package grants this repository read access.
2. **Lint:** `npm run lint` over the whole repository; any error or warning fails.
3. **Format check:** `npm run prettier` over the whole repository.
4. **Typecheck:** `npm run typecheck`.
5. **Start services:** `npm run services:up` starts PostgreSQL and MailDev from `compose.yaml`, the same services used locally.
6. **Migrations check:** `npm run db:check` replays `prisma/migrations` into `cookbook_shadow` and fails when the result differs from `prisma/schema.prisma`, printing the SQL that is missing. It compares structure only, not data migrations.
7. **Unit tests:** `npm test` (Vitest against `cookbook_test`).
8. **Build:** `npm run build` with no `DATABASE_URL` and no `.env`, so a build that needs a database fails.
9. **E2E:** `npm run test:e2e` (Playwright against `cookbook_e2e` and MailDev). With `CI` set it serves the `.output` from the build step, so the tested build is the shipped build.

When the e2e step fails, the Playwright report and test results (traces included) are uploaded as the `playwright-report` artifact.

The pre-commit hook runs ESLint and Prettier on staged files only. The typecheck, the tests and the build run in CI. Images are published by a separate workflow when a release is published; see [Images](#images).

Both workflows pin every action to a full commit SHA, with its version in a comment, because a tag can be moved to other code. Take the SHA of a new action from the action's own repository. Dependabot (`.github/dependabot.yml`) checks weekly for new versions and opens pull requests that update the SHA and the comment, once a version is 7 days old.

### Naming conventions

| Item                      | Convention                           | Short example                   |
| ------------------------- | ------------------------------------ | ------------------------------- |
| Files                     | Lowercase kebab-case                 | `recipe-form.tsx`               |
| Server-only modules       | `.server.ts` suffix                  | `recipe.server.ts`              |
| Type-only modules         | `.types.ts` suffix                   | `recipe.types.ts`               |
| Validation schemas        | `*.schema.ts`                        | `recipe.schema.ts`              |
| Query options             | `*.queries.ts`                       | `recipe.queries.ts`             |
| Error codes/helpers       | `*.errors.ts`                        | `recipe.errors.ts`              |
| Unit/integration tests    | `*.test.ts`                          | `recipes.test.ts`               |
| Browser tests             | `*.spec.ts`                          | `recipes.spec.ts`               |
| React components/types    | PascalCase                           | `RecipeForm`, `SessionUser`     |
| Functions/variables       | camelCase                            | `createRecipe`, `recipeId`      |
| Finite application values | PascalCase object; uppercase members | `ResultKind.CREATED`            |
| Database models           | Singular PascalCase                  | `Recipe`, `UnitGroup`           |
| Environment variables     | UPPER_SNAKE_CASE                     | `APP_URL`                       |
| Migrations                | Timestamp plus snake_case            | `20261114210000_recipe_picture` |

Route files follow TanStack Router conventions, for example `_authenticated` for a layout and `$recipeId` for a parameter. Source identifiers and documentation are English; Slovak user-facing text belongs in `src/i18n/locales/sk/`. Use the generated Prisma enums for roles and statuses.
