#!/bin/bash

set -Eeuo pipefail
umask 077

APP_DIR="/var/www/branden/branden"
BACKUP_DIR="$HOME/branden-backups"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)

DB_CONTAINER="branden_db_1"
BACKEND_CONTAINER="branden_backend_1"
DB_USER="branden"
DB_NAME="branden"

trap 'echo "ERROR: Deployment failed at line $LINENO. Check container logs." >&2' ERR

cd "$APP_DIR"

echo "========================================"
echo " BRANDEN Deployment"
echo " $(date)"
echo "========================================"

echo "[1/10] Checking repository..."
git status --short

echo "[2/10] Fetching latest code..."
git fetch origin
git pull --ff-only

echo "[3/10] Building updated images..."
podman-compose build

echo "[4/10] Stopping application services..."
podman-compose stop web worker backend

echo "[5/10] Backing up PostgreSQL..."
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"

BACKUP_FILE="$BACKUP_DIR/branden_${TIMESTAMP}.dump"

podman exec "$DB_CONTAINER" pg_dump \
    -U "$DB_USER" \
    -d "$DB_NAME" \
    -Fc > "${BACKUP_FILE}.tmp"

test -s "${BACKUP_FILE}.tmp"

podman exec -i "$DB_CONTAINER" pg_restore -l \
    < "${BACKUP_FILE}.tmp" > /dev/null

mv "${BACKUP_FILE}.tmp" "$BACKUP_FILE"

echo "Database backup: $BACKUP_FILE"

echo "[6/10] Recreating containers..."
podman-compose down
podman-compose up -d db

echo "[7/10] Waiting for PostgreSQL..."

DB_READY=0

for i in $(seq 1 60); do
    if podman exec "$DB_CONTAINER" pg_isready \
        -U "$DB_USER" -d "$DB_NAME" > /dev/null 2>&1; then
        DB_READY=1
        break
    fi

    sleep 2
done

if [ "$DB_READY" -ne 1 ]; then
    echo "ERROR: PostgreSQL failed to become ready."
    podman logs --tail=50 "$DB_CONTAINER"
    exit 1
fi

echo "[8/10] Applying database migrations..."

podman-compose run --rm backend alembic upgrade head

echo "[9/10] Starting application services..."

podman-compose up -d

echo "[10/10] Verifying application health..."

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
    podman logs --tail=50 "$BACKEND_CONTAINER"
    exit 1
fi

curl --fail --silent --show-error \
    --retry 10 \
    --retry-connrefused \
    --retry-delay 2 \
    --max-time 10 \
    http://127.0.0.1:8080/ > /dev/null

podman-compose ps

echo "========================================"
echo " BRANDEN Deployment Complete"
echo " $(date)"
echo " Backup: $BACKUP_FILE"
echo "========================================"