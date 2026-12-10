#!/usr/bin/env bash
# Starts BuildFree in a Codespace: starts the database, runs the app on
# port 5000 in the background, then adds the sample company the first time.
# The app's log is in /tmp/buildfree.log.
cd "$(dirname "$0")/.."
echo "Starting the database..."
pg_ctlcluster "$(ls /etc/postgresql | sort -V | tail -1)" main start 2>/dev/null || true   # already running is fine
until (echo > /dev/tcp/localhost/5432) 2>/dev/null; do sleep 1; done
echo "Starting BuildFree (the first time takes a minute or two)..."
# 0.0.0.0, not just localhost, so the Codespaces link can reach it.
(cd BuildFree.Api && setsid nohup dotnet run --urls http://0.0.0.0:5000 > /tmp/buildfree.log 2>&1 &)
for _ in $(seq 1 150); do
  curl -sf -o /dev/null http://localhost:5000/api/health && break
  sleep 2
done
if ! curl -sf -o /dev/null http://localhost:5000/api/health; then
  echo "BuildFree didn't start. The last lines of its log:"; tail -n 30 /tmp/buildfree.log; exit 1
fi
API=http://localhost:5000 bash scripts/demo-data.sh || echo "The sample company didn't load (see above). You can still sign up."
echo
echo "BuildFree is running. Open the Ports tab and click the globe next to port 5000."
echo "Log in as the owner:  demo@buildfree.test / demo12345"
echo "Office:               office@buildfree.test / demo12345"
echo "Field crew:           crew@buildfree.test / demo12345"
