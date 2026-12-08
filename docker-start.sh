#!/bin/sh
# Starts BuildFree inside the container (see Dockerfile).
#
# Hosts like Render attach the photo disk at /data owned by root, so the app's
# limited user couldn't save photos there. When the container starts as root,
# this makes the photo folder belong to the app's user, then runs the app as
# that user, never as root. Started as any other user, it just runs the app.
set -e

if [ "$(id -u)" = "0" ]; then
  photos="${Photos__Path:-/data/photos}"
  mkdir -p "$photos"
  chown "$APP_UID:$APP_UID" "$photos"
  exec setpriv --reuid="$APP_UID" --regid="$APP_UID" --clear-groups dotnet BuildFree.Api.dll
fi

exec dotnet BuildFree.Api.dll
