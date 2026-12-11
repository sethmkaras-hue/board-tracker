
#!/bin/bash

set -Eeuo pipefail
umask 077

APP_DIR="/var/www/branden/branden"
BACKUP_DIR="$HOME/branden-backups"
BACKEND_CONTAINER="branden_backend_1"
WORKER_CONTAINER="branden_worker_1"
WEB_CONTAINER="branden_web_1"
BACKEND_IMAGE="localhost/board-tracker-backend:1"
WEB_IMAGE="localhost/board-tracker-web:1"
DB_IMAGE="docker.io/library/postgres:18"

DB_HOST="dev-database.ipa.srcinc.com"
DB_PORT="5432"
DB_NAME="branden"
DB_USER="branden"

TIMESTAMP=$(date +%Y%m%d_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/branden_${TIMESTAMP}.dump"

trap 'echo "ERROR: Deployment failed at line $LINENO" >&2' ERR
trap 'unset PGPASSWORD' EXIT

cd "$APP_DIR"
mkdir -p "$BACKUP_DIR"

# Prevent simultaneous deployments
exec 9>"$BACKUP_DIR/deployment.lock"
flock -n 9 || {
    echo "Another deployment is already running."
    exit 1
}

echo "========================================"
echo " BRANDEN Deployment"
echo " $(date)"
echo "========================================"

echo "[1/10] Checking disk space..."
df -h /var/www/branden

AVAILABLE=$(df -Pk /var/www/branden | awk 'NR==2 {print $4}')

if [ "$AVAILABLE" -lt 1048576 ]; then
    echo "ERROR: Less than 1 GB of disk space available."
    exit 1
fi

echo "[2/10] Checking Podman storage..."

GRAPHROOT=$(podman info --format '{{.Store.GraphRoot}}')

if [ "$GRAPHROOT" != "/var/www/branden/podman-storage" ]; then
    echo "ERROR: Unexpected Podman storage location."
    echo "$GRAPHROOT"
    exit 1
fi

echo "[3/10] Checking repository..."

git status --short

if ! git diff --quiet || ! git diff --cached --quiet; then
    echo "ERROR: Repository has uncommitted tracked changes."
    exit 1
fi

echo "[4/10] Creating database backup..."

PGPASSWORD=$(sed -n 's/^POSTGRES_PASSWORD=//p' .env)

if [ -z "$PGPASSWORD" ]; then
    echo "ERROR: Database password missing from .env"
    exit 1
fi

export PGPASSWORD

podman run --rm \
    --network host \
    --env PGPASSWORD \
    --entrypoint pg_dump \
    "$DB_IMAGE" \
    -h "$DB_HOST" \
    -p "$DB_PORT" \
    -U "$DB_USER" \
    -d "$DB_NAME" \
    --no-password \
    --format=custom \
    > "${BACKUP_FILE}.tmp"

test -s "${BACKUP_FILE}.tmp"

echo "[5/10] Validating database backup..."

podman run --rm -i \
    --network none \
    --entrypoint pg_restore \
    "$DB_IMAGE" \
    --file=/dev/null \
    < "${BACKUP_FILE}.tmp"

mv "${BACKUP_FILE}.tmp" "$BACKUP_FILE"

sha256sum "$BACKUP_FILE" > "${BACKUP_FILE}.sha256"

unset PGPASSWORD

echo "Backup verified:"
ls -lh "$BACKUP_FILE"

echo "[6/10] Pulling latest source code..."

git pull --ff-only

echo "[7/10] Building application images..."

# Compose 1.0.6 can return success even when a build subprocess fails.
podman build -t "$BACKEND_IMAGE" -f backend/Dockerfile backend
podman build -t "$WEB_IMAGE" -f frontend/Dockerfile .
BACKEND_IMAGE_ID=$(podman image inspect --format '{{.Id}}' "$BACKEND_IMAGE")
WEB_IMAGE_ID=$(podman image inspect --format '{{.Id}}' "$WEB_IMAGE")

echo "[8/10] Stopping application services..."

podman stop --ignore "$WEB_CONTAINER" "$WORKER_CONTAINER" "$BACKEND_CONTAINER"

echo "[9/10] Applying database migrations..."

podman-compose run --rm backend alembic upgrade head
podman-compose run --rm backend alembic current

echo "[10/10] Recreating and verifying application containers..."

# Compose 1.0.6 can fall back to starting an existing container after a name collision.
podman rm --ignore "$WEB_CONTAINER" "$WORKER_CONTAINER" "$BACKEND_CONTAINER"
podman-compose up -d --no-build backend worker web

BACKEND_READY=0

for i in $(seq 1 60); do
    STATUS=$(podman inspect \
        --format '{{.State.Health.Status}}' \
        "$BACKEND_CONTAINER" 2>/dev/null || true)

    if [ "$STATUS" = "healthy" ]; then
        BACKEND_READY=1
        break
    fi

    sleep 2
done

if [ "$BACKEND_READY" -ne 1 ]; then
    echo "ERROR: Backend failed health check."
    podman logs --tail=100 "$BACKEND_CONTAINER"
    exit 1
fi

curl --fail --silent --show-error \
    --retry 10 \
    --retry-connrefused \
    --retry-delay 2 \
    --max-time 10 \
    http://127.0.0.1:8080/ > /dev/null

verify_container() {
    local container=$1 expected_image=$2 state actual_image running
    state=$(podman container inspect --format '{{.Image}} {{.State.Running}}' "$container")
    read -r actual_image running <<< "$state"
    if [[ "${actual_image#sha256:}" != "${expected_image#sha256:}" || "$running" != true ]]; then
        echo "ERROR: $container is not running the image built for this deployment." >&2
        return 1
    fi
}

verify_container "$BACKEND_CONTAINER" "$BACKEND_IMAGE_ID"
verify_container "$WORKER_CONTAINER" "$BACKEND_IMAGE_ID"
verify_container "$WEB_CONTAINER" "$WEB_IMAGE_ID"

podman-compose ps

echo "========================================"
echo " BRANDEN Deployment Successful"
echo " $(date)"
echo " Database backup: $BACKUP_FILE"
echo "========================================"

