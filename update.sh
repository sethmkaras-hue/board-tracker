#!/bin/bash

set -Eeuo pipefail

APP_DIR="/var/www/branden/branden"

trap 'echo "Deployment failed at line $LINENO"' ERR

cd "$APP_DIR"

echo "========================================"
echo " BRANDEN Deployment"
echo " $(date)"
echo "========================================"

echo "[1/6] Fetching latest changes..."
git fetch origin

echo "[2/6] Updating repository..."
git pull --ff-only

echo "[3/6] Building updated container images..."
podman-compose build

echo "[4/6] Stopping existing containers..."
podman-compose down

echo "[5/6] Starting updated containers..."
podman-compose up -d

echo "[6/6] Checking container status..."
podman-compose ps

echo "========================================"
echo " Deployment commands completed"
echo "========================================"
