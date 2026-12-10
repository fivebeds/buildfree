#!/usr/bin/env bash
# Runs once when the codespace is created: installs PostgreSQL in the same
# container as the app and makes the database appsettings.json expects
# (buildfree / buildfree on localhost:5432).
set -e
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq --no-install-recommends postgresql > /dev/null
pg_ctlcluster "$(ls /etc/postgresql | sort -V | tail -1)" main start 2>/dev/null || true   # already running is fine
until su postgres -c "pg_isready -q"; do sleep 1; done
su postgres -c "psql -tAc \"SELECT 1 FROM pg_roles WHERE rolname='buildfree'\"" | grep -q 1 \
  || su postgres -c "psql -qc \"CREATE ROLE buildfree LOGIN PASSWORD 'buildfree'\""
su postgres -c "psql -tAc \"SELECT 1 FROM pg_database WHERE datname='buildfree'\"" | grep -q 1 \
  || su postgres -c "createdb -O buildfree buildfree"
echo "Database ready."
