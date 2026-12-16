#!/usr/bin/env bash
# End-to-end check of the API. Run it against a running API:
#   API=http://localhost:5000 bash tests/smoke.sh
# It creates two test companies and checks that every endpoint works and that
# one company can never see or change the other company's data.
set -euo pipefail

API="${API:-http://localhost:5000}"
RUN="$(date +%s)$RANDOM"
PASS=0
BODY=""

# call METHOD PATH TOKEN JSON EXPECTED_STATUS
call() {
  local method="$1" path="$2" token="$3" json="$4" expected="$5"
  local args=(-s -o /tmp/smoke_body -w "%{http_code}" -X "$method" "$API$path" -H "Content-Type: application/json")
  [[ -n "$token" ]] && args+=(-H "Authorization: Bearer $token")
  [[ -n "$json" ]] && args+=(-d "$json")
  local status
  status="$(curl "${args[@]}")"
  BODY="$(cat /tmp/smoke_body)"
  if [[ "$status" != "$expected" ]]; then
    echo "FAIL: $method $path returned $status, expected $expected"
    echo "      body: $BODY"
    exit 1
  fi
  PASS=$((PASS + 1))
  echo "ok   $method $path -> $status"
}

field() { echo "$BODY" | jq -r "$1"; }

# upload PATH TOKEN EXPECTED_STATUS FILE... : sends files as the "photos" form field
upload() {
  local path="$1" token="$2" expected="$3"; shift 3
  local args=(-s -o /tmp/smoke_body -w "%{http_code}" -X POST "$API$path" -H "Authorization: Bearer $token")
  for f in "$@"; do args+=(-F "photos=@$f"); done
  local status
  status="$(curl "${args[@]}")"
  BODY="$(cat /tmp/smoke_body)"
  if [[ "$status" != "$expected" ]]; then
    echo "FAIL: POST $path (upload) returned $status, expected $expected"
    echo "      body: $BODY"
    exit 1
  fi
  PASS=$((PASS + 1))
  echo "ok   POST $path (upload $# file(s)) -> $status"
}

# getfile PATH TOKEN EXPECTED_STATUS : downloads to /tmp/smoke_file, sets CTYPE
getfile() {
  local path="$1" token="$2" expected="$3" out
  out="$(curl -s -o /tmp/smoke_file -w "%{http_code} %{content_type}" "$API$path" -H "Authorization: Bearer $token")"
  CTYPE="${out#* }"
  if [[ "${out%% *}" != "$expected" ]]; then
    echo "FAIL: GET $path returned ${out%% *}, expected $expected"
    exit 1
  fi
  PASS=$((PASS + 1))
  echo "ok   GET $path (file) -> ${out%% *}"
}

# Test files: a real 1x1 PNG, a tiny JPEG header, and a text file pretending to be a photo.
PNG=/tmp/smoke_photo.png
JPG=/tmp/smoke_photo.jpg
FAKE=/tmp/smoke_fake.jpg
echo "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=" | base64 -d > "$PNG"
printf '\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9' > "$JPG"
echo "this is not a photo" > "$FAKE"

echo "== Health check and the web app"
call GET /api/health "" "" 200
[[ "$(field .status)" == "ok" ]] || { echo "FAIL: health check should say ok: $BODY"; exit 1; }
PAGE="$(curl -s -w "\n%{http_code}" "$API/")"
[[ "${PAGE##*$'\n'}" == "200" && "$PAGE" == *"<title>BuildFree</title>"* ]] || { echo "FAIL: the web app isn't served at /"; exit 1; }
[[ "$(curl -s -o /dev/null -w "%{http_code}" "$API/estimates.js")" == "200" ]] || { echo "FAIL: estimates.js isn't served"; exit 1; }
[[ "$(curl -s -o /dev/null -w "%{http_code}" "$API/time.js")" == "200" ]] || { echo "FAIL: time.js isn't served"; exit 1; }
PASS=$((PASS + 1)); echo "ok   web app served at /"

echo "== Sign up and log in"
call POST /api/auth/signup "" "{\"companyName\":\"Alpha Builders\",\"name\":\"Ana\",\"email\":\"alpha$RUN@example.com\",\"password\":\"changeme123\"}" 200
A="$(field .token)"
call POST /api/auth/signup "" "{\"companyName\":\"Bravo Builders\",\"name\":\"Ben\",\"email\":\"bravo$RUN@example.com\",\"password\":\"changeme123\"}" 200
B="$(field .token)"
call POST /api/auth/login "" "{\"email\":\"ALPHA$RUN@example.com\",\"password\":\"changeme123\"}" 200
call POST /api/auth/login "" "{\"email\":\"alpha$RUN@example.com\",\"password\":\"wrong-password\"}" 401
call POST /api/auth/signup "" "{\"companyName\":\"X\",\"name\":\"X\",\"email\":\"alpha$RUN@example.com\",\"password\":\"changeme123\"}" 409
call POST /api/auth/signup "" "{\"companyName\":\"X\",\"name\":\"X\",\"email\":\"short$RUN@example.com\",\"password\":\"short\"}" 400
call POST /api/auth/signup "" "{\"companyName\":\"X\",\"name\":\"X\",\"email\":\"not-an-email\",\"password\":\"changeme123\"}" 400
LONGPW="$(printf 'a%.0s' {1..73})"
call POST /api/auth/signup "" "{\"companyName\":\"X\",\"name\":\"X\",\"email\":\"long$RUN@example.com\",\"password\":\"$LONGPW\"}" 400
call GET /api/projects "" "" 401

echo "== Security headers"
HDRS="$(curl -s -D - -o /dev/null "$API/api/projects" -H "Authorization: Bearer $A")"
for hdr in "X-Content-Type-Options: nosniff" "X-Frame-Options: DENY" "Referrer-Policy: no-referrer"; do
  grep -qi "^$hdr" <<< "$HDRS" || { echo "FAIL: missing header $hdr"; exit 1; }
done
PASS=$((PASS + 1)); echo "ok   security headers on every response"

echo "== Clients"
call POST /api/clients "$A" '{"name":"Maria Lopez","email":"maria@example.com","phone":"619-555-0100"}' 201
CLIENT="$(field .id)"
call POST /api/clients "$A" '{"name":"   "}' 400
call POST /api/clients "$A" '{"name":"Bad Email","email":"nope"}' 400
call POST /api/clients "$A" '{"name": "Broken JSON' 400
[[ "$(field .error)" == "The request couldn't be read. Check the fields and try again." ]] || { echo "FAIL: broken JSON should get a clear message: $BODY"; exit 1; }
call PUT "/api/projects/$CLIENT/status" "$A" '{"status":"not a number"}' 400
call PUT "/api/clients/$CLIENT" "$A" '{"name":"Maria Lopez-Garcia","email":"maria@example.com","phone":""}' 200
[[ "$(field .name)" == "Maria Lopez-Garcia" && "$(field .phone)" == "null" ]] || { echo "FAIL: client edit not saved"; exit 1; }

echo "== Jobs"
call POST /api/projects "$A" "{\"name\":\"Kitchen remodel\",\"address\":\"123 Main St\",\"clientId\":\"$CLIENT\",\"startDate\":\"2026-12-01\"}" 201
JOB="$(field .id)"
[[ "$(field .number)" == "1001" && "$(field '.managerIds | length')" == "0" ]] || { echo "FAIL: first job should be number 1001 with no managers: $BODY"; exit 1; }
call POST /api/projects "$A" '{"name":"Same number","number":1001}' 409
call POST /api/projects "$A" '{"name":"Bad number","number":0}' 400
call POST /api/projects "$A" '{"name":""}' 400
call POST /api/projects "$A" '{"name":"Bad dates","startDate":"2026-12-10","endDate":"2026-12-01"}' 400
call PUT "/api/projects/$JOB" "$A" "{\"name\":\"Kitchen + pantry remodel\",\"address\":\"123 Main St\",\"clientId\":\"$CLIENT\",\"startDate\":\"2026-12-01\",\"endDate\":\"2027-01-15\"}" 200
[[ "$(field .number)" == "1001" ]] || { echo "FAIL: editing a job without a number should keep its number: $BODY"; exit 1; }
[[ "$(field .endDate)" == "2027-01-15" ]] || { echo "FAIL: job edit not saved"; exit 1; }
call PUT "/api/projects/$JOB/status" "$A" '{"status":1}' 200
call PUT "/api/projects/$JOB/status" "$A" '{"status":9}' 400

echo "== Daily logs"
call POST "/api/projects/$JOB/logs" "$A" '{"notes":"Demo started","crewCount":3,"date":"2026-12-01"}' 201
LOG="$(field .id)"
call POST "/api/projects/$JOB/logs" "$A" '{"notes":""}' 400
call PUT "/api/logs/$LOG" "$A" '{"notes":"Demo finished, dumpster swapped","crewCount":4,"date":"2026-12-01"}' 200
call GET "/api/projects/$JOB/logs" "$A" "" 200
[[ "$(field 'length')" == "1" && "$(field '.[0].crewCount')" == "4" ]] || { echo "FAIL: log list wrong"; exit 1; }

echo "== Photos on daily logs"
upload "/api/logs/$LOG/photos" "$A" 201 "$PNG" "$JPG"
[[ "$(field 'length')" == "2" && "$(field '.[0].contentType')" == "image/png" && "$(field '.[1].contentType')" == "image/jpeg" ]] || { echo "FAIL: upload response wrong"; exit 1; }
[[ "$(field '.[0].storageKey')" == "null" ]] || { echo "FAIL: storage key leaked to the browser"; exit 1; }
PHOTO="$(field '.[0].id')"
PHOTO2="$(field '.[1].id')"
upload "/api/logs/$LOG/photos" "$A" 400 "$FAKE"
call POST "/api/logs/$LOG/photos" "$A" '{"photos":[]}' 400
call GET "/api/logs/$LOG/photos" "$A" "" 200
[[ "$(field 'length')" == "2" ]] || { echo "FAIL: log photo list wrong"; exit 1; }
call GET "/api/projects/$JOB/photos" "$A" "" 200
[[ "$(field 'length')" == "2" ]] || { echo "FAIL: job photo list wrong"; exit 1; }
getfile "/api/photos/$PHOTO" "$A" 200
[[ "$CTYPE" == image/png* ]] || { echo "FAIL: photo served as $CTYPE"; exit 1; }
cmp -s /tmp/smoke_file "$PNG" || { echo "FAIL: photo bytes changed"; exit 1; }
call PUT "/api/photos/$PHOTO" "$A" '{"caption":"Kitchen after demo"}' 200
[[ "$(field .caption)" == "Kitchen after demo" ]] || { echo "FAIL: caption not saved"; exit 1; }
call DELETE "/api/photos/$PHOTO2" "$A" "" 204
getfile "/api/photos/$PHOTO2" "$A" 404

echo "== To-dos"
call POST "/api/projects/$JOB/todos" "$A" '{"title":"Order cabinets","dueDate":"2026-12-05"}' 201
TODO="$(field .id)"
call PUT "/api/todos/$TODO" "$A" '{"title":"Order cabinets and hardware","dueDate":"2026-12-06"}' 200
call POST "/api/todos/$TODO/toggle" "$A" "" 200
[[ "$(field .done)" == "true" ]] || { echo "FAIL: toggle did not mark done"; exit 1; }

echo "== Team members"
call GET /api/me "$A" "" 200
[[ "$(field .role)" == "0" && "$(field .company)" == "Alpha Builders" ]] || { echo "FAIL: signup user should be the owner"; exit 1; }
AID="$(field .id)"
call POST /api/team/invites "$A" "{\"name\":\"Olivia\",\"email\":\"office$RUN@example.com\",\"role\":1}" 201
OCODE="$(field .code)"
[[ "$(field .invite.codeHash)" == "null" ]] || { echo "FAIL: invite code hash leaked"; exit 1; }
call POST /api/team/invites "$A" "{\"name\":\"Frank\",\"email\":\"field$RUN@example.com\",\"role\":2}" 201
FCODE="$(field .code)"
call POST /api/team/invites "$A" '{"name":"Nobody","email":"nope","role":2}' 400
call POST /api/team/invites "$A" "{\"name\":\"Nobody\",\"email\":\"x$RUN@example.com\",\"role\":9}" 400
call POST /api/team/invites "$A" "{\"name\":\"Ben\",\"email\":\"bravo$RUN@example.com\",\"role\":2}" 409
call GET "/api/invites/$FCODE" "" "" 200
[[ "$(field .company)" == "Alpha Builders" && "$(field .role)" == "2" ]] || { echo "FAIL: invite lookup wrong"; exit 1; }
call GET /api/invites/not-a-real-code "" "" 404
call POST /api/auth/accept-invite "" "{\"code\":\"$FCODE\",\"password\":\"short\"}" 400
call POST /api/auth/accept-invite "" "{\"code\":\"$FCODE\",\"name\":\"Frank R\",\"password\":\"changeme123\"}" 200
F="$(field .token)"
call POST /api/auth/accept-invite "" "{\"code\":\"$FCODE\",\"password\":\"changeme123\"}" 404
call POST /api/auth/accept-invite "" "{\"code\":\"$OCODE\",\"password\":\"changeme123\"}" 200
O="$(field .token)"
call GET /api/me "$F" "" 200
[[ "$(field .role)" == "2" && "$(field .name)" == "Frank R" ]] || { echo "FAIL: field user wrong"; exit 1; }
FID="$(field .id)"
call POST /api/auth/login "" "{\"email\":\"field$RUN@example.com\",\"password\":\"changeme123\"}" 200
call GET /api/team "$A" "" 200
[[ "$(field '.members | length')" == "3" && "$(field '.invites | length')" == "0" ]] || { echo "FAIL: team list wrong"; exit 1; }

echo "== Job numbers and project managers"
call GET /api/me "$B" "" 200
BID="$(field .id)"
JOBEDIT="{\"name\":\"Kitchen + pantry remodel\",\"address\":\"123 Main St\",\"clientId\":\"$CLIENT\",\"startDate\":\"2026-12-01\",\"endDate\":\"2027-01-15\""
call PUT "/api/projects/$JOB" "$A" "$JOBEDIT,\"number\":5225,\"managerIds\":[\"$AID\",\"$FID\",\"$AID\"]}" 200
[[ "$(field .number)" == "5225" && "$(echo "$BODY" | jq -r --arg a "$AID" --arg f "$FID" '.managerIds | sort == ([$a, $f] | sort)')" == "true" ]] || { echo "FAIL: job number or managers not saved (duplicates should be dropped): $BODY"; exit 1; }
call PUT "/api/projects/$JOB" "$A" "$JOBEDIT,\"managerIds\":[\"$BID\"]}" 400
call PUT "/api/projects/$JOB" "$A" "$JOBEDIT,\"number\":10000000}" 400
call GET "/api/projects/$JOB" "$A" "" 200
[[ "$(field .number)" == "5225" && "$(field '.managerIds | length')" == "2" ]] || { echo "FAIL: a refused edit changed the job: $BODY"; exit 1; }
call PUT "/api/projects/$JOB" "$O" "$JOBEDIT,\"number\":5225}" 200

echo "== Field crew can log work but can't manage jobs"
call GET /api/projects "$F" "" 200
[[ "$(field 'length')" == "1" ]] || { echo "FAIL: field user can't see the company's jobs"; exit 1; }
call POST /api/clients "$F" '{"name":"Field client"}' 403
call PUT "/api/clients/$CLIENT" "$F" '{"name":"Changed"}' 403
call POST /api/projects "$F" '{"name":"Field job"}' 403
call PUT "/api/projects/$JOB" "$F" '{"name":"Changed"}' 403
call PUT "/api/projects/$JOB/status" "$F" '{"status":2}' 403
call DELETE "/api/projects/$JOB" "$F" "" 403
call POST /api/team/invites "$F" "{\"name\":\"X\",\"email\":\"y$RUN@example.com\",\"role\":0}" 403
call POST "/api/projects/$JOB/logs" "$F" '{"notes":"Framing walls","crewCount":2}' 201
FLOG="$(field .id)"
[[ "$(field .author)" == "Frank R" ]] || { echo "FAIL: log author wrong"; exit 1; }
call PUT "/api/logs/$FLOG" "$F" '{"notes":"Framing walls, half done","crewCount":2}' 200
call PUT "/api/logs/$LOG" "$F" '{"notes":"Changed"}' 403
call DELETE "/api/logs/$LOG" "$F" "" 403
upload "/api/logs/$FLOG/photos" "$F" 201 "$PNG"
FPHOTO="$(field '.[0].id')"
call PUT "/api/photos/$FPHOTO" "$F" '{"caption":"West wall"}' 200
call PUT "/api/photos/$PHOTO" "$F" '{"caption":"Changed"}' 403
call POST "/api/todos/$TODO/toggle" "$F" "" 200
call PUT "/api/logs/$FLOG" "$A" '{"notes":"Framing walls (checked)","crewCount":2}' 200

echo "== Field crew only see the jobs they're on"
# Frank manages $JOB. This job is one he's not on (numbered below the others so the later job-number check still holds).
call POST /api/projects "$A" "{\"name\":\"Office-only job\",\"number\":3003,\"clientId\":\"$CLIENT\"}" 201
OJ="$(field .id)"
[[ "$(field '.crewIds')" == "[]" ]] || { echo "FAIL: a new job should start with no crew: $BODY"; exit 1; }
call POST "/api/projects/$OJ/todos" "$A" '{"title":"Office-only to-do"}' 201
OTODO="$(field .id)"
call POST "/api/projects/$OJ/logs" "$A" '{"notes":"Office notes","date":"2026-12-01"}' 201
OLOG="$(field .id)"
call GET /api/projects "$F" "" 200
[[ "$(echo "$BODY" | jq -r --arg j "$OJ" 'map(.id) | index($j)')" == "null" ]] || { echo "FAIL: field crew see a job they're not on: $BODY"; exit 1; }
call GET "/api/projects/$OJ" "$F" "" 404
call GET "/api/projects/$OJ/logs" "$F" "" 404
call GET "/api/projects/$OJ/photos" "$F" "" 404
call GET "/api/projects/$OJ/schedule" "$F" "" 404
call POST "/api/projects/$OJ/logs" "$F" '{"notes":"Not my job"}' 404
call POST "/api/projects/$OJ/todos" "$F" '{"title":"Not my job"}' 404
call GET "/api/logs/$OLOG/photos" "$F" "" 404
call PUT "/api/logs/$OLOG" "$F" '{"notes":"Changed"}' 404
call POST "/api/todos/$OTODO/toggle" "$F" "" 404
call GET /api/todos "$F" "" 200
[[ "$(echo "$BODY" | jq -r --arg t "$OTODO" 'map(.id) | index($t)')" == "null" && "$(field 'length > 0')" == "true" ]] || { echo "FAIL: field crew should see only their jobs' to-dos: $BODY"; exit 1; }
call POST /api/time/clock-in "$F" "{\"projectId\":\"$OJ\"}" 400
call GET /api/clients "$F" "" 200
[[ "$(field 'length')" == "1" && "$(field 'all(.[]; (has("email") or has("phone")) | not)')" == "true" ]] || { echo "FAIL: field crew should see only their jobs' client names, no phone or email: $BODY"; exit 1; }
call GET /api/clients "$O" "" 200
[[ "$(field '.[0] | has("email")')" == "true" ]] || { echo "FAIL: the office should see client contact info: $BODY"; exit 1; }
call GET /api/team "$F" "" 200
[[ "$(field '.members | length')" == "3" && "$(field '.invites | length')" == "0" && "$(field 'all(.members[]; has("email") | not)')" == "true" ]] || { echo "FAIL: field crew shouldn't see team emails or invites: $BODY"; exit 1; }
# On the crew: now Frank sees it, and can log work and clock in there.
call PUT "/api/projects/$OJ" "$A" "{\"name\":\"Office-only job\",\"number\":3003,\"crewIds\":[\"$FID\",\"$FID\"]}" 200
[[ "$(field '.crewIds | length')" == "1" ]] || { echo "FAIL: crew not saved (duplicates should be dropped): $BODY"; exit 1; }
call PUT "/api/projects/$OJ" "$A" "{\"name\":\"Office-only job\",\"crewIds\":[\"$BID\"]}" 400
call PUT "/api/projects/$OJ" "$F" "{\"name\":\"Office-only job\",\"crewIds\":[]}" 403
call GET "/api/projects/$OJ" "$F" "" 200
call POST "/api/todos/$OTODO/toggle" "$F" "" 200
# Leaving crewIds out keeps the crew; an empty list takes everyone off.
call PUT "/api/projects/$OJ" "$A" '{"name":"Office-only job","number":3003}' 200
[[ "$(field '.crewIds | length')" == "1" ]] || { echo "FAIL: an edit without crewIds should keep the crew: $BODY"; exit 1; }
call PUT "/api/projects/$OJ" "$A" '{"name":"Office-only job","number":3003,"crewIds":[]}' 200
call GET "/api/projects/$OJ" "$F" "" 404
# Work assigned on the job's schedule also puts it on their list.
call POST "/api/projects/$OJ/schedule" "$A" "{\"title\":\"Walkthrough\",\"startDate\":\"2026-12-02\",\"assigneeIds\":[\"$FID\"]}" 201
call GET "/api/projects/$OJ" "$F" "" 200
call DELETE "/api/projects/$OJ" "$A" "" 204

echo "== Office staff manage jobs but not the team"
call POST /api/clients "$O" '{"name":"Office client"}' 201
OCLIENT="$(field .id)"
call DELETE "/api/clients/$OCLIENT" "$O" "" 204
call PUT "/api/photos/$FPHOTO" "$O" '{"caption":"West wall framing"}' 200
call POST /api/team/invites "$O" "{\"name\":\"X\",\"email\":\"z$RUN@example.com\",\"role\":2}" 403
call PUT "/api/team/$FID/role" "$O" '{"role":1}' 403

echo "== Changing your password signs out other devices"
call PUT /api/me/password "$O" '{"currentPassword":"wrong-password","newPassword":"newpass456"}' 400
call PUT /api/me/password "$O" '{"currentPassword":"changeme123","newPassword":"short"}' 400
call PUT /api/me/password "$O" '{"currentPassword":"changeme123","newPassword":"newpass456"}' 200
O2="$(field .token)"
call GET /api/me "$O" "" 401
call GET /api/me "$O2" "" 200
O="$O2"
call POST /api/auth/login "" "{\"email\":\"office$RUN@example.com\",\"password\":\"changeme123\"}" 401
call POST /api/auth/login "" "{\"email\":\"office$RUN@example.com\",\"password\":\"newpass456\"}" 200

echo "== Estimates"
EST='{"title":"Kitchen remodel","markupPercent":25,"taxPercent":7.75,"notes":"Valid for 30 days.","items":[{"description":"Demo and haul away","category":0,"quantity":10,"unit":"hr","unitCost":65},{"description":"Cabinets","category":1,"quantity":3,"unit":"ea","unitCost":120}]}'
call POST "/api/projects/$JOB/estimates" "$A" "$EST" 201
ESTID="$(field .id)"
[[ "$(field '.number')" == "1" && "$(field '.status')" == "0" ]] || { echo "FAIL: new estimate should be draft #1"; exit 1; }
[[ "$(field '.items[0].unitPrice == 81.25 and .items[0].amount == 812.5 and .items[1].amount == 450')" == "true" ]] || { echo "FAIL: line prices wrong: $BODY"; exit 1; }
[[ "$(field '.subtotal == 1262.5 and .tax == 34.88 and .total == 1297.38')" == "true" ]] || { echo "FAIL: estimate totals wrong: $BODY"; exit 1; }
[[ "$(field '.cost == 1010 and .profit == 252.5 and .marginPercent == 20')" == "true" ]] || { echo "FAIL: estimate profit wrong: $BODY"; exit 1; }
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"Option B","items":[{"description":"Paint","category":2,"quantity":1,"unitCost":900}]}' 201
EST2="$(field .id)"
[[ "$(field '.number')" == "2" && "$(field '.total == 900')" == "true" ]] || { echo "FAIL: second estimate wrong"; exit 1; }
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"","items":[]}' 400
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"No items"}' 400
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"Bad line","items":[{"description":"X","category":1,"quantity":0,"unitCost":5}]}' 400
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"Bad line","items":[{"description":"X","category":9,"quantity":1,"unitCost":5}]}' 400
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"Bad tax","taxPercent":50,"items":[{"description":"X","category":1,"quantity":1,"unitCost":5}]}' 400
call GET "/api/projects/$JOB/estimates" "$A" "" 200
[[ "$(field 'length')" == "2" && "$(field '.[0].number')" == "2" ]] || { echo "FAIL: estimate list wrong"; exit 1; }
call PUT "/api/estimates/$ESTID" "$A" '{"title":"Kitchen remodel v1","markupPercent":20,"taxPercent":0,"items":[{"description":"Cabinets","category":1,"quantity":2,"unit":"ea","unitCost":100}]}' 200
[[ "$(field '.title')" == "Kitchen remodel v1" && "$(field '.items | length')" == "1" && "$(field '.total == 240')" == "true" ]] || { echo "FAIL: estimate edit not saved: $BODY"; exit 1; }
call GET "/api/estimates/$ESTID" "$A" "" 200
[[ "$(field '.items[0].unitPrice == 120')" == "true" ]] || { echo "FAIL: saved estimate wrong"; exit 1; }
call PUT "/api/estimates/$ESTID/status" "$A" '{"status":9}' 400
call PUT "/api/estimates/$ESTID/status" "$A" '{"status":2}' 200
call DELETE "/api/estimates/$ESTID" "$A" "" 409
call PUT "/api/estimates/$ESTID" "$A" '{"title":"Change after approval","items":[{"description":"X","category":1,"quantity":1,"unitCost":5}]}' 409
call POST "/api/estimates/$ESTID/copy" "$A" "" 201
ESTCOPY="$(field .id)"
[[ "$(field '.number')" == "3" && "$(field '.status')" == "0" && "$(field '.total == 240')" == "true" ]] || { echo "FAIL: copy wrong: $BODY"; exit 1; }
call GET "/api/projects/$JOB/estimates" "$O" "" 200
call GET "/api/projects/$JOB/estimates" "$F" "" 403
call GET "/api/estimates/$ESTID" "$F" "" 403
call POST "/api/projects/$JOB/estimates" "$F" "$EST" 403
call GET "/api/projects/$JOB/estimates" "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's estimates"; exit 1; }
call GET "/api/estimates/$ESTID" "$B" "" 404
call PUT "/api/estimates/$EST2" "$B" "$EST" 404
call POST "/api/estimates/$ESTID/copy" "$B" "" 404
call DELETE "/api/estimates/$EST2" "$B" "" 404
call POST "/api/projects/$JOB/estimates" "$B" "$EST" 404
call DELETE "/api/estimates/$EST2" "$A" "" 204
call GET "/api/estimates/$EST2" "$A" "" 404

echo "== Change orders"
call GET "/api/projects/$JOB/contract" "$A" "" 200
[[ "$(field '.original == 240 and .approvedChanges == 0 and .revised == 240')" == "true" ]] || { echo "FAIL: contract should start at the approved estimate: $BODY"; exit 1; }
call POST "/api/projects/$JOB/change-orders" "$A" '{"title":"Add outlets","markupPercent":20,"taxPercent":0,"daysAdded":2,"items":[{"description":"Outlets","category":0,"quantity":4,"unit":"ea","unitCost":50}]}' 201
CO1="$(field .id)"
[[ "$(field '.number')" == "1" && "$(field '.kind')" == "1" && "$(field '.daysAdded')" == "2" && "$(field '.total == 240')" == "true" ]] || { echo "FAIL: change order wrong: $BODY"; exit 1; }
call POST "/api/projects/$JOB/change-orders" "$A" '{"title":"Remove backsplash","items":[{"description":"Backsplash credit","category":1,"quantity":1,"unitCost":-100}]}' 201
CO2="$(field .id)"
[[ "$(field '.number')" == "2" && "$(field '.total == -100')" == "true" ]] || { echo "FAIL: credit change order wrong: $BODY"; exit 1; }
call POST "/api/projects/$JOB/estimates" "$A" '{"title":"No credits","items":[{"description":"X","category":1,"quantity":1,"unitCost":-5}]}' 400
call POST "/api/projects/$JOB/change-orders" "$A" '{"title":"Too long","daysAdded":9999,"items":[{"description":"X","category":0,"quantity":1,"unitCost":5}]}' 400
call GET "/api/projects/$JOB/change-orders" "$A" "" 200
[[ "$(field 'length')" == "2" ]] || { echo "FAIL: change order list wrong"; exit 1; }
call GET "/api/projects/$JOB/estimates" "$A" "" 200
[[ "$(field 'length')" == "2" ]] || { echo "FAIL: change orders showed up in the estimate list"; exit 1; }
call GET "/api/projects/$JOB/contract" "$A" "" 200
[[ "$(field '.pendingChanges == 140 and .pendingCount == 2 and .revised == 240')" == "true" ]] || { echo "FAIL: pending changes wrong: $BODY"; exit 1; }
call PUT "/api/estimates/$CO1/status" "$A" '{"status":2}' 200
call PUT "/api/estimates/$CO1" "$A" '{"title":"Change after approval","items":[{"description":"X","category":0,"quantity":1,"unitCost":5}]}' 409
call GET "/api/projects/$JOB/contract" "$A" "" 200
[[ "$(field '.approvedChanges == 240 and .revised == 480 and .pendingChanges == -100 and .daysAdded == 2')" == "true" ]] || { echo "FAIL: contract after approval wrong: $BODY"; exit 1; }
call PUT "/api/estimates/$CO2" "$A" '{"title":"Remove backsplash","daysAdded":-1,"items":[{"description":"Backsplash credit","category":1,"quantity":1,"unitCost":-150}]}' 200
[[ "$(field '.total == -150' )" == "true" && "$(field '.daysAdded')" == "-1" ]] || { echo "FAIL: change order edit wrong: $BODY"; exit 1; }
call POST "/api/estimates/$CO2/copy" "$A" "" 201
[[ "$(field '.kind')" == "1" && "$(field '.number')" == "3" ]] || { echo "FAIL: change order copy wrong: $BODY"; exit 1; }
call GET "/api/projects/$JOB/change-orders" "$F" "" 403
call GET "/api/projects/$JOB/contract" "$F" "" 403
call POST "/api/projects/$JOB/change-orders" "$F" '{"title":"X","items":[{"description":"X","category":0,"quantity":1,"unitCost":5}]}' 403
call GET "/api/projects/$JOB/change-orders" "$O" "" 200
call GET "/api/projects/$JOB/contract" "$B" "" 404
call GET "/api/projects/$JOB/change-orders" "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's change orders"; exit 1; }
call POST "/api/projects/$JOB/change-orders" "$B" '{"title":"X","items":[{"description":"X","category":0,"quantity":1,"unitCost":5}]}' 404
call GET "/api/estimates/$CO1" "$B" "" 404

echo "== Invoices and payments"
DAY0="$(date -u +%F)"
DUE="$(date -u -d '+14 days' +%F)"
PAST_ISSUE="$(date -u -d '-20 days' +%F)"
PAST_DUE="$(date -u -d '-5 days' +%F)"
call GET "/api/projects/$JOB/billing" "$A" "" 200
[[ "$(field '.contract == 480 and .invoiced == 0 and .paid == 0 and .leftToBill == 480')" == "true" ]] || { echo "FAIL: billing should start at the revised contract: $BODY"; exit 1; }
call POST "/api/projects/$JOB/invoices" "$A" "{\"title\":\"Deposit\",\"issueDate\":\"$DAY0\",\"dueDate\":\"$DUE\",\"lines\":[{\"description\":\"Deposit 30% of contract\",\"amount\":144}]}" 201
INV1="$(field .id)"
[[ "$(field '.number')" == "1" && "$(field '.state')" == "draft" && "$(field '.total == 144 and .balance == 144')" == "true" ]] || { echo "FAIL: new invoice wrong: $BODY"; exit 1; }
call POST "/api/projects/$JOB/invoices" "$A" '{"title":"No lines","lines":[]}' 400
call POST "/api/projects/$JOB/invoices" "$A" '{"title":"Zero","lines":[{"description":"Credit","amount":-5}]}' 400
call POST "/api/projects/$JOB/invoices" "$A" '{"title":"Dates","issueDate":"2026-12-10","dueDate":"2026-12-01","lines":[{"description":"X","amount":5}]}' 400
call GET "/api/projects/$JOB/billing" "$A" "" 200
[[ "$(field '.invoiced == 0 and .draftCount == 1')" == "true" ]] || { echo "FAIL: drafts shouldn't count as invoiced: $BODY"; exit 1; }
call PUT "/api/invoices/$INV1" "$A" "{\"title\":\"Deposit\",\"issueDate\":\"$DAY0\",\"dueDate\":\"$DUE\",\"notes\":\"Thank you!\",\"lines\":[{\"description\":\"Deposit 30% of contract\",\"amount\":144},{\"description\":\"Permit fee\",\"amount\":56}]}" 200
[[ "$(field '.total == 200')" == "true" ]] || { echo "FAIL: invoice edit not saved: $BODY"; exit 1; }
call PUT "/api/invoices/$INV1/status" "$A" '{"status":1}' 200
[[ "$(field '.state')" == "sent" ]] || { echo "FAIL: invoice should be sent: $BODY"; exit 1; }
call POST "/api/invoices/$INV1/payments" "$A" "{\"amount\":150,\"date\":\"$DAY0\",\"method\":0,\"reference\":\"Check 1042\"}" 201
PAY1="$(field '.payments[0].id')"
[[ "$(field '.state')" == "partial" && "$(field '.paid == 150 and .balance == 50')" == "true" ]] || { echo "FAIL: partial payment wrong: $BODY"; exit 1; }
call POST "/api/invoices/$INV1/payments" "$A" '{"amount":60,"method":3}' 400
call POST "/api/invoices/$INV1/payments" "$A" '{"amount":0,"method":3}' 400
call POST "/api/invoices/$INV1/payments" "$A" '{"amount":10,"method":9}' 400
call PUT "/api/invoices/$INV1" "$A" '{"title":"Change","lines":[{"description":"X","amount":5}]}' 409
call PUT "/api/invoices/$INV1/status" "$A" '{"status":2}' 409
call DELETE "/api/invoices/$INV1" "$A" "" 409
call GET "/api/projects/$JOB/billing" "$A" "" 200
[[ "$(field '.invoiced == 200 and .paid == 150 and .balanceDue == 50 and .leftToBill == 280')" == "true" ]] || { echo "FAIL: billing after payment wrong: $BODY"; exit 1; }
call POST "/api/invoices/$INV1/payments" "$A" '{"amount":50,"method":3}' 201
[[ "$(field '.state')" == "paid" && "$(field '.balance == 0')" == "true" && "$(field '.payments | length')" == "2" ]] || { echo "FAIL: invoice should be paid: $BODY"; exit 1; }
call DELETE "/api/payments/$PAY1" "$A" "" 204
call GET "/api/invoices/$INV1" "$A" "" 200
[[ "$(field '.state')" == "partial" && "$(field '.paid == 50')" == "true" ]] || { echo "FAIL: deleting a payment didn't reopen the balance: $BODY"; exit 1; }
call POST "/api/projects/$JOB/invoices" "$A" "{\"title\":\"Progress 1\",\"issueDate\":\"$PAST_ISSUE\",\"dueDate\":\"$PAST_DUE\",\"lines\":[{\"description\":\"Rough-in\",\"amount\":100}]}" 201
INV2="$(field .id)"
[[ "$(field '.number')" == "2" ]] || { echo "FAIL: second invoice number wrong"; exit 1; }
call PUT "/api/invoices/$INV2/status" "$A" '{"status":1}' 200
[[ "$(field '.state')" == "overdue" ]] || { echo "FAIL: past-due invoice should be overdue: $BODY"; exit 1; }
call DELETE "/api/invoices/$INV2" "$A" "" 409
call GET "/api/projects/$JOB/billing" "$A" "" 200
[[ "$(field '.overdueCount == 1 and .invoiced == 300')" == "true" ]] || { echo "FAIL: overdue count wrong: $BODY"; exit 1; }
call PUT "/api/invoices/$INV2/status" "$A" '{"status":2}' 200
[[ "$(field '.state')" == "void" ]] || { echo "FAIL: invoice should be void: $BODY"; exit 1; }
call POST "/api/invoices/$INV2/payments" "$A" '{"amount":10,"method":1}' 409
call PUT "/api/invoices/$INV2" "$A" '{"title":"Change","lines":[{"description":"X","amount":5}]}' 409
call GET "/api/projects/$JOB/billing" "$A" "" 200
[[ "$(field '.invoiced == 200 and .overdueCount == 0')" == "true" ]] || { echo "FAIL: void invoice still counted: $BODY"; exit 1; }
call DELETE "/api/invoices/$INV2" "$A" "" 204
call GET "/api/projects/$JOB/invoices" "$A" "" 200
[[ "$(field 'length')" == "1" ]] || { echo "FAIL: invoice list wrong"; exit 1; }
call GET "/api/projects/$JOB/invoices" "$O" "" 200
call GET "/api/projects/$JOB/invoices" "$F" "" 403
call GET "/api/projects/$JOB/billing" "$F" "" 403
call POST "/api/invoices/$INV1/payments" "$F" '{"amount":1,"method":2}' 403
call GET "/api/projects/$JOB/billing" "$B" "" 404
call GET "/api/projects/$JOB/invoices" "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's invoices"; exit 1; }
call GET "/api/invoices/$INV1" "$B" "" 404
call POST "/api/invoices/$INV1/payments" "$B" '{"amount":1,"method":2}' 404
call POST "/api/projects/$JOB/invoices" "$B" '{"title":"X","lines":[{"description":"X","amount":5}]}' 404
call GET "/api/invoices/$INV1" "$A" "" 200
PAY2="$(field '.payments[0].id')"
call DELETE "/api/payments/$PAY2" "$B" "" 404

echo "== Recent activity"
call GET /api/activity "$A" "" 200
[[ "$(field 'length')" == "30" ]] || { echo "FAIL: activity should return 30 lines by default: $(field length)"; exit 1; }
[[ "$(field '.[0].text')" == "deleted invoice #2 · Progress 1" && "$(field '.[0].userName')" == "Ana" && "$(field '.[0].jobName')" == "#5225 Kitchen + pantry remodel" ]] || { echo "FAIL: newest activity line wrong: $(field '.[0]')"; exit 1; }
OLDEST="$(field '.[29].createdAt')"
FIRSTPAGE="$(field 'map(.id)')"
call GET "/api/activity?before=$OLDEST&limit=100" "$A" "" 200
[[ "$(echo "$BODY" | jq -r --argjson first "$FIRSTPAGE" 'length > 0 and all(.[]; .id as $i | $first | index($i) == null)')" == "true" ]] || { echo "FAIL: the older page repeats lines from the first page: $BODY"; exit 1; }
[[ "$(field 'map(.text) | index("created the job") != null')" == "true" ]] || { echo "FAIL: job creation missing from activity"; exit 1; }
call GET "/api/activity?limit=100" "$A" "" 200
for t in "added client Maria Lopez" "changed the status to Active" "added 2 photos to the daily log for Tue, Dec 1" "checked off a to-do · Order cabinets and hardware" \
         "invited Frank to join as Field" "joined the team" "changed the job number from 1001 to 5225" "created estimate #1 · Kitchen remodel" \
         "marked estimate #1 approved" "copied estimate #1 to #3" "marked change order #1 approved" "recorded a \$150.00 payment on invoice #1"; do
  [[ "$(echo "$BODY" | jq -r --arg t "$t" 'map(.text) | index($t) != null')" == "true" ]] || { echo "FAIL: activity is missing: $t"; exit 1; }
done
PASS=$((PASS + 1)); echo "ok   activity lists jobs, logs, photos, to-dos, team, estimates and payments"
call GET "/api/activity?projectId=$JOB&limit=100" "$A" "" 200
[[ "$(echo "$BODY" | jq -r --arg j "$JOB" 'length > 0 and all(.[]; .projectId == $j)')" == "true" ]] || { echo "FAIL: job activity includes other jobs: $BODY"; exit 1; }
call GET "/api/activity?userId=$FID&limit=100" "$A" "" 200
[[ "$(echo "$BODY" | jq -r 'length > 0 and all(.[]; .userName == "Frank R")')" == "true" ]] || { echo "FAIL: activity by person wrong: $BODY"; exit 1; }
call GET "/api/activity?limit=100" "$F" "" 200
[[ "$(field 'length > 0 and all(.[]; .officeOnly == false)')" == "true" ]] || { echo "FAIL: field crew can see estimate or invoice activity"; exit 1; }
call GET /api/activity "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's activity: $BODY"; exit 1; }
call GET "/api/activity?before=not-a-date" "$A" "" 400
call GET /api/activity "" "" 401

echo "== QuickBooks export"
# A sent invoice with a discount line (QuickBooks can't import negative lines,
# so it becomes one line with the total) and a draft (drafts aren't exported).
call POST "/api/projects/$JOB/invoices" "$A" "{\"title\":\"Progress 2\",\"issueDate\":\"$DAY0\",\"lines\":[{\"description\":\"Cabinets\",\"amount\":300},{\"description\":\"Discount\",\"amount\":-20}]}" 201
QINV="$(field .id)"
QNUM="$(field .number)"
call PUT "/api/invoices/$QINV/status" "$A" '{"status":1}' 200
call POST "/api/projects/$JOB/invoices" "$A" "{\"title\":\"Draft only\",\"issueDate\":\"$DAY0\",\"lines\":[{\"description\":\"Not sent\",\"amount\":5}]}" 201
QDRAFT="$(field .id)"
QBFROM="$(date -u -d '-30 days' +%F)"
QBTO="$(date -u -d '+2 days' +%F)"
US_DAY0="$(date -u -d "$DAY0" +%m/%d/%Y)"
US_DUE="$(date -u -d "$DUE" +%m/%d/%Y)"
nobom() { sed '1s/^\xEF\xBB\xBF//' /tmp/smoke_file | tr -d '\r'; }
getfile "/api/quickbooks/invoices?from=$QBFROM&to=$QBTO" "$A" 200
[[ "$CTYPE" == text/csv* ]] || { echo "FAIL: QuickBooks invoices should be a CSV: $CTYPE"; exit 1; }
cat > /tmp/qb_expected <<QB
InvoiceNo,Customer,InvoiceDate,DueDate,Memo,ItemDescription,ItemAmount
1,Maria Lopez-Garcia,$US_DAY0,$US_DUE,#5225 Kitchen + pantry remodel · Deposit,Deposit 30% of contract,144.00
1,Maria Lopez-Garcia,$US_DAY0,$US_DUE,#5225 Kitchen + pantry remodel · Deposit,Permit fee,56.00
$QNUM,Maria Lopez-Garcia,$US_DAY0,$US_DAY0,#5225 Kitchen + pantry remodel · Progress 2,Progress 2: Cabinets \$300.00; Discount -\$20.00,280.00
QB
diff <(nobom) /tmp/qb_expected || { echo "FAIL: QuickBooks invoices file wrong (above: what came, then what was expected)"; exit 1; }
PASS=$((PASS + 1)); echo "ok   QuickBooks invoices: sent ones only, one row per line, discounts folded in"
getfile "/api/quickbooks/customers" "$A" 200
diff <(nobom) <(printf 'Name,Email,Phone\nMaria Lopez-Garcia,maria@example.com,\n') || { echo "FAIL: QuickBooks customers file wrong"; exit 1; }
getfile "/api/quickbooks/payments?from=$QBFROM&to=$QBTO" "$A" 200
[[ "$(nobom | head -1)" == "Date,Customer,Invoice number,Amount,Method,Reference,Recorded by" && "$(nobom | wc -l)" == "2" ]] \
  && nobom | grep -Eq '^[0-9]{2}/[0-9]{2}/[0-9]{4},Maria Lopez-Garcia,1,50\.00,Zelle,,Ana$' || { echo "FAIL: QuickBooks payments file wrong:"; nobom; exit 1; }
PASS=$((PASS + 1)); echo "ok   QuickBooks customers and payments"
getfile "/api/quickbooks/invoices?from=2020-01-01&to=2020-01-31" "$A" 200
[[ "$(nobom | wc -l)" == "1" ]] || { echo "FAIL: no invoices in those days should give just the headings"; exit 1; }
call GET "/api/quickbooks/invoices?from=2026-12-10&to=2026-12-01" "$A" "" 400
call GET "/api/quickbooks/invoices?from=2025-01-01&to=2026-12-01" "$A" "" 400
getfile "/api/quickbooks/invoices" "$O" 200
getfile "/api/quickbooks/invoices" "$F" 403
getfile "/api/quickbooks/customers" "$F" 403
getfile "/api/quickbooks/invoices?from=$QBFROM&to=$QBTO" "$B" 200
[[ "$(nobom | wc -l)" == "1" ]] || { echo "FAIL: company B can export company A's invoices"; exit 1; }
getfile "/api/quickbooks/customers" "$B" 200
[[ "$(nobom | wc -l)" == "1" ]] || { echo "FAIL: company B can export company A's clients"; exit 1; }
call PUT "/api/invoices/$QINV/status" "$A" '{"status":2}' 200
call DELETE "/api/invoices/$QINV" "$A" "" 204
call DELETE "/api/invoices/$QDRAFT" "$A" "" 204

echo "== Schedule"
call POST "/api/projects/$JOB/schedule" "$A" "{\"title\":\"Framing\",\"startDate\":\"2026-12-07\",\"endDate\":\"2026-12-11\",\"assigneeIds\":[\"$FID\",\"$FID\"],\"notes\":\"Walls and roof\"}" 201
SCH="$(field .id)"
[[ "$(field '.assigneeIds | length')" == "1" && "$(field .done)" == "false" && "$(field .notes)" == "Walls and roof" ]] || { echo "FAIL: schedule item wrong: $BODY"; exit 1; }
call POST "/api/projects/$JOB/schedule" "$O" '{"title":"Rough inspection","startDate":"2026-12-14"}' 201
SCH2="$(field .id)"
[[ "$(field .endDate)" == "2026-12-14" ]] || { echo "FAIL: a one-day item should end the day it starts: $BODY"; exit 1; }
call POST "/api/projects/$JOB/schedule" "$A" '{"title":"","startDate":"2026-12-14"}' 400
call POST "/api/projects/$JOB/schedule" "$A" '{"title":"No date"}' 400
call POST "/api/projects/$JOB/schedule" "$A" '{"title":"Backwards","startDate":"2026-12-14","endDate":"2026-12-10"}' 400
call POST "/api/projects/$JOB/schedule" "$A" "{\"title\":\"Wrong team\",\"startDate\":\"2026-12-14\",\"assigneeIds\":[\"$BID\"]}" 400
call POST "/api/projects/$JOB/schedule" "$F" '{"title":"Field plan","startDate":"2026-12-14"}' 403
call GET "/api/projects/$JOB/schedule" "$F" "" 200
[[ "$(field 'length')" == "2" && "$(field '.[0].title')" == "Framing" ]] || { echo "FAIL: job schedule wrong: $BODY"; exit 1; }
call PUT "/api/schedule/$SCH" "$A" "{\"title\":\"Framing\",\"startDate\":\"2026-12-08\",\"endDate\":\"2026-12-12\",\"assigneeIds\":[\"$FID\"]}" 200
[[ "$(field .startDate)" == "2026-12-08" && "$(field .notes)" == "null" ]] || { echo "FAIL: schedule edit not saved: $BODY"; exit 1; }
call PUT "/api/schedule/$SCH" "$F" '{"title":"Changed","startDate":"2026-12-08"}' 403
call DELETE "/api/schedule/$SCH" "$F" "" 403
call POST "/api/schedule/$SCH/toggle" "$F" "" 200
[[ "$(field .done)" == "true" ]] || { echo "FAIL: field crew should be able to check off schedule items: $BODY"; exit 1; }
call GET "/api/schedule?from=2026-12-07&to=2026-12-13" "$A" "" 200
[[ "$(field '.items | length')" == "1" && "$(field '.items[0].title')" == "Framing" && "$(field '.workDays == [1,2,3,4,5]')" == "true" ]] || { echo "FAIL: agenda wrong: $BODY"; exit 1; }
call GET "/api/schedule?from=2026-12-07&to=2026-12-20&userId=$FID" "$A" "" 200
[[ "$(field '.items | length')" == "1" ]] || { echo "FAIL: agenda for one person wrong: $BODY"; exit 1; }
call GET "/api/schedule?from=2026-12-07&to=2026-12-20" "$F" "" 200
[[ "$(field '.items | length')" == "2" ]] || { echo "FAIL: field crew should see the whole schedule: $BODY"; exit 1; }
call GET /api/schedule "$A" "" 200
[[ "$(date -d "$(field .from)" +%u)" == "1" && "$(date -d "$(field .to)" +%u)" == "7" ]] || { echo "FAIL: the default agenda should be Monday to Sunday: $BODY"; exit 1; }
call GET "/api/schedule?from=2026-12-07&to=2027-03-01" "$A" "" 400
call GET "/api/schedule?from=2026-12-14&to=2026-12-07" "$A" "" 400
call GET "/api/schedule?from=2026-12-07&to=2026-12-20" "$B" "" 200
[[ "$(field '.items | length')" == "0" ]] || { echo "FAIL: company B can see company A's schedule"; exit 1; }
call GET "/api/projects/$JOB/schedule" "$B" "" 404
call POST "/api/projects/$JOB/schedule" "$B" '{"title":"X","startDate":"2026-12-14"}' 404
call PUT "/api/schedule/$SCH" "$B" '{"title":"Hacked","startDate":"2026-12-08"}' 404
call POST "/api/schedule/$SCH/toggle" "$B" "" 404
call DELETE "/api/schedule/$SCH" "$B" "" 404

echo "== Work calendar"
call GET /api/work-calendar "$F" "" 200
[[ "$(field '.workDays == [1,2,3,4,5] and (.nonWorkdays | length) == 0')" == "true" ]] || { echo "FAIL: new companies should work Monday to Friday: $BODY"; exit 1; }
call PUT /api/work-calendar "$O" '{"workDays":[6,1,2,3,4,5],"nonWorkdays":[{"date":"2026-12-25","name":"Christmas"},{"date":"2027-01-01"}]}' 200
[[ "$(field '.workDays == [1,2,3,4,5,6] and (.nonWorkdays | length) == 2')" == "true" && "$(field '.nonWorkdays[1].name')" == "Day off" ]] || { echo "FAIL: work calendar not saved: $BODY"; exit 1; }
call PUT /api/work-calendar "$A" '{"workDays":[]}' 400
call PUT /api/work-calendar "$A" '{"workDays":[7]}' 400
call PUT /api/work-calendar "$A" '{"workDays":[1],"nonWorkdays":[{"date":"2026-12-25"},{"date":"2026-12-25"}]}' 400
call PUT /api/work-calendar "$F" '{"workDays":[1,2,3]}' 403
call GET "/api/schedule?from=2026-12-21&to=2026-12-27" "$F" "" 200
[[ "$(field '.nonWorkdays | length')" == "1" && "$(field '.nonWorkdays[0].name')" == "Christmas" && "$(field '.workDays | index(6) != null')" == "true" ]] || { echo "FAIL: agenda should show days off: $BODY"; exit 1; }
call GET /api/work-calendar "$B" "" 200
[[ "$(field '.workDays == [1,2,3,4,5] and (.nonWorkdays | length) == 0')" == "true" ]] || { echo "FAIL: company B sees company A's work calendar: $BODY"; exit 1; }
call GET "/api/activity?limit=20" "$A" "" 200
for t in "scheduled Framing for Mon, Dec 7 to Fri, Dec 11" "moved Framing to Tue, Dec 8 to Sat, Dec 12" "finished Framing" "updated the work calendar"; do
  [[ "$(echo "$BODY" | jq -r --arg t "$t" 'map(.text) | index($t) != null')" == "true" ]] || { echo "FAIL: activity is missing: $t"; exit 1; }
done
PASS=$((PASS + 1)); echo "ok   schedule changes show in the activity"

echo "== Time clock"
call GET /api/time/current "$F" "" 200
[[ "$(field .entry)" == "null" ]] || { echo "FAIL: nobody should be on the clock yet: $BODY"; exit 1; }
call POST /api/time/clock-in "$F" '{}' 400
call POST /api/time/clock-in "$F" '{"projectId":"00000000-0000-0000-0000-000000000001"}' 400
call POST /api/time/clock-in "$F" "{\"projectId\":\"$JOB\",\"notes\":\"Framing\"}" 200
FT1="$(field .id)"
[[ "$(field .jobName)" == "#5225 Kitchen + pantry remodel" && "$(field .userName)" == "Frank R" && "$(field .clockOut)" == "null" && "$(field .minutes)" == "null" ]] || { echo "FAIL: clock-in wrong: $BODY"; exit 1; }
call POST /api/time/clock-in "$F" "{\"projectId\":\"$JOB\"}" 409
call GET /api/time/current "$F" "" 200
[[ "$(field .entry.id)" == "$FT1" ]] || { echo "FAIL: current entry wrong: $BODY"; exit 1; }
call GET /api/time/now "$O" "" 200
[[ "$(field 'length')" == "1" && "$(field '.[0].userName')" == "Frank R" ]] || { echo "FAIL: who's on the clock wrong: $BODY"; exit 1; }
call GET /api/time/now "$F" "" 403
call POST /api/projects "$A" "{\"name\":\"Garage ADU\",\"crewIds\":[\"$FID\"]}" 201
JOB2="$(field .id)"
call POST /api/time/switch "$F" "{\"projectId\":\"$JOB\"}" 400
call POST /api/time/switch "$F" "{\"projectId\":\"$JOB2\"}" 200
FT2="$(field .id)"
[[ "$(field .jobName)" == "#5226 Garage ADU" && "$(field .clockOut)" == "null" ]] || { echo "FAIL: switching jobs wrong: $BODY"; exit 1; }
call GET /api/time "$F" "" 200
[[ "$(echo "$BODY" | jq -r --arg a "$FT1" --arg b "$FT2" '([.entries[] | select(.id == $a and .clockOut != null)] | length == 1) and ([.entries[] | select(.id == $b and .clockOut == null)] | length == 1) and .people[0].onTheClock')" == "true" ]] || { echo "FAIL: switching should close the first job's time: $BODY"; exit 1; }
call POST /api/time/clock-out "$F" '{"breakMinutes":-5}' 400
call POST /api/time/clock-out "$F" '{"breakMinutes":600}' 400
call POST /api/time/clock-out "$F" '{"notes":"Done for the day"}' 200
[[ "$(field .clockOut)" != "null" && "$(field .minutes)" == "0" && "$(field .notes)" == "Done for the day" ]] || { echo "FAIL: clock-out wrong: $BODY"; exit 1; }
call POST /api/time/clock-out "$F" '{}' 409
: > /tmp/smoke_parallel
for n in 1 2 3 4; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/time/clock-in" -H "Content-Type: application/json" -H "Authorization: Bearer $O" \
    -d "{\"projectId\":\"$JOB\"}" >> /tmp/smoke_parallel &
done
wait
[[ "$(grep -c '^200$' /tmp/smoke_parallel)" == "1" && "$(grep -c '^409$' /tmp/smoke_parallel)" == "3" ]] || { echo "FAIL: four quick clock-ins should give one entry: $(tr '\n' ' ' < /tmp/smoke_parallel)"; exit 1; }
PASS=$((PASS + 1)); echo "ok   4 clock-ins at once -> one on the clock"
call POST /api/time/clock-out "$O" '{}' 200

# A week of hand-entered time (Pacific, no time zone) for Frank, California overtime rules:
# Mon 10 h (2 OT), Tue 13 h (4 OT, 1 double), Wed-Fri 8 h, Sat 4 h (past 40 regular, so OT).
add_time() { call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"$1\",\"clockOut\":\"$2\",\"breakMinutes\":$3${4:-}}" 201; }
add_time 2026-11-02T07:00:00 2026-11-02T17:30:00 30 ',"notes":"=SUM(A1)"'
TMON="$(field .id)"
[[ "$(field .minutes)" == "600" && "$(field .day)" == "2026-11-02" && "$(field .editedBy)" == "Olivia" && "$(field .clockIn)" == "2026-11-02T15:00:00Z" ]] || { echo "FAIL: hand-entered time wrong: $BODY"; exit 1; }
add_time 2026-11-03T06:00:00 2026-11-03T19:00:00 0
add_time 2026-11-04T07:00:00 2026-11-04T15:30:00 30
add_time 2026-11-05T07:00:00 2026-11-05T15:30:00 30
add_time 2026-11-06T07:00:00 2026-11-06T15:30:00 30
add_time 2026-11-07T15:00:00Z 2026-11-07T19:00:00Z 0
TSAT="$(field .id)"
[[ "$(field .day)" == "2026-11-07" && "$(field .minutes)" == "240" ]] || { echo "FAIL: time sent in UTC should land on the Pacific day: $BODY"; exit 1; }
call POST /api/time "$A" "{\"userId\":\"$AID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-02T08:00:00\",\"clockOut\":\"2026-11-02T12:00:00\"}" 201
call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-02T12:00:00\",\"clockOut\":\"2026-11-02T13:00:00\"}" 400
[[ "$(field .error)" == "This overlaps Frank R's time on Mon, Nov 2"* ]] || { echo "FAIL: overlap message wrong: $BODY"; exit 1; }
call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-09T08:00:00\"}" 400
call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-09T08:00:00\",\"clockOut\":\"2026-11-09T07:00:00\"}" 400
call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-09T08:00:00\",\"clockOut\":\"2026-11-10T09:00:00\"}" 400
call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2099-01-01T08:00:00\",\"clockOut\":\"2099-01-01T09:00:00\"}" 400
call POST /api/time "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-09T08:00:00\",\"clockOut\":\"2026-11-09T09:00:00\",\"breakMinutes\":90}" 400
call POST /api/time "$O" "{\"userId\":\"$BID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-09T08:00:00\",\"clockOut\":\"2026-11-09T09:00:00\"}" 400
call POST /api/time "$O" "{\"userId\":\"$FID\",\"clockIn\":\"2026-11-09T08:00:00\",\"clockOut\":\"2026-11-09T09:00:00\"}" 400
call POST /api/time "$F" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-09T08:00:00\",\"clockOut\":\"2026-11-09T09:00:00\"}" 403
call GET "/api/time?from=2026-11-02&to=2026-11-08&userId=$FID" "$O" "" 200
[[ "$(field '.entries | length')" == "6" && "$(field '.people | length')" == "1" ]] || { echo "FAIL: one person's week wrong: $BODY"; exit 1; }
[[ "$(field '.people[0] | [.minutes, .regular, .overtime, .doubleTime, .approved] == [3060, 2400, 600, 60, 0]')" == "true" ]] || { echo "FAIL: overtime math wrong: $(field .people)"; exit 1; }
call GET "/api/time?from=2026-11-02&to=2026-11-08" "$O" "" 200
[[ "$(field '.people | length')" == "2" && "$(field '.jobs | length')" == "1" && "$(field '.jobs[0].minutes')" == "3300" ]] || { echo "FAIL: the company's week wrong: $BODY"; exit 1; }
call GET "/api/time?from=2026-11-02&to=2026-11-08&userId=$AID" "$F" "" 200
[[ "$(echo "$BODY" | jq -r --arg f "$FID" '(.entries | length) == 6 and all(.entries[]; .userId == $f)')" == "true" ]] || { echo "FAIL: field crew should see only their own time: $BODY"; exit 1; }
call GET "/api/time?from=2026-11-08&to=2026-11-02" "$O" "" 400
call GET "/api/time?from=2026-11-01&to=2027-01-15" "$O" "" 400
call PUT "/api/time/$TSAT" "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-07T07:00:00\",\"clockOut\":\"2026-11-07T12:00:00\"}" 200
[[ "$(field .minutes)" == "300" ]] || { echo "FAIL: time edit not saved: $BODY"; exit 1; }
call PUT "/api/time/$TSAT" "$F" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-07T07:00:00\",\"clockOut\":\"2026-11-07T13:00:00\"}" 403
call GET "/api/time?from=2026-11-02&to=2026-11-08&userId=$FID" "$O" "" 200
WEEK="$(field '[.entries[].id]')"
call POST /api/time/approve "$O" "{\"entryIds\":$WEEK}" 200
[[ "$(field 'all(.[]; .approved and .approvedBy == "Olivia")')" == "true" ]] || { echo "FAIL: approving didn't approve: $BODY"; exit 1; }
call PUT "/api/time/$TSAT" "$O" "{\"userId\":\"$FID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-07T07:00:00\",\"clockOut\":\"2026-11-07T13:00:00\"}" 409
call DELETE "/api/time/$TSAT" "$O" "" 409
call POST /api/time/approve "$F" "{\"entryIds\":$WEEK}" 403
call POST /api/time/approve "$O" '{"entryIds":[]}' 400
call POST /api/time/approve "$O" "{\"entryIds\":[\"$TSAT\"],\"approved\":false}" 200
call DELETE "/api/time/$TSAT" "$O" "" 204
call GET "/api/time?from=2026-11-02&to=2026-11-08&userId=$FID" "$O" "" 200
[[ "$(field '.entries | length')" == "5" && "$(field '.people[0].approved')" == "2820" ]] || { echo "FAIL: approved total wrong after unapproving and deleting: $BODY"; exit 1; }
getfile "/api/time/export?from=2026-11-02&to=2026-11-08" "$O" 200
[[ "$CTYPE" == text/csv* ]] && grep -q "Date,Person,Job number,Job,Clock in" /tmp/smoke_file && grep -q "Frank R" /tmp/smoke_file && grep -q "'=SUM(A1)" /tmp/smoke_file \
  && grep -q "^Frank R,47.00,40.00,6.00,1.00,47.00" /tmp/smoke_file || { echo "FAIL: timesheet download wrong:"; cat /tmp/smoke_file; exit 1; }
PASS=$((PASS + 1)); echo "ok   timesheet download"
getfile "/api/time/export" "$F" 403
call POST /api/time/clock-in "$F" "{\"projectId\":\"$JOB\"}" 200
FT3="$(field .id)"
call POST /api/time/approve "$O" "{\"entryIds\":[\"$FT3\"]}" 400
call GET /api/time/now "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B sees company A's clock"; exit 1; }
call GET "/api/time?from=2026-11-02&to=2026-11-08&userId=$FID" "$B" "" 200
[[ "$(field '.entries | length')" == "0" ]] || { echo "FAIL: company B sees company A's time"; exit 1; }
call POST /api/time/clock-in "$B" "{\"projectId\":\"$JOB\"}" 400
call PUT "/api/time/$TMON" "$B" "{\"userId\":\"$BID\",\"projectId\":\"$JOB\",\"clockIn\":\"2026-11-02T07:00:00\",\"clockOut\":\"2026-11-02T08:00:00\"}" 404
call DELETE "/api/time/$TMON" "$B" "" 404
call POST /api/time/approve "$B" "{\"entryIds\":[\"$TMON\"],\"approved\":false}" 404
call DELETE "/api/projects/$JOB2" "$A" "" 204
call GET /api/time "$O" "" 200
[[ "$(echo "$BODY" | jq -r --arg t "$FT2" '.entries[] | select(.id == $t) | [.projectId, .jobName] == [null, "#5226 Garage ADU"]')" == "true" ]] || { echo "FAIL: time should outlive its deleted job: $BODY"; exit 1; }
call GET "/api/activity?limit=60" "$A" "" 200
for t in "clocked in" "switched to this job from #5225 Kitchen + pantry remodel" "clocked out (0 min)" "added 10 h for Frank R on Mon, Nov 2" "changed Frank R's time on Sat, Nov 7" "approved 52 h of Frank R's time" "deleted Frank R's time on Sat, Nov 7"; do
  [[ "$(echo "$BODY" | jq -r --arg t "$t" 'map(.text) | index($t) != null')" == "true" ]] || { echo "FAIL: activity is missing: $t"; exit 1; }
done
call GET "/api/activity?limit=100" "$F" "" 200
[[ "$(field 'map(select(.kind == "time")) | length')" == "0" ]] || { echo "FAIL: field crew shouldn't see time clock lines: $BODY"; exit 1; }
PASS=$((PASS + 1)); echo "ok   time clock changes show in the activity, for the office only"

echo "-- Clocking in and out with the time it happened (saved on a phone without signal, sent later)"
call POST /api/projects "$A" '{"name":"Fence repair","number":2001}' 201
FENCE="$(field .id)"
ago() { date -u -d "-$1 minutes" +%FT%T.000Z; }
IN_AT="$(ago 90)"
call POST /api/time/clock-in "$A" "{\"projectId\":\"$JOB\",\"at\":\"$IN_AT\"}" 200
[[ "$(field .clockIn)" == "${IN_AT%.000Z}Z" ]] || { echo "FAIL: clock-in should keep the time it happened: $BODY"; exit 1; }
call POST /api/time/clock-out "$A" "{\"at\":\"$(ago 100)\"}" 400
call POST /api/time/clock-out "$A" "{\"at\":\"$(date -u -d '+1 hour' +%FT%TZ)\"}" 400
call POST /api/time/switch "$A" "{\"projectId\":\"$FENCE\",\"at\":\"$(ago 95)\"}" 400
call POST /api/time/switch "$A" "{\"projectId\":\"$FENCE\",\"at\":\"$(ago 60)\"}" 200
[[ "$(field .jobName)" == "#2001 Fence repair" && "$(field .clockOut)" == "null" ]] || { echo "FAIL: switching late wrong: $BODY"; exit 1; }
call POST /api/time/clock-out "$A" "{\"breakMinutes\":10,\"at\":\"$(ago 30)\"}" 200
[[ "$(field .minutes)" == "20" ]] || { echo "FAIL: a late clock-out should count from the time it happened: $BODY"; exit 1; }
call POST /api/time/clock-in "$A" "{\"projectId\":\"$JOB\",\"at\":\"$(ago 45)\"}" 400
[[ "$(field .error)" == "That's before your last clock-out."* ]] || { echo "FAIL: overlapping late clock-in message wrong: $BODY"; exit 1; }
call POST /api/time/clock-in "$A" "{\"projectId\":\"$JOB\",\"at\":\"$(date -u -d '-5 days' +%FT%TZ)\"}" 400
call POST /api/time/clock-in "$A" "{\"projectId\":\"$JOB\",\"at\":\"$(ago 20)\"}" 200
call POST /api/time/clock-out "$A" '{}' 200
call GET /api/time/now "$A" "" 200
[[ "$(echo "$BODY" | jq --arg a "$AID" '[.[] | select(.userId == $a)] | length')" == "0" ]] || { echo "FAIL: Ana should be off the clock: $BODY"; exit 1; }

echo "-- Location at clock in and out"
NEAR='{"latitude":32.677,"longitude":-117.1009,"accuracy":8.4}'      # about 33 m from the Fence repair pin
FAR='{"latitude":32.7157,"longitude":-117.1611,"accuracy":20}'      # downtown, about 7 km away
# Off by default: a location sent anyway is thrown away.
call GET /api/me "$A" "" 200
[[ "$(field .clockLocation)" == "false" && "$(field .locationNoticeAt)" == "null" ]] || { echo "FAIL: location should be off by default: $BODY"; exit 1; }
call POST /api/time/clock-in "$A" "{\"projectId\":\"$FENCE\",\"location\":$NEAR}" 200
[[ "$(field .inLatitude)" == "null" && "$(field .inLocationMissing)" == "null" ]] || { echo "FAIL: location was saved while it's off: $BODY"; exit 1; }
call POST /api/time/clock-out "$A" "{\"location\":$NEAR}" 200
[[ "$(field .outLatitude)" == "null" ]] || { echo "FAIL: location was saved while it's off: $BODY"; exit 1; }
# Only the owner turns it on.
call PUT /api/clock-location "$O" '{"on":true}' 403
call PUT /api/clock-location "$F" '{"on":true}' 403
call PUT /api/clock-location "$A" '{"on":true}' 200
[[ "$(field .clockLocation)" == "true" ]] || { echo "FAIL: location didn't turn on: $BODY"; exit 1; }
call GET /api/me "$F" "" 200
[[ "$(field .clockLocation)" == "true" && "$(field .locationNoticeAt)" == "null" ]] || { echo "FAIL: crew should see location is on: $BODY"; exit 1; }
call POST /api/me/location-notice "$F" "" 200
NOTICED="$(field .locationNoticeAt)"
[[ "$NOTICED" != "null" ]] || { echo "FAIL: the notice wasn't recorded: $BODY"; exit 1; }
call POST /api/me/location-notice "$F" "" 200
[[ "$(field .locationNoticeAt)" == "$NOTICED" ]] || { echo "FAIL: accepting the notice again should keep the first time: $BODY"; exit 1; }
# The job site pin: owner and office only, checked.
call PUT "/api/projects/$FENCE/site" "$F" '{"latitude":32.6767,"longitude":-117.1009}' 404
call PUT "/api/projects/$JOB/site" "$F" '{"latitude":32.6767,"longitude":-117.1009}' 403
call PUT "/api/projects/$FENCE/site" "$B" '{"latitude":32.6767,"longitude":-117.1009}' 404
call PUT "/api/projects/$FENCE/site" "$O" '{"latitude":95,"longitude":0}' 400
call PUT "/api/projects/$FENCE/site" "$O" '{"latitude":32.6767}' 400
call PUT "/api/projects/$FENCE/site" "$O" '{"latitude":32.6767,"longitude":-117.1009}' 200
[[ "$(field '[.siteLatitude, .siteLongitude] == [32.6767, -117.1009]')" == "true" ]] || { echo "FAIL: job site pin not saved: $BODY"; exit 1; }
# Bad locations are refused.
call POST /api/time/clock-in "$A" "{\"projectId\":\"$FENCE\",\"location\":{\"latitude\":91,\"longitude\":0}}" 400
call POST /api/time/clock-in "$A" "{\"projectId\":\"$FENCE\",\"location\":{\"latitude\":32.6}}" 400
call POST /api/time/clock-in "$A" "{\"projectId\":\"$FENCE\",\"location\":{\"missing\":\"asleep\"}}" 400
# Clock in near the job, switch to another job from far away, clock out with location turned down.
call POST /api/time/clock-in "$A" "{\"projectId\":\"$FENCE\",\"location\":$NEAR}" 200
LT1="$(field .id)"
[[ "$(field '[.inLatitude, .inLongitude, .inAccuracy, .inDistance] == [32.677, -117.1009, 8, 33]')" == "true" ]] || { echo "FAIL: clock-in location wrong: $BODY"; exit 1; }
call POST /api/time/switch "$A" "{\"projectId\":\"$JOB\",\"location\":$FAR}" 200
LT2="$(field .id)"
[[ "$(field '[.inLatitude, .inDistance] == [32.7157, null]')" == "true" ]] || { echo "FAIL: a job without a pin should have no distance: $BODY"; exit 1; }
call POST /api/time/clock-out "$A" '{"location":{"missing":"denied"}}' 200
[[ "$(field '[.outLatitude, .outLocationMissing] == [null, "denied"]')" == "true" ]] || { echo "FAIL: a turned-down location should say so: $BODY"; exit 1; }
call GET "/api/time?userId=$AID" "$O" "" 200
[[ "$(echo "$BODY" | jq --arg a "$LT1" '.entries[] | select(.id == $a) | .outDistance > 6000 and .outDistance < 8000 and .outLatitude == 32.7157')" == "true" ]] || { echo "FAIL: switching should record leaving the first job from far away: $BODY"; exit 1; }
getfile "/api/time/export?userId=$AID" "$O" 200
grep -q "Notes,Clock-in location,Clock-out location" /tmp/smoke_file && grep -q "32.677000, -117.100900 (33 m from the job)" /tmp/smoke_file \
  && grep -q "No location (denied)" /tmp/smoke_file || { echo "FAIL: timesheet download should have the locations:"; cat /tmp/smoke_file; exit 1; }
PASS=$((PASS + 1)); echo "ok   location at clock in and out, distance from the job, in the timesheet download"
# Turned off again, locations are thrown away again.
call PUT /api/clock-location "$A" '{"on":false}' 200
call POST /api/time/clock-in "$A" "{\"projectId\":\"$FENCE\",\"location\":$NEAR}" 200
[[ "$(field .inLatitude)" == "null" ]] || { echo "FAIL: location was saved after it was turned off: $BODY"; exit 1; }
call POST /api/time/clock-out "$A" '{}' 200
call PUT "/api/projects/$FENCE/site" "$O" '{}' 200
[[ "$(field .siteLatitude)" == "null" ]] || { echo "FAIL: job site pin not removed: $BODY"; exit 1; }
call GET "/api/activity?limit=20" "$A" "" 200
for t in "turned on location at clock in and out" "set the job site pin" "turned off location at clock in and out" "removed the job site pin"; do
  [[ "$(echo "$BODY" | jq -r --arg t "$t" 'map(.text) | index($t) != null')" == "true" ]] || { echo "FAIL: activity is missing: $t"; exit 1; }
done

echo "== Job photos and folders"
# upload_to PATH TOKEN EXPECTED_STATUS FOLDER FILE... : a job photo upload into a folder
upload_to() {
  local path="$1" token="$2" expected="$3" folder="$4"; shift 4
  local args=(-s -o /tmp/smoke_body -w "%{http_code}" -X POST "$API$path" -H "Authorization: Bearer $token" --form-string "folder=$folder")
  for f in "$@"; do args+=(-F "photos=@$f"); done
  local status
  status="$(curl "${args[@]}")"
  BODY="$(cat /tmp/smoke_body)"
  [[ "$status" == "$expected" ]] || { echo "FAIL: POST $path (upload to $folder) returned $status, expected $expected"; echo "      body: $BODY"; exit 1; }
  PASS=$((PASS + 1)); echo "ok   POST $path (upload to $folder) -> $status"
}
# A job of its own, numbered below the others so the later job-number check still holds.
call POST /api/projects "$A" "{\"name\":\"Photo job\",\"number\":3002,\"crewIds\":[\"$FID\"]}" 201
PHJ="$(field .id)"
upload_to "/api/projects/$PHJ/photos" "$A" 201 "Walk" "$PNG" "$JPG"
[[ "$(field 'length')" == "2" && "$(field '[.[].folder] | unique | join(",")')" == "Walk" && "$(field '.[0].logId')" == "null" ]] || { echo "FAIL: upload to the Walk folder: $BODY"; exit 1; }
WALK1="$(field '.[0].id')"
upload_to "/api/projects/$PHJ/photos" "$A" 201 "walk" "$PNG"
[[ "$(field '.[0].folder')" == "Walk" ]] || { echo "FAIL: \"walk\" should go into the existing Walk folder: $BODY"; exit 1; }
upload "/api/projects/$PHJ/photos" "$A" 201 "$PNG"
LOOSE="$(field '.[0].id')"
[[ "$(field '.[0].folder')" == "null" ]] || { echo "FAIL: a photo uploaded without a folder should have none: $BODY"; exit 1; }
upload_to "/api/projects/$PHJ/photos" "$F" 201 "Demo" "$PNG"
FDEMO="$(field '.[0].id')"
upload_to "/api/projects/$PHJ/photos" "$A" 400 "Walk" "$FAKE"
upload_to "/api/projects/$PHJ/photos" "$A" 400 "$(printf 'a%.0s' {1..101})" "$PNG"
call POST "/api/projects/$PHJ/logs" "$A" '{"notes":"Walk with the owner"}' 201
PHLOG="$(field .id)"
upload "/api/logs/$PHLOG/photos" "$A" 201 "$PNG" "$JPG"
LP1="$(field '.[0].id')"
LP2="$(field '.[1].id')"
call GET "/api/projects/$PHJ/photos" "$A" "" 200
[[ "$(field 'length')" == "7" && "$(field '[.[] | select(.folder == "Walk")] | length')" == "3" ]] || { echo "FAIL: job photo list wrong: $BODY"; exit 1; }
call POST "/api/projects/$PHJ/photos/move" "$A" "{\"photoIds\":[\"$LP1\",\"$LOOSE\"],\"folder\":\"Walk\"}" 200
[[ "$(field 'length')" == "2" && "$(field '[.[].folder] | unique | .[0]')" == "Walk" ]] || { echo "FAIL: moving photos into Walk: $BODY"; exit 1; }
call POST "/api/projects/$PHJ/photos/move" "$F" "{\"photoIds\":[\"$WALK1\"],\"folder\":\"Demo\"}" 403
call POST "/api/projects/$PHJ/photos/move" "$F" "{\"photoIds\":[\"$FDEMO\"],\"folder\":null}" 200
[[ "$(field '.[0].folder')" == "null" ]] || { echo "FAIL: taking a photo out of its folder: $BODY"; exit 1; }
call POST "/api/projects/$PHJ/photos/move" "$A" '{"photoIds":[]}' 400
call POST "/api/projects/$PHJ/photos/move" "$A" '{"photoIds":["00000000-0000-0000-0000-000000000001"],"folder":"Walk"}' 404
call POST "/api/projects/$PHJ/photo-folders/rename" "$F" '{"from":"Walk","to":"Walkthrough"}' 403
call POST "/api/projects/$PHJ/photo-folders/rename" "$A" '{"from":"Walk","to":"Walkthrough"}' 200
[[ "$(field '.folder')" == "Walkthrough" && "$(field '.photos')" == "5" ]] || { echo "FAIL: renaming the Walk folder: $BODY"; exit 1; }
call POST "/api/projects/$PHJ/photo-folders/rename" "$A" '{"from":"Nope","to":"X"}' 404
# Deleting the daily log keeps its photo that's filed in a folder.
call DELETE "/api/logs/$PHLOG" "$A" "" 204
getfile "/api/photos/$LP1" "$A" 200
getfile "/api/photos/$LP2" "$A" 404
call GET "/api/projects/$PHJ/photos" "$A" "" 200
[[ "$(field 'length')" == "6" && "$(echo "$BODY" | jq -r --arg id "$LP1" '.[] | select(.id == $id) | (.logId == null and .folder == "Walkthrough")')" == "true" ]] || { echo "FAIL: a filed photo should outlive its daily log: $BODY"; exit 1; }
call GET "/api/activity?projectId=$PHJ&limit=20" "$A" "" 200
for t in "added 2 photos to the Walk folder" "moved 2 photos to the Walk folder" "renamed the Walk photo folder to Walkthrough"; do
  [[ "$(echo "$BODY" | jq --arg t "$t" '[.[].text] | index($t) != null')" == "true" ]] || { echo "FAIL: activity is missing \"$t\": $BODY"; exit 1; }
done
call GET "/api/projects/$PHJ/photos" "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's job photos"; exit 1; }
upload_to "/api/projects/$PHJ/photos" "$B" 404 "Walk" "$PNG"
call POST "/api/projects/$PHJ/photos/move" "$B" "{\"photoIds\":[\"$WALK1\"],\"folder\":\"Mine\"}" 404
getfile "/api/photos/$WALK1" "$B" 404
PASS=$((PASS + 1)); echo "ok   job photos: folders, moving, renaming, field crew limits, other companies"
call DELETE "/api/projects/$PHJ" "$A" "" 204
getfile "/api/photos/$WALK1" "$A" 404
getfile "/api/photos/$LP1" "$A" 404

echo "== Job files"
# files_up PATH TOKEN EXPECTED_STATUS CATEGORY CREW FILE... : sends files as the "files" form field
# (CATEGORY or CREW left empty are left out of the form)
files_up() {
  local path="$1" token="$2" expected="$3" category="$4" crew="$5"; shift 5
  local args=(-s -o /tmp/smoke_body -w "%{http_code}" -X POST "$API$path" -H "Authorization: Bearer $token")
  [[ -n "$category" ]] && args+=(--form-string "category=$category")
  [[ -n "$crew" ]] && args+=(--form-string "crewCanSee=$crew")
  for f in "$@"; do args+=(-F "files=@$f"); done
  local status
  status="$(curl "${args[@]}")"
  BODY="$(cat /tmp/smoke_body)"
  [[ "$status" == "$expected" ]] || { echo "FAIL: POST $path (files) returned $status, expected $expected"; echo "      body: $BODY"; exit 1; }
  PASS=$((PASS + 1)); echo "ok   POST $path (files $*) -> $status"
}
PLANS_PDF=/tmp/smoke_plans.pdf; CONTRACT_PDF=/tmp/smoke_contract.pdf; FAKE_PDF=/tmp/smoke_fake.pdf; PAGE=/tmp/smoke_page.html; SHEET=/tmp/smoke_order.xlsx
printf '%%PDF-1.4\n%% plans for the smoke test\n%%%%EOF\n' > "$PLANS_PDF"
printf '%%PDF-1.4\n%% signed contract\n%%%%EOF\n' > "$CONTRACT_PDF"
echo "not really a pdf" > "$FAKE_PDF"
echo "<script>alert(1)</script>" > "$PAGE"
printf 'PK\x03\x04 pretend spreadsheet' > "$SHEET"
# A job of its own with Frank on the crew (numbered below the others so the later job-number check still holds).
call POST /api/projects "$A" "{\"name\":\"Plans job\",\"number\":3005,\"crewIds\":[\"$FID\"]}" 201
FILEJOB="$(field .id)"
call GET "/api/projects/$FILEJOB/files" "$A" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: a new job should have no files: $BODY"; exit 1; }
files_up "/api/projects/$FILEJOB/files" "$A" 201 0 "" "$PLANS_PDF" "$SHEET"
[[ "$(field 'length')" == "2" && "$(field '.[0].fileName')" == "smoke_plans.pdf" && "$(field '.[0].contentType')" == "application/pdf" && "$(field '.[0].category')" == "0" && "$(field '.[0].crewCanSee')" == "true" && "$(field '.[0].storageKey')" == "null" ]] || { echo "FAIL: plans upload wrong: $BODY"; exit 1; }
[[ "$(field '.[1].contentType')" == "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" ]] || { echo "FAIL: spreadsheet type wrong: $BODY"; exit 1; }
PLANS="$(field '.[0].id')"; ORDER="$(field '.[1].id')"
files_up "/api/projects/$FILEJOB/files" "$O" 201 2 "" "$CONTRACT_PDF"
[[ "$(field '.[0].crewCanSee')" == "false" ]] || { echo "FAIL: contracts should start as office only: $BODY"; exit 1; }
CONTRACT="$(field '.[0].id')"
files_up "/api/projects/$FILEJOB/files" "$A" 201 2 true "$CONTRACT_PDF"
[[ "$(field '.[0].crewCanSee')" == "true" ]] || { echo "FAIL: the office can share a contract with the crew: $BODY"; exit 1; }
call DELETE "/api/files/$(field '.[0].id')" "$A" "" 204
files_up "/api/projects/$FILEJOB/files" "$A" 400 0 "" "$FAKE_PDF"
[[ "$(field .error)" == *"isn't a file type BuildFree keeps"* ]] || { echo "FAIL: a fake PDF should be refused: $BODY"; exit 1; }
files_up "/api/projects/$FILEJOB/files" "$A" 400 0 "" "$PAGE"
files_up "/api/projects/$FILEJOB/files" "$A" 400 9 "" "$PLANS_PDF"
files_up "/api/projects/$FILEJOB/files" "$A" 400 0 maybe "$PLANS_PDF"
files_up "/api/projects/$FILEJOB/files" "$A" 400 0 ""
files_up "/api/projects/$FILEJOB/files" "$F" 403 0 "" "$PLANS_PDF"
getfile "/api/files/$PLANS" "$A" 200
[[ "$CTYPE" == "application/pdf" ]] && cmp -s /tmp/smoke_file "$PLANS_PDF" || { echo "FAIL: the downloaded file should match the upload ($CTYPE)"; exit 1; }
# Field crew on the job see what's shared with them, and nothing office only.
call GET "/api/projects/$FILEJOB/files" "$F" "" 200
[[ "$(field 'length')" == "2" && "$(echo "$BODY" | jq -r --arg c "$CONTRACT" 'map(.id) | index($c)')" == "null" ]] || { echo "FAIL: field crew should see only shared files: $BODY"; exit 1; }
getfile "/api/files/$PLANS" "$F" 200
getfile "/api/files/$CONTRACT" "$F" 404
call PUT "/api/files/$PLANS" "$F" '{"fileName":"Mine"}' 403
call DELETE "/api/files/$PLANS" "$F" "" 403
# Edits: a new name keeps the extension; left-out fields keep what they had.
call PUT "/api/files/$PLANS" "$O" '{"fileName":"Kitchen plans rev C","category":1}' 200
[[ "$(field .fileName)" == "Kitchen plans rev C.pdf" && "$(field .category)" == "1" && "$(field .crewCanSee)" == "true" ]] || { echo "FAIL: file edit wrong: $BODY"; exit 1; }
call PUT "/api/files/$PLANS" "$O" '{"category":7}' 400
call PUT "/api/files/$PLANS" "$O" '{"crewCanSee":false,"notes":"Wait for rev D"}' 200
[[ "$(field .fileName)" == "Kitchen plans rev C.pdf" && "$(field .notes)" == "Wait for rev D" && "$(field .crewCanSee)" == "false" ]] || { echo "FAIL: file edit should keep the name: $BODY"; exit 1; }
getfile "/api/files/$PLANS" "$F" 404
call PUT "/api/files/$PLANS" "$O" '{"crewCanSee":true}' 200
# Other companies, and crew not on the job, can't reach them.
getfile "/api/files/$PLANS" "$B" 404
call GET "/api/projects/$FILEJOB/files" "$B" "" 404
call PUT "/api/projects/$FILEJOB" "$A" '{"name":"Plans job","number":3005,"crewIds":[]}' 200
getfile "/api/files/$PLANS" "$F" 404
call GET "/api/projects/$FILEJOB/files" "$F" "" 404
call PUT "/api/projects/$FILEJOB" "$A" "{\"name\":\"Plans job\",\"number\":3005,\"crewIds\":[\"$FID\"]}" 200
call GET "/api/activity?projectId=$FILEJOB&limit=30" "$A" "" 200
for t in "added 2 files to Plans" "added smoke_contract.pdf to Contracts" "renamed smoke_plans.pdf to Kitchen plans rev C.pdf; moved Kitchen plans rev C.pdf to Permits" "made Kitchen plans rev C.pdf office only"; do
  [[ "$(echo "$BODY" | jq --arg t "$t" '[.[].text] | index($t) != null')" == "true" ]] || { echo "FAIL: activity is missing \"$t\": $BODY"; exit 1; }
done
call GET "/api/activity?projectId=$FILEJOB&limit=30" "$F" "" 200
[[ "$(echo "$BODY" | jq '[.[].text | select(. == "added smoke_contract.pdf to Contracts")] | length')" == "1" && "$(echo "$BODY" | jq '[.[].text | select(test("office only|renamed"))] | length')" == "0" && "$(echo "$BODY" | jq '[.[].text] | index("added 2 files to Plans") != null')" == "true" ]] || { echo "FAIL: field crew should see shared file lines only: $BODY"; exit 1; }
PASS=$((PASS + 1)); echo "ok   job files: categories, crew sharing, downloads and activity"
call DELETE "/api/files/$ORDER" "$O" "" 204
getfile "/api/files/$ORDER" "$A" 404
# Deleting a job deletes its files.
call POST /api/projects "$A" '{"name":"Files job","number":3004}' 201
FJ="$(field .id)"
files_up "/api/projects/$FJ/files" "$A" 201 0 "" "$PLANS_PDF"
FJFILE="$(field '.[0].id')"
call DELETE "/api/projects/$FJ" "$A" "" 204
getfile "/api/files/$FJFILE" "$A" 404

echo "== Customer portal"
# A job of its own, numbered below the others so the later job-number check still holds.
call POST /api/projects "$A" "{\"name\":\"Bath remodel\",\"address\":\"9 Elm St\",\"clientId\":\"$CLIENT\",\"number\":3001,\"crewIds\":[\"$FID\"]}" 201
PJ="$(field .id)"
call POST "/api/projects/$PJ/logs" "$A" '{"notes":"Tile delivered","crewCount":2,"date":"2026-12-02"}' 201
PLOG="$(field .id)"
upload "/api/logs/$PLOG/photos" "$A" 201 "$PNG"
PPHOTO="$(field '.[0].id')"
call POST "/api/projects/$JOB/logs" "$A" '{"notes":"Other job"}' 201
upload "/api/logs/$(field .id)/photos" "$A" 201 "$PNG"
OTHERPHOTO="$(field '.[0].id')"
call POST "/api/projects/$PJ/schedule" "$A" '{"title":"Tile","startDate":"2027-02-01","endDate":"2027-02-03","notes":"Crew only: gate code 4411"}' 201
call POST "/api/projects/$PJ/estimates" "$A" '{"title":"Bath remodel","markupPercent":25,"taxPercent":10,"items":[{"description":"Labor","category":0,"quantity":10,"unitCost":40},{"description":"Tile","category":1,"quantity":1,"unitCost":200}]}' 201
PEST="$(field .id)"
call POST "/api/projects/$PJ/estimates" "$A" '{"title":"Draft option","items":[{"description":"Secret draft","category":0,"quantity":1,"unitCost":10}]}' 201
PDRAFT="$(field .id)"
call POST "/api/projects/$PJ/change-orders" "$A" '{"title":"Niche","markupPercent":0,"daysAdded":1,"items":[{"description":"Shower niche","category":0,"quantity":1,"unitCost":300}]}' 201
PCO="$(field .id)"
call POST "/api/projects/$PJ/invoices" "$A" '{"title":"Deposit","lines":[{"description":"Deposit","amount":250}]}' 201
PINV="$(field .id)"
call POST "/api/projects/$PJ/invoices" "$A" '{"title":"Draft bill","lines":[{"description":"Not sent","amount":99}]}' 201
call PUT "/api/estimates/$PEST/status" "$A" '{"status":1}' 200
call PUT "/api/estimates/$PCO/status" "$A" '{"status":1}' 200
call POST "/api/invoices/$PINV/payments" "$A" '{"amount":100,"method":3,"reference":"internal ref 77"}' 201

call GET "/api/projects/$PJ/portal" "$A" "" 200
[[ "$(field .enabled)" == "false" ]] || { echo "FAIL: the portal should start off: $BODY"; exit 1; }
call GET "/api/projects/$PJ/portal" "$F" "" 403
call POST "/api/projects/$PJ/portal" "$F" '{}' 403
call POST "/api/projects/$PJ/portal" "$B" '{}' 404
call POST "/api/projects/$PJ/portal" "$O" '{}' 200
PCODE="$(field .code)"
[[ "$(field .portal.enabled)" == "true" && "$(field .portal.showLogs)" == "true" && ${#PCODE} -ge 40 ]] || { echo "FAIL: turning on the portal: $BODY"; exit 1; }
[[ "$(field .portal.codeHash)" == "null" ]] || { echo "FAIL: portal code hash leaked"; exit 1; }

call GET "/api/portal/$PCODE" "" "" 200
[[ "$(field .company)" == "Alpha Builders" && "$(field .job.name)" == "Bath remodel" && "$(field .job.number)" == "3001" && "$(field .client)" == "Maria Lopez-Garcia" ]] || { echo "FAIL: portal job details wrong: $BODY"; exit 1; }
[[ "$(field '.estimates | length')" == "1" && "$(field '.estimates[0].title')" == "Bath remodel" && "$(field '.changeOrders | length')" == "1" ]] || { echo "FAIL: the portal should show sent documents and never drafts: $BODY"; exit 1; }
[[ "$(field '.estimates[0].total == 775')" == "true" && "$(field '.estimates[0].items[0].unitPrice == 50')" == "true" ]] || { echo "FAIL: portal estimate prices wrong: $BODY"; exit 1; }
[[ "$BODY" != *"Secret draft"* && "$BODY" != *"Not sent"* && "$BODY" != *"gate code"* && "$BODY" != *"internal ref"* ]] || { echo "FAIL: the portal shows something private: $BODY"; exit 1; }
for leak in unitCost cost profit marginPercent markupPercent category storageKey codeHash respondedFrom recordedBy reference; do
  [[ "$(echo "$BODY" | jq --arg k "$leak" '[.. | objects | has($k)] | any')" == "false" ]] || { echo "FAIL: the portal leaks \"$leak\": $BODY"; exit 1; }
done
[[ "$(field '.invoices | length')" == "1" && "$(field '.invoices[0].state')" == "partial" && "$(field '.billing.paid == 100 and .billing.balanceDue == 150')" == "true" ]] || { echo "FAIL: portal invoices wrong: $BODY"; exit 1; }
[[ "$(field '.schedule | length')" == "1" && "$(field '.logs | length')" == "1" && "$(field '.logs[0].photos | length')" == "1" ]] || { echo "FAIL: portal schedule or logs wrong: $BODY"; exit 1; }
[[ "$(field '.contract.hasContract')" == "false" ]] || { echo "FAIL: nothing is approved yet: $BODY"; exit 1; }
PESTSEEN="$(echo "$BODY" | jq -r '.estimates[0].updatedAt')"
PCOSEEN="$(echo "$BODY" | jq -r '.changeOrders[0].updatedAt')"
getfile "/api/portal/$PCODE/photos/$PPHOTO" "" 200
cmp -s /tmp/smoke_file "$PNG" || { echo "FAIL: portal photo bytes changed"; exit 1; }
getfile "/api/portal/$PCODE/photos/$OTHERPHOTO" "" 404
upload_to "/api/projects/$PJ/photos" "$A" 201 "Walk" "$PNG"
getfile "/api/portal/$PCODE/photos/$(field '.[0].id')" "" 404
call GET "/api/portal/$PCODE" "" "" 200
[[ "$(field '[.logs[].photos[]] | length')" == "1" ]] || { echo "FAIL: folder photos showed up on the customer page: $BODY"; exit 1; }
call GET /api/portal/not-a-real-code "" "" 404
call GET "/api/projects/$PJ/portal" "$A" "" 200
[[ "$(field .lastViewedAt)" != "null" ]] || { echo "FAIL: the office should see when the customer looked: $BODY"; exit 1; }

# The customer approves the estimate and declines the change order.
call POST "/api/portal/$PCODE/estimates/$PEST/approve" "" "{\"name\":\"Maria Lopez\",\"updatedAt\":\"$PESTSEEN\"}" 400
call POST "/api/portal/$PCODE/estimates/$PEST/approve" "" "{\"name\":\"\",\"agree\":true,\"updatedAt\":\"$PESTSEEN\"}" 400
call POST "/api/portal/$PCODE/estimates/$PDRAFT/approve" "" "{\"name\":\"Maria Lopez\",\"agree\":true,\"updatedAt\":\"$PESTSEEN\"}" 404
call POST "/api/portal/$PCODE/estimates/$ESTID/approve" "" "{\"name\":\"Maria Lopez\",\"agree\":true,\"updatedAt\":\"$PESTSEEN\"}" 404
call POST "/api/portal/$PCODE/estimates/$PEST/approve" "" '{"name":"Maria Lopez","agree":true,"updatedAt":"2026-01-01T00:00:00Z"}' 409
call POST "/api/portal/$PCODE/estimates/$PEST/approve" "" "{\"name\":\"Maria Lopez\",\"agree\":true,\"updatedAt\":\"$PESTSEEN\"}" 200
[[ "$(field .status)" == "2" && "$(field .respondedBy)" == "Maria Lopez" ]] || { echo "FAIL: portal approval not saved: $BODY"; exit 1; }
call POST "/api/portal/$PCODE/estimates/$PEST/approve" "" "{\"name\":\"Maria Lopez\",\"agree\":true,\"updatedAt\":\"$PESTSEEN\"}" 409
call PUT "/api/estimates/$PEST" "$A" '{"title":"Changed after approval","items":[{"description":"X","category":0,"quantity":1,"unitCost":5}]}' 409
# The office edits the change order while the customer has it open: their answer is refused until they reload.
call PUT "/api/estimates/$PCO" "$A" '{"title":"Niche","markupPercent":0,"daysAdded":1,"items":[{"description":"Shower niche, larger","category":0,"quantity":1,"unitCost":350}]}' 200
call POST "/api/portal/$PCODE/estimates/$PCO/decline" "" "{\"name\":\"Maria Lopez\",\"updatedAt\":\"$PCOSEEN\"}" 409
call GET "/api/portal/$PCODE" "" "" 200
PCOSEEN="$(echo "$BODY" | jq -r '.changeOrders[0].updatedAt')"
[[ "$(field '.contract.hasContract')" == "true" && "$(field '.contract.revised == 775')" == "true" ]] || { echo "FAIL: the portal contract should follow the approval: $BODY"; exit 1; }
call POST "/api/portal/$PCODE/estimates/$PCO/decline" "" "{\"name\":\"Maria Lopez\",\"note\":\"Too pricey\",\"updatedAt\":\"$PCOSEEN\"}" 200
[[ "$(field .status)" == "3" && "$(field .responseNote)" == "Too pricey" ]] || { echo "FAIL: portal decline not saved: $BODY"; exit 1; }
call GET "/api/estimates/$PCO" "$A" "" 200
[[ "$(field .respondedBy)" == "Maria Lopez" && "$(field .respondedAt)" != "null" ]] || { echo "FAIL: the office should see the customer's answer: $BODY"; exit 1; }
call GET "/api/activity?projectId=$PJ&limit=5" "$A" "" 200
[[ "$(field '.[0].userName')" == "Maria Lopez (customer)" && "$(field '.[0].text')" == "declined change order #4 · Niche (\$350.00) in the customer portal: \"Too pricey\"" ]] || { echo "FAIL: the customer's answer should be in the activity: $BODY"; exit 1; }
call GET "/api/activity?projectId=$PJ&limit=50" "$F" "" 200
[[ "$(echo "$BODY" | jq '[.[] | select(.userName == "Maria Lopez (customer)")] | length')" == "0" ]] || { echo "FAIL: field crew shouldn't see customer approvals: $BODY"; exit 1; }
# The office sends it again: the customer's old answer is cleared.
call PUT "/api/estimates/$PCO/status" "$A" '{"status":1}' 200
[[ "$(field .respondedBy)" == "null" ]] || { echo "FAIL: re-sending should clear the customer's answer: $BODY"; exit 1; }

# Settings, new links and turning it off.
call PUT "/api/projects/$PJ/portal" "$A" '{"showLogs":false}' 200
call GET "/api/portal/$PCODE" "" "" 200
[[ "$(field '.logs | length')" == "0" && "$(field .showLogs)" == "false" ]] || { echo "FAIL: logs should be hidden: $BODY"; exit 1; }
getfile "/api/portal/$PCODE/photos/$PPHOTO" "" 404
call POST "/api/projects/$PJ/portal" "$A" '{}' 200
PCODE2="$(field .code)"
[[ "$PCODE2" != "$PCODE" && "$(field .portal.showLogs)" == "false" ]] || { echo "FAIL: a new link should keep the settings: $BODY"; exit 1; }
call GET "/api/portal/$PCODE" "" "" 404
call GET "/api/portal/$PCODE2" "" "" 200
call PUT "/api/projects/$PJ/portal" "$B" '{"showLogs":true}' 404
call DELETE "/api/projects/$PJ/portal" "$B" "" 404
call DELETE "/api/projects/$PJ/portal" "$O" "" 204
call GET "/api/portal/$PCODE2" "" "" 404
call PUT "/api/projects/$PJ/portal" "$A" '{"showLogs":true}' 404
call GET "/api/projects/$PJ/portal" "$A" "" 200
[[ "$(field .enabled)" == "false" ]] || { echo "FAIL: the portal should be off: $BODY"; exit 1; }
[[ "$(curl -s -o /dev/null -w "%{http_code}" "$API/portal.html")" == "200" && "$(curl -s -o /dev/null -w "%{http_code}" "$API/portal-admin.js")" == "200" ]] || { echo "FAIL: the portal page isn't served"; exit 1; }
PASS=$((PASS + 1)); echo "ok   portal page served"

echo "== Moving data in and out"
# Download everything: owner only, a real ZIP with the data, spreadsheets and files, and no passwords.
getfile /api/export "$F" 403
getfile /api/export "$O" 403
getfile /api/export "$A" 200
[[ "$CTYPE" == "application/zip" ]] || { echo "FAIL: export should be a ZIP: $CTYPE"; exit 1; }
zipread() { python3 -c 'import sys, zipfile; z = zipfile.ZipFile(sys.argv[1]); sys.stdout.buffer.write(z.read(sys.argv[2]) if len(sys.argv) > 2 else "\n".join(z.namelist()).encode())' /tmp/smoke_file "$@"; }
NAMES="$(zipread)"
for n in README.txt data/company.json data/team.json data/jobs.json data/clients.json data/time.json data/invoices.json data/estimates.json data/files.json spreadsheets/jobs.csv spreadsheets/time.csv "files/#3005 Plans job/Permits/Kitchen plans rev C.pdf"; do
  grep -qxF "$n" <<< "$NAMES" || { echo "FAIL: export is missing $n: $NAMES"; exit 1; }
done
zipread "files/#3005 Plans job/Permits/Kitchen plans rev C.pdf" | cmp -s - "$PLANS_PDF" || { echo "FAIL: exported file should match the upload"; exit 1; }
[[ "$(zipread data/jobs.json | jq '[.[].name] | index("Plans job") != null')" == "true" ]] || { echo "FAIL: export jobs.json wrong"; exit 1; }
[[ "$(zipread data/team.json | jq 'length > 0 and all(.[]; has("passwordHash") | not)')" == "true" ]] && ! zipread data/team.json | grep -qi 'hash' || { echo "FAIL: export must not include passwords"; exit 1; }
zipread spreadsheets/jobs.csv | head -1 | grep -q 'Number,Name,Address,Status,Client,Start,End,Created' || { echo "FAIL: jobs.csv header wrong"; exit 1; }
call GET "/api/activity?limit=1" "$A" "" 200
[[ "$(field '.[0].text')" == "downloaded all of the company's data" ]] || { echo "FAIL: export should be in the activity: $BODY"; exit 1; }
PASS=$((PASS + 1)); echo "ok   export: ZIP with data, spreadsheets and files, owner only"

# Import jobs: rows as the web app reads them from a Buildertrend or other spreadsheet.
ROWS='{"rows":[
 {"name":"Imported kitchen","number":"#4001","address":"1 Import St","status":"Open","startDate":"11/02/2026","endDate":"2027-01-15","clientName":"Ivy Import","clientEmail":"IVY@example.com","clientPhone":"619-555-0199"},
 {"name":"Imported ADU","status":"Presale","startDate":"Dec 1, 2026","clientName":"Ivy Import","clientEmail":"ivy@example.com"},
 {"name":"Plans job"},
 {"name":""},
 {"name":"Bad dates","startDate":"2027-02-01","endDate":"2027-01-01"},
 {"name":"Imported kitchen","address":"1 Import St"},
 {"name":"Bad email","clientName":"X","clientEmail":"not-an-email"},
 {"name":"Number taken","number":"4001"},
 {"name":"Held deck","status":"On Hold","startDate":"13/45/2026"},
 {"name":"Held deck","status":"On Hold"}]}'
call POST "/api/import/jobs?dryRun=true" "$F" "$ROWS" 403
call POST "/api/import/jobs?dryRun=true" "$O" "$ROWS" 200
[[ "$(field .added)" == "4" && "$(field .clientsAdded)" == "1" && "$(field .dryRun)" == "true" && "$(field '[.skipped[] | "\(.row) \(.reason)"] | join("; ")')" == "3 Already in BuildFree; 4 No job name; 5 The end date is before the start date; 6 In the file twice; 7 The client email doesn't look right; 9 The start date isn't a date" ]] || { echo "FAIL: import dry run wrong: $BODY"; exit 1; }
call GET /api/projects "$A" "" 200
[[ "$(field '[.[].name] | index("Imported kitchen")')" == "null" ]] || { echo "FAIL: a dry run shouldn't save anything: $BODY"; exit 1; }
call POST /api/import/jobs "$O" "$ROWS" 200
[[ "$(field .added)" == "4" && "$(field .clientsAdded)" == "1" && "$(field .dryRun)" == "false" ]] || { echo "FAIL: import wrong: $BODY"; exit 1; }
call GET /api/projects "$A" "" 200
KIT="$(echo "$BODY" | jq -c '.[] | select(.name == "Imported kitchen")')"; ADU="$(echo "$BODY" | jq -c '.[] | select(.name == "Imported ADU")')"
[[ "$(jq -r '[.number, .status, .startDate, .endDate, .address] | @tsv' <<< "$KIT")" == "$(printf '4001\t1\t2026-11-02\t2027-01-15\t1 Import St')" ]] || { echo "FAIL: imported job wrong: $KIT"; exit 1; }
[[ "$(jq -r '[.status, .startDate] | @tsv' <<< "$ADU")" == "$(printf '0\t2026-12-01')" && "$(jq -r .clientId <<< "$ADU")" == "$(jq -r .clientId <<< "$KIT")" ]] || { echo "FAIL: imported ADU wrong (same client expected): $ADU"; exit 1; }
[[ "$(field '[.[] | select(.name == "Held deck")][0].status')" == "2" && "$(field '[.[] | select(.name == "Number taken")][0].number != 4001')" == "true" ]] || { echo "FAIL: imported status or number wrong: $BODY"; exit 1; }
[[ "$(field '[.[].number] | length == (unique | length)')" == "true" ]] || { echo "FAIL: imported job numbers should be unique: $BODY"; exit 1; }
call GET /api/clients "$A" "" 200
[[ "$(field '[.[] | select(.name == "Ivy Import")] | length')" == "1" && "$(field '[.[] | select(.name == "Ivy Import")][0].email')" == "ivy@example.com" ]] || { echo "FAIL: imported client wrong: $BODY"; exit 1; }
# The same file again adds nothing.
call POST /api/import/jobs "$O" "$ROWS" 200
[[ "$(field .added)" == "0" && "$(field .clientsAdded)" == "0" ]] || { echo "FAIL: importing twice should add nothing: $BODY"; exit 1; }
call POST /api/import/jobs "$O" '{"rows":[]}' 400
call POST /api/import/jobs "$O" "$(jq -nc '{rows: [range(2001) | {name: "Row \(.)"}]}')" 400
call GET "/api/activity?limit=3" "$A" "" 200
[[ "$(field '[.[].text] | index("imported 4 jobs") != null')" == "true" ]] || { echo "FAIL: import should be in the activity: $BODY"; exit 1; }
# Import clients: matched by email, then name.
call POST /api/import/clients "$O" '{"rows":[{"name":"Ivy I.","email":"ivy@example.com"},{"name":"Carl Client","email":"carl@example.com","phone":"555-0100"},{"name":"carl client"},{"name":"","email":"nobody@example.com"},{"name":"Bad","email":"nope"}]}' 200
[[ "$(field .added)" == "1" && "$(field '[.skipped[] | "\(.row) \(.reason)"] | join("; ")')" == "1 Already in BuildFree; 3 Already in BuildFree; 4 No client name; 5 The client email doesn't look right" ]] || { echo "FAIL: client import wrong: $BODY"; exit 1; }
call POST /api/import/clients "$F" '{"rows":[{"name":"Crew client"}]}' 403
PASS=$((PASS + 1)); echo "ok   import: jobs and clients, dry run, duplicates skipped, office only"

echo "== Password reset links"
call POST "/api/team/$FID/reset-link" "$F" "" 403
call POST "/api/team/$FID/reset-link" "$O" "" 403
call POST "/api/team/$FID/reset-link" "$B" "" 404
call POST "/api/team/$AID/reset-link" "$A" "" 400
call POST "/api/team/$FID/reset-link" "$A" "" 200
RCODE="$(field .code)"
[[ "$(field .email)" == "field$RUN@example.com" ]] || { echo "FAIL: reset link for the wrong person: $BODY"; exit 1; }
call GET "/api/password-resets/$RCODE" "" "" 200
[[ "$(field .name)" == "Frank R" && "$(field .company)" == "Alpha Builders" ]] || { echo "FAIL: reset lookup wrong: $BODY"; exit 1; }
call GET /api/password-resets/not-a-real-code "" "" 404
[[ "${RCODE:40:1}" == "A" ]] && SWAP=B || SWAP=A
call GET "/api/password-resets/${RCODE:0:40}$SWAP${RCODE:41}" "" "" 404
call POST /api/auth/reset-password "" "{\"code\":\"$RCODE\",\"password\":\"short\"}" 400
call POST /api/auth/reset-password "" "{\"code\":\"$RCODE\",\"password\":\"resetpass789\"}" 200
F2="$(field .token)"
call GET /api/me "$F" "" 401
call GET /api/me "$F2" "" 200
F="$F2"
call POST /api/auth/reset-password "" "{\"code\":\"$RCODE\",\"password\":\"another123\"}" 404
call POST /api/auth/login "" "{\"email\":\"field$RUN@example.com\",\"password\":\"resetpass789\"}" 200

echo "== Email: forgot password and emailed invites"
call GET /api/settings "" "" 200
if [[ -z "${MAILPIT:-}" ]]; then
  # No email settings: everything works as before, and nothing pretends to send.
  [[ "$(field .email)" == "false" ]] || { echo "FAIL: email should be off without email settings: $BODY"; exit 1; }
  call POST /api/auth/forgot-password "" "{\"email\":\"field$RUN@example.com\"}" 501
  call POST /api/team/invites "$A" "{\"name\":\"Ed\",\"email\":\"ed$RUN@example.com\",\"role\":2,\"sendEmail\":true}" 201
  [[ "$(field .emailed)" == "false" ]] || { echo "FAIL: an invite can't be emailed with email off: $BODY"; exit 1; }
  call DELETE "/api/team/invites/$(field .invite.id)" "$A" "" 204
else
  # A test inbox (Mailpit, at $MAILPIT) catches everything the API sends.
  [[ "$(field .email)" == "true" ]] || { echo "FAIL: email should be on with email settings: $BODY"; exit 1; }
  inbox() { curl -sG "$MAILPIT/api/v1/search" --data-urlencode "query=to:$1"; }
  # wait_mail ADDRESS COUNT: waits up to 15 seconds for COUNT emails to ADDRESS, then puts the newest in MAIL.
  wait_mail() {
    local id
    for _ in $(seq 1 30); do
      if [[ "$(inbox "$1" | jq '.messages | length')" -ge "$2" ]]; then
        id="$(inbox "$1" | jq -r '.messages | sort_by(.Created) | last | .ID')"
        MAIL="$(curl -s "$MAILPIT/api/v1/message/$id")"
        return 0
      fi
      sleep 0.5
    done
    echo "FAIL: expected $2 email(s) to $1"; inbox "$1"; exit 1
  }

  call POST /api/auth/forgot-password "" '{"email":"not an email"}' 400
  call POST /api/auth/forgot-password "" "{\"email\":\"nobody$RUN@example.com\"}" 200
  [[ "$(field .sent)" == "true" ]] || { echo "FAIL: unknown emails get the same answer: $BODY"; exit 1; }
  call POST /api/auth/forgot-password "" "{\"email\":\"FIELD$RUN@example.com\"}" 200
  wait_mail "field$RUN@example.com" 1
  [[ "$(echo "$MAIL" | jq -r .Subject)" == "Reset your BuildFree password" ]] || { echo "FAIL: reset email subject: $MAIL"; exit 1; }
  RCODE="$(echo "$MAIL" | jq -r .Text | grep -o '/#reset=[A-Za-z0-9_-]*' | head -1 | cut -d= -f2)"
  [[ -n "$RCODE" && "$(echo "$MAIL" | jq -r .Text)" == *"Hi Frank R,"*"Alpha Builders"* ]] || { echo "FAIL: reset email text: $MAIL"; exit 1; }
  call GET "/api/password-resets/$RCODE" "" "" 200
  call POST /api/auth/reset-password "" "{\"code\":\"$RCODE\",\"password\":\"emailedpass42\"}" 200
  F="$(field .token)"
  call POST /api/auth/login "" "{\"email\":\"field$RUN@example.com\",\"password\":\"emailedpass42\"}" 200
  call POST /api/auth/reset-password "" "{\"code\":\"$RCODE\",\"password\":\"again12345\"}" 404
  # In Spanish.
  call POST /api/auth/forgot-password "" "{\"email\":\"alpha$RUN@example.com\",\"lang\":\"es\"}" 200
  wait_mail "alpha$RUN@example.com" 1
  [[ "$(echo "$MAIL" | jq -r .Subject)" == "Restablece tu contraseña de BuildFree" && "$(echo "$MAIL" | jq -r .Text)" == *"Hola Ana:"* ]] || { echo "FAIL: Spanish reset email: $MAIL"; exit 1; }
  # At most 3 an hour to one address (Frank has had 1).
  for _ in 1 2 3; do call POST /api/auth/forgot-password "" "{\"email\":\"field$RUN@example.com\"}" 200; done
  wait_mail "field$RUN@example.com" 3
  sleep 3
  [[ "$(inbox "field$RUN@example.com" | jq '.messages | length')" == "3" ]] || { echo "FAIL: more than 3 reset emails an hour went to one address"; exit 1; }
  [[ "$(inbox "nobody$RUN@example.com" | jq '.messages | length')" == "0" ]] || { echo "FAIL: an email went to an address with no account"; exit 1; }
  PASS=$((PASS + 1)); echo "ok   reset emails: link works once, Spanish, 3 an hour, nothing for unknown addresses"

  # Invites: emailed when asked, with the same link the owner sees.
  call POST /api/team/invites "$A" "{\"name\":\"Ed\",\"email\":\"ed$RUN@example.com\",\"role\":2,\"sendEmail\":true}" 201
  [[ "$(field .emailed)" == "true" ]] || { echo "FAIL: the invite should say it was emailed: $BODY"; exit 1; }
  ECODE="$(field .code)"
  EINV="$(field .invite.id)"
  wait_mail "ed$RUN@example.com" 1
  [[ "$(echo "$MAIL" | jq -r .Subject)" == "Ana invited you to Alpha Builders on BuildFree" ]] || { echo "FAIL: invite email subject: $MAIL"; exit 1; }
  [[ "$(echo "$MAIL" | jq -r .Text)" == *"/#join=$ECODE"* && "$(echo "$MAIL" | jq -r .Text)" == *"as Field."* ]] || { echo "FAIL: invite email should have the join link: $MAIL"; exit 1; }
  call POST /api/team/invites "$A" "{\"name\":\"Gil\",\"email\":\"gil$RUN@example.com\",\"role\":2}" 201
  [[ "$(field .emailed)" == "false" ]] || { echo "FAIL: invites aren't emailed unless asked: $BODY"; exit 1; }
  call DELETE "/api/team/invites/$(field .invite.id)" "$A" "" 204
  call DELETE "/api/team/invites/$EINV" "$A" "" 204
  sleep 2
  [[ "$(inbox "gil$RUN@example.com" | jq '.messages | length')" == "0" ]] || { echo "FAIL: an invite was emailed without being asked"; exit 1; }
  PASS=$((PASS + 1)); echo "ok   invite emails"

  # Still clocked in after 12 hours: Hal's phone had no signal, so his
  # clock-in from 13 hours ago arrives now. He and the owner and office get
  # one email for that shift; Frank (field crew, clocked in recently) gets none.
  call POST /api/team/invites "$A" "{\"name\":\"Hal\",\"email\":\"hal$RUN@example.com\",\"role\":2}" 201
  call POST /api/auth/accept-invite "" "{\"code\":\"$(field .code)\",\"password\":\"changeme123\"}" 200
  H="$(field .token)"
  call GET /api/me "$H" "" 200
  HID="$(field .id)"
  # Field crew clock in only on the jobs they're on.
  call POST /api/time/clock-in "$H" "{\"projectId\":\"$JOB\"}" 400
  call PUT "/api/projects/$JOB" "$A" "$JOBEDIT,\"number\":5225,\"crewIds\":[\"$HID\"]}" 200
  call POST /api/time/clock-in "$H" "{\"projectId\":\"$JOB\",\"at\":\"$(date -u -d '-13 hours' +%FT%TZ)\"}" 200
  wait_mail "hal$RUN@example.com" 1
  [[ "$(echo "$MAIL" | jq -r .Subject)" == "You're still clocked in · Sigues con la entrada marcada" ]] || { echo "FAIL: reminder subject: $MAIL"; exit 1; }
  [[ "$(echo "$MAIL" | jq -r .Text)" == *"Hi Hal,"*"clocked in to #5225 Kitchen + pantry remodel since"*"Hola Hal:"* ]] || { echo "FAIL: reminder text: $MAIL"; exit 1; }
  wait_mail "office$RUN@example.com" 1
  [[ "$(echo "$MAIL" | jq -r .Subject)" == "Hal is still clocked in · Hal sigue con la entrada marcada" ]] || { echo "FAIL: office reminder subject: $MAIL"; exit 1; }
  [[ "$(echo "$MAIL" | jq -r .Text)" == *"Hi Olivia,"*"Hal has been clocked in to #5225 Kitchen + pantry remodel"* ]] || { echo "FAIL: office reminder text: $MAIL"; exit 1; }
  wait_mail "alpha$RUN@example.com" 2
  [[ "$(echo "$MAIL" | jq -r .Subject)" == "Hal is still clocked in"* ]] || { echo "FAIL: the owner should get the reminder too: $MAIL"; exit 1; }
  sleep 6
  [[ "$(inbox "hal$RUN@example.com" | jq '.messages | length')" == "1" && "$(inbox "office$RUN@example.com" | jq '.messages | length')" == "1" ]] || { echo "FAIL: the reminder should go out once per shift"; exit 1; }
  [[ "$(inbox "field$RUN@example.com" | jq '.messages | length')" == "3" ]] || { echo "FAIL: someone clocked in recently got a reminder"; exit 1; }
  call GET /api/time/now "$O" "" 200
  [[ "$(echo "$BODY" | jq -r --arg h "$HID" '.[] | select(.userId == $h) | .reminderSentAt != null')" == "true" ]] || { echo "FAIL: the shift should show the reminder went out: $BODY"; exit 1; }
  PASS=$((PASS + 1)); echo "ok   still-clocked-in reminders: once, to the person and the office"
  call DELETE "/api/team/$HID" "$A" "" 204
fi

echo "== Owner manages roles"
call GET /api/team "$B" "" 200
[[ "$(field '.members | length')" == "1" ]] || { echo "FAIL: company B can see company A's team"; exit 1; }
call PUT "/api/team/$FID/role" "$B" '{"role":0}' 404
call DELETE "/api/team/$FID" "$B" "" 404
call PUT "/api/team/$FID/role" "$A" '{"role":1}' 200
call POST /api/clients "$F" '{"name":"Now allowed"}' 201
call DELETE "/api/clients/$(field .id)" "$F" "" 204
call PUT "/api/team/$FID/role" "$A" '{"role":2}' 200
call POST /api/clients "$F" '{"name":"Blocked again"}' 403
call PUT "/api/team/$AID/role" "$A" '{"role":1}' 400
call DELETE "/api/team/$AID" "$A" "" 400
call PUT "/api/team/$AID/role" "$A" '{"role":9}' 400
call POST /api/team/invites "$A" "{\"name\":\"Temp\",\"email\":\"temp$RUN@example.com\",\"role\":2}" 201
TCODE="$(field .code)"
call POST /api/team/invites "$A" "{\"name\":\"Temp\",\"email\":\"temp$RUN@example.com\",\"role\":1}" 201
OLDCODE="$TCODE"
TCODE="$(field .code)"
call GET "/api/invites/$OLDCODE" "" "" 404
call GET /api/team "$A" "" 200
[[ "$(field '.invites | length')" == "1" ]] || { echo "FAIL: re-invite should replace the old invite"; exit 1; }
TINV="$(field '.invites[0].id')"
call DELETE "/api/team/invites/$TINV" "$A" "" 204
call POST /api/auth/accept-invite "" "{\"code\":\"$TCODE\",\"password\":\"changeme123\"}" 404
call DELETE "/api/team/$FID" "$A" "" 204
call GET "/api/projects/$JOB" "$A" "" 200
[[ "$(echo "$BODY" | jq -r --arg a "$AID" '.managerIds == [$a]')" == "true" ]] || { echo "FAIL: a removed member should no longer manage jobs: $BODY"; exit 1; }
call GET "/api/projects/$JOB/schedule" "$A" "" 200
[[ "$(echo "$BODY" | jq -r --arg f "$FID" '[.[].assigneeIds[]] | index($f) == null')" == "true" ]] || { echo "FAIL: a removed member is still assigned on the schedule: $BODY"; exit 1; }
call GET /api/projects "$F" "" 401
call POST /api/auth/login "" "{\"email\":\"field$RUN@example.com\",\"password\":\"changeme123\"}" 401
call GET "/api/projects/$JOB/logs" "$A" "" 200
[[ "$(field 'length')" == "3" ]] || { echo "FAIL: removed member's log should stay"; exit 1; }
call GET /api/time/now "$A" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: a removed member should be clocked out: $BODY"; exit 1; }
call GET "/api/time?userId=$FID" "$A" "" 200
[[ "$(echo "$BODY" | jq -r --arg t "$FT3" '[.entries[] | select(.id == $t and .clockOut != null)] | length == 1')" == "true" ]] || { echo "FAIL: a removed member's time should stay, clocked out: $BODY"; exit 1; }

echo "== Company B can't see or change company A's data"
call GET /api/projects "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's jobs"; exit 1; }
call GET /api/clients "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's clients"; exit 1; }
call GET "/api/projects/$JOB" "$B" "" 404
call PUT "/api/projects/$JOB" "$B" '{"name":"Hacked"}' 404
call PUT "/api/clients/$CLIENT" "$B" '{"name":"Hacked"}' 404
call PUT "/api/logs/$LOG" "$B" '{"notes":"Hacked"}' 404
call PUT "/api/todos/$TODO" "$B" '{"title":"Hacked"}' 404
call POST "/api/projects/$JOB/logs" "$B" '{"notes":"Hacked"}' 404
call POST "/api/projects" "$B" "{\"name\":\"Steal client\",\"clientId\":\"$CLIENT\"}" 400
call DELETE "/api/projects/$JOB" "$B" "" 404
call DELETE "/api/clients/$CLIENT" "$B" "" 404
call DELETE "/api/logs/$LOG" "$B" "" 404
call DELETE "/api/todos/$TODO" "$B" "" 404
getfile "/api/photos/$PHOTO" "$B" 404
call GET "/api/projects/$JOB/photos" "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's photos"; exit 1; }
call GET "/api/logs/$LOG/photos" "$B" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: company B can see company A's log photos"; exit 1; }
upload "/api/logs/$LOG/photos" "$B" 404 "$PNG"
call PUT "/api/photos/$PHOTO" "$B" '{"caption":"Hacked"}' 404
call DELETE "/api/photos/$PHOTO" "$B" "" 404

echo "== Too many wrong passwords lock the email for a while"
for n in 1 2 3 4 5; do
  call POST /api/auth/login "" "{\"email\":\"bravo$RUN@example.com\",\"password\":\"wrong-password\"}" 401
done
call POST /api/auth/login "" "{\"email\":\"bravo$RUN@example.com\",\"password\":\"changeme123\"}" 429
[[ "$(field .error)" == "Too many wrong passwords"* ]] || { echo "FAIL: lockout message wrong: $BODY"; exit 1; }
call GET /api/me "$B" "" 200

echo "== Two people creating at the same moment get different numbers"
call POST /api/projects "$B" '{"name":"Bravo job"}' 201
BJOB="$(field .id)"
[[ "$(field .number)" == "1001" ]] || { echo "FAIL: each company's job numbers should start at 1001: $BODY"; exit 1; }
: > /tmp/smoke_parallel
for n in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/projects/$BJOB/invoices" -H "Content-Type: application/json" -H "Authorization: Bearer $B" \
    -d '{"title":"Same time","lines":[{"description":"X","amount":10}]}' >> /tmp/smoke_parallel &
done
wait
[[ "$(grep -c '^201$' /tmp/smoke_parallel)" == "6" ]] || { echo "FAIL: parallel invoices didn't all save: $(tr '\n' ' ' < /tmp/smoke_parallel)"; exit 1; }
PASS=$((PASS + 1)); echo "ok   6 invoices created at once -> all 201"
call GET "/api/projects/$BJOB/invoices" "$B" "" 200
[[ "$(field '[.[].number] | unique | length')" == "6" && "$(field '[.[].number] | max')" == "6" ]] || { echo "FAIL: parallel invoices got duplicate numbers: $BODY"; exit 1; }

echo "== Deleting"
call DELETE "/api/todos/$TODO" "$A" "" 204
call DELETE "/api/logs/$LOG" "$A" "" 204
getfile "/api/photos/$PHOTO" "$A" 404
call DELETE "/api/clients/$CLIENT" "$A" "" 204
call GET "/api/projects/$JOB" "$A" "" 200
[[ "$(field .clientId)" == "null" ]] || { echo "FAIL: job still points at deleted client"; exit 1; }
call POST "/api/projects/$JOB/logs" "$A" '{"notes":"Second log"}' 201
LOG2="$(field .id)"
[[ "$(field .date)" == "$(TZ=America/Los_Angeles date +%F)" ]] || { echo "FAIL: a log without a date should get today's date in Pacific time: $BODY"; exit 1; }
upload "/api/logs/$LOG2/photos" "$A" 201 "$PNG"
PHOTO3="$(field '.[0].id')"
call POST "/api/projects/$JOB/todos" "$A" '{"title":"Second to-do"}' 201
call DELETE "/api/schedule/$SCH2" "$A" "" 204
call GET "/api/projects/$JOB/schedule" "$A" "" 200
[[ "$(field 'length')" == "1" ]] || { echo "FAIL: schedule item not deleted: $BODY"; exit 1; }
call POST /api/projects "$A" '{"name":"Next job"}' 201
# 5226-5228 went to the jobs imported without a free number of their own (see "Moving data in and out").
[[ "$(field .number)" == "5229" ]] || { echo "FAIL: the next job number should follow the highest one: $BODY"; exit 1; }
call DELETE "/api/projects/$(field .id)" "$A" "" 204
call DELETE "/api/projects/$JOB" "$A" "" 409
call DELETE "/api/payments/$PAY2" "$A" "" 204
call PUT "/api/invoices/$INV1/status" "$A" '{"status":0}' 200
call PUT "/api/estimates/$ESTID/status" "$A" '{"status":0}' 200
call DELETE "/api/projects/$JOB" "$A" "" 409
call PUT "/api/estimates/$CO1/status" "$A" '{"status":0}' 200
call DELETE "/api/projects/$JOB" "$A" "" 204
call GET "/api/projects/$JOB/logs" "$A" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: logs left behind after job delete"; exit 1; }
call GET "/api/activity?projectId=$JOB&limit=1" "$A" "" 200
[[ "$(field '.[0].text')" == "deleted the job" && "$(field '.[0].jobName')" == "#5225 Kitchen + pantry remodel" ]] || { echo "FAIL: deleted job should stay in the activity with its name: $BODY"; exit 1; }
call GET /api/todos "$A" "" 200
[[ "$(field 'length')" == "0" ]] || { echo "FAIL: to-dos left behind after job delete"; exit 1; }
call GET "/api/schedule?from=2026-12-07&to=2026-12-20" "$A" "" 200
[[ "$(field '.items | length')" == "0" ]] || { echo "FAIL: schedule left behind after job delete: $BODY"; exit 1; }
getfile "/api/photos/$PHOTO3" "$A" 404
call GET "/api/estimates/$ESTCOPY" "$A" "" 404
call GET "/api/estimates/$CO1" "$A" "" 404
call GET "/api/invoices/$INV1" "$A" "" 404

# Last, because it uses up this network's login tries for a minute.
echo "== Too many tries from one network get slowed down"
LIMITED=""
for n in $(seq 1 130); do
  if [[ "$(curl -s -o /tmp/smoke_body -w "%{http_code}" "$API/api/invites/not-a-real-code")" == "429" ]]; then LIMITED=$n; break; fi
done
[[ -n "$LIMITED" ]] || { echo "FAIL: 130 tries in a row were never slowed down"; exit 1; }
BODY="$(cat /tmp/smoke_body)"
[[ "$(field .error)" == "Too many tries. Wait a minute and try again." ]] || { echo "FAIL: rate limit message wrong: $BODY"; exit 1; }
PASS=$((PASS + 1)); echo "ok   slowed down after $LIMITED quick tries -> 429"

echo
echo "All $PASS checks passed."
