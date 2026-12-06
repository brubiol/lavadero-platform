# Production deploy — AWS EC2

Everything runs on one AWS EC2 ARM server: a shared Caddy (HTTPS) plus one
self-contained copy of the app (postgres + api + web) per business. There is no
managed database or load balancer; the only costs are the instance, the domain and
optional OpenAI usage.

```
                          ┌──────── EC2 t4g.medium (Ubuntu 24.04 ARM, us-east-2) ────────┐
 pilot.turbolavado.org ──►│  lavadero-caddy ──► lavadero-web ─► lavadero-api ─► lavadero-postgres
 otro.example ───────────►│        :443     └─► otro-web     ─► otro-api     ─► otro-postgres
                          └──────────────────────────────────────────────────────────────┘
```

Each business has its own database, so data is fully isolated without any
multi-tenant code. Host layout:

```
/opt/lavadero/edge/                 docker-compose.edge.yml, Caddyfile, sites/<instance>.caddy
/opt/lavadero/instances/<instance>/ docker-compose.prod.yml, .env (mode 600)
/opt/lavadero/release/              files CI copies on every deploy
/opt/lavadero/backups/<instance>/   local nightly dumps (7 days)
```

## 1. EC2 instance (one time, AWS console)

1. Region **US East (Ohio) `us-east-2`**. EC2 → Launch instance:
   - Image: Ubuntu Server 24.04 LTS, **64-bit (Arm)**
   - Type: `t4g.medium` (2 vCPU / 4 GB). Each app copy uses about 1 GB.
   - Key pair: create one and download the `.pem`.
   - Storage: 20 GB gp3 or more.
2. Security group, inbound rules:
   - TCP `80` and `443` from `0.0.0.0/0` (Caddy, HTTPS certificates).
   - TCP `22` from `0.0.0.0/0`. GitHub Actions deploys over SSH from changing
     addresses, so SSH cannot be limited to one IP. Password login is off on
     Ubuntu EC2 images; only the key works.
3. Elastic IPs → **Allocate** → **Associate** with the instance. Without one the
   public IP changes whenever the instance is stopped or resized.

## 2. DNS

At the registrar (Namecheap → Advanced DNS), add an **A record** for each domain
pointing at the Elastic IP, e.g. host `pilot` → `<ELASTIC_IP>`.
Check with `dig +short pilot.turbolavado.org`.

## 3. Prepare the server (one time)

```bash
ssh -i ~/path/to/key.pem ubuntu@<ELASTIC_IP>
curl -fsSLO https://raw.githubusercontent.com/brubiol/lavadero-platform/main/scripts/setup-host.sh
curl -fsSLO https://raw.githubusercontent.com/brubiol/lavadero-platform/main/scripts/setup-secrets.sh
sudo bash setup-host.sh
exit                                   # log back in so docker works without sudo
ssh -i ~/path/to/key.pem ubuntu@<ELASTIC_IP>
bash setup-secrets.sh lavadero pilot.turbolavado.org
```

## 4. GitHub secrets (one time)

Repo → Settings → Environments → `production`:

| Secret | Value |
|---|---|
| `DEPLOY_HOST` | Elastic IP |
| `DEPLOY_USER` | `ubuntu` |
| `DEPLOY_SSH_KEY` | full contents of the `.pem` file |

The old `EC2_HOST` / `EC2_SSH_KEY` secrets can be deleted.

## 5. Deploy

Push to `main` (or re-run the workflow). CI tests, builds arm64 + amd64 images,
copies release files to the server, and runs `scripts/deploy-host.sh`, which starts
Caddy and every instance and fails the job if any API is unhealthy. On first start
Flyway creates the schema and seed data; Caddy issues the HTTPS certificate.

Verify: `curl https://pilot.turbolavado.org/actuator/health` → `{"status":"UP"}`.

Manual redeploy on the server: `bash /opt/lavadero/release/scripts/deploy-host.sh`.

Resizing the instance (EC2 → Stop → Actions → Instance settings → Change instance
type → Start) keeps the Elastic IP and the Docker volumes; containers restart on boot.

## 6. Backups

Create an S3 bucket `lavadero-backups` in `us-east-2` and an IAM user with access
to only that bucket (`s3:PutObject`, `s3:GetObject`, `s3:ListBucket`,
`s3:DeleteObject`). Create an access key for it and put these in each instance's
`.env`:

```
BACKUP_S3_ENDPOINT=https://s3.us-east-2.amazonaws.com
BACKUP_S3_BUCKET=lavadero-backups
BACKUP_S3_ACCESS_KEY=<access key id>
BACKUP_S3_SECRET_KEY=<secret access key>
```

Then on the server:

```bash
crontab -e
# add:
CRON_TZ=America/Monterrey
0 3 * * * /opt/lavadero/release/scripts/backup-offsite.sh >> /opt/lavadero/backups/backup.log 2>&1
```

Restore drill (do this once after setup):

```bash
cd /opt/lavadero/release
bash scripts/backup-offsite.sh
bash scripts/restore-db.sh /opt/lavadero/backups/lavadero/<file>.dump   # instance "lavadero" only
```

## Adding another business (no code changes)

```bash
ssh -i ~/path/to/key.pem ubuntu@<ELASTIC_IP>
bash /opt/lavadero/release/scripts/setup-secrets.sh otro otro.example.com
bash /opt/lavadero/release/scripts/deploy-host.sh
```

Point `otro.example.com` (or a subdomain like `otro.turbolavado.org`) at the same Elastic IP.
Each instance uses about 1 GB RAM: a `t4g.medium` fits two copies (prod + demo);
resize to `t4g.large` (8 GB) before adding more.

## Public demo (`demo.turbolavado.org`)

A separate instance named `demo` with fictional data, one-click logins per role and a
"datos ficticios" banner. It shares the server with the real business but has its own
database, so it never sees real data. Every night `scripts/demo/reset-demo.sh`:

1. recreates the demo database and restarts `demo-api` (Flyway migrates);
2. runs `scrub.sql`, which empties every table except non-personal reference data
   (prices, products, promos, holidays, weather) and fails if anything real remains;
3. runs `seed-demo.py`, about six weeks of fake activity created through the API, each
   action by the role that would do it (cashier, manager, owner);
4. runs `backdate.sql`, which moves created/audit timestamps back to the day each record
   belongs to, so Vigilancia and the audit trail read like a real six weeks.

Today starts with no tickets. Every 30 minutes during business hours `tick-demo.sh` adds a
few tickets stamped "now" and closes the morning shift at 2 p.m., so the dashboard fills
up through the day and nothing is ever dated in the future.

One time on the server, after adding a DNS A record `demo` → Elastic IP:

```bash
mkdir -p /opt/lavadero/instances/demo
cat > /opt/lavadero/instances/demo/.env <<EOF
LAVADERO_INSTANCE=demo
LAVADERO_DOMAIN=demo.turbolavado.org
POSTGRES_DB=lavadero
POSTGRES_USER=lavadero
POSTGRES_PASSWORD=$(openssl rand -hex 24)
LAVADERO_JWT_SECRET=$(openssl rand -hex 32)
LAVADERO_DEMO_MODE=true
LAVADERO_DEMO_PASSWORD=<public demo password, shown on the login page>
LAVADERO_BOOTSTRAP_USERNAME=demo-dueno
LAVADERO_BOOTSTRAP_PASSWORD=<same public demo password>
LAVADERO_BOOTSTRAP_FULL_NAME=Dueño Demo
LAVADERO_ADMIN_ENABLED=false
LAVADERO_AI_API_KEY=
EOF
chmod 600 /opt/lavadero/instances/demo/.env
printf 'demo.turbolavado.org {\n\tencode gzip\n\treverse_proxy demo-web:80\n}\n' \
  > /opt/lavadero/edge/sites/demo.caddy
bash /opt/lavadero/release/scripts/deploy-host.sh
bash /opt/lavadero/release/scripts/demo/reset-demo.sh
{ crontab -l 2>/dev/null | grep -v 'scripts/demo/' || true
  echo '0 10 * * * bash /opt/lavadero/release/scripts/demo/reset-demo.sh >> /opt/lavadero/backups/demo-reset.log 2>&1'
  echo '*/30 14-23,0-1 * * * bash /opt/lavadero/release/scripts/demo/tick-demo.sh >> /opt/lavadero/backups/demo-tick.log 2>&1'
} | crontab -
```

10:00 UTC is 4 a.m. in Reynosa; the tick runs 8:00-19:30 local (14:00-01:30 UTC). Keep `LAVADERO_AI_API_KEY` empty: the login is public,
so the demo uses the free deterministic AI fallback. The nightly backup skips the demo.
