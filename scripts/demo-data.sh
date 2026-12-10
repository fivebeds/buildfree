#!/usr/bin/env bash
# Adds a sample company to a fresh BuildFree so there's something to click
# around in: three logins (owner, office, field crew), two clients, two jobs
# with to-dos, daily logs, a schedule, an approved estimate, an invoice with a
# payment, and a week of time. Dates are around today.
#
#   API=http://localhost:5000 bash scripts/demo-data.sh
#
# Runs once: if the sample owner can already log in, it does nothing. For
# trying BuildFree only; never run it against the real, online BuildFree.
set -euo pipefail
API="${API:-http://localhost:5000}"
PASSWORD="demo12345"
OWNER="demo@buildfree.test"

# send METHOD PATH TOKEN JSON: prints the response, stops on an error.
send() {
  local args=(-sS --fail-with-body -X "$1" "$API$2" -H "Content-Type: application/json")
  [[ -n "$3" ]] && args+=(-H "Authorization: Bearer $3")
  [[ -n "${4:-}" ]] && args+=(-d "$4")
  curl "${args[@]}"
}
# The first "name":"value" in a response (no jq needed).
pick() { grep -o "\"$1\":\"[^\"]*\"" | head -1 | cut -d'"' -f4; }
# A day relative to today in Pacific time, like "-3 days".
day() { TZ=America/Los_Angeles date -d "$1" +%F; }

if curl -sf -o /dev/null -X POST "$API/api/auth/login" -H "Content-Type: application/json" \
     -d "{\"email\":\"$OWNER\",\"password\":\"$PASSWORD\"}"; then
  echo "The sample company is already there."
  exit 0
fi
echo "Adding the sample company..."

OWN="$(send POST /api/auth/signup "" "{\"companyName\":\"Demo Contracting\",\"name\":\"Kyle Owner\",\"email\":\"$OWNER\",\"password\":\"$PASSWORD\"}" | pick token)"

join() { # join NAME EMAIL ROLE -> token
  local code
  code="$(send POST /api/team/invites "$OWN" "{\"name\":\"$1\",\"email\":\"$2\",\"role\":$3}" | pick code)"
  send POST /api/auth/accept-invite "" "{\"code\":\"$code\",\"name\":\"$1\",\"password\":\"$PASSWORD\"}" | pick token
}
OFF="$(join "Olivia Office" office@buildfree.test 1)"
CREW="$(join "José Crew" crew@buildfree.test 2)"
CREW_ID="$(send GET /api/me "$CREW" | pick id)"
OWN_ID="$(send GET /api/me "$OWN" | pick id)"

MARIA="$(send POST /api/clients "$OWN" '{"name":"María López","email":"maria@example.com","phone":"619-555-0100"}' | pick id)"
JOE="$(send POST /api/clients "$OWN" '{"name":"Joe Smith","email":"joe@example.com","phone":"619-555-0142"}' | pick id)"

# José is on both jobs' crews, so he sees them (field crew only see the jobs they're on).
KITCHEN="$(send POST /api/projects "$OWN" "{\"name\":\"Kitchen remodel\",\"address\":\"123 Main St, National City, CA\",\"clientId\":\"$MARIA\",\"crewIds\":[\"$CREW_ID\"],\"startDate\":\"$(day '-10 days')\",\"endDate\":\"$(day '+30 days')\"}" | pick id)"
send PUT "/api/projects/$KITCHEN/status" "$OWN" '{"status":1}' > /dev/null
ADU="$(send POST /api/projects "$OWN" "{\"name\":\"Garage ADU\",\"address\":\"88 Elm St, Chula Vista, CA\",\"clientId\":\"$JOE\",\"crewIds\":[\"$CREW_ID\"],\"startDate\":\"$(day '+21 days')\"}" | pick id)"

send POST "/api/projects/$KITCHEN/todos" "$OWN" "{\"title\":\"Order cabinets\",\"dueDate\":\"$(day '-1 day')\"}" > /dev/null
send POST "/api/projects/$KITCHEN/todos" "$OWN" "{\"title\":\"Call the inspector\",\"dueDate\":\"$(day 'today')\"}" > /dev/null
send POST "/api/projects/$KITCHEN/todos" "$OWN" '{"title":"Pick tile with María"}' > /dev/null
send POST "/api/projects/$ADU/todos" "$OFF" "{\"title\":\"Submit permit application\",\"dueDate\":\"$(day '+5 days')\"}" > /dev/null

send POST "/api/projects/$KITCHEN/logs" "$CREW" "{\"notes\":\"Demo done, old cabinets and counters hauled away. Found some water damage under the sink.\",\"crewCount\":3,\"date\":\"$(day '-6 days')\"}" > /dev/null
send POST "/api/projects/$KITCHEN/logs" "$CREW" "{\"notes\":\"Electrician ran new circuits for the island.\",\"crewCount\":2,\"date\":\"$(day '-1 day')\"}" > /dev/null

send POST "/api/projects/$KITCHEN/schedule" "$OWN" "{\"title\":\"Demo\",\"startDate\":\"$(day '-8 days')\",\"endDate\":\"$(day '-6 days')\",\"assigneeIds\":[\"$CREW_ID\"]}" > /dev/null
send POST "/api/projects/$KITCHEN/schedule" "$OWN" "{\"title\":\"Rough electrical\",\"startDate\":\"$(day '-2 days')\",\"endDate\":\"$(day '+1 day')\",\"assigneeIds\":[\"$CREW_ID\"],\"notes\":\"Island circuits\"}" > /dev/null
send POST "/api/projects/$KITCHEN/schedule" "$OFF" "{\"title\":\"Rough inspection\",\"startDate\":\"$(day '+3 days')\"}" > /dev/null
send POST "/api/projects/$KITCHEN/schedule" "$OWN" "{\"title\":\"Cabinets delivered\",\"startDate\":\"$(day '+7 days')\",\"assigneeIds\":[\"$OWN_ID\"]}" > /dev/null

EST="$(send POST "/api/projects/$KITCHEN/estimates" "$OWN" '{"title":"Kitchen remodel","markupPercent":25,"taxPercent":0,"notes":"Good for 30 days.","items":[{"description":"Demo and haul away","category":0,"quantity":16,"unit":"hr","unitCost":65},{"description":"Shaker cabinets, white","category":1,"quantity":14,"unit":"ea","unitCost":360},{"description":"Quartz countertop","category":1,"quantity":45,"unit":"sq ft","unitCost":75},{"description":"Electrical: island circuits","category":2,"quantity":1,"unit":"job","unitCost":1800}]}' | pick id)"
send PUT "/api/estimates/$EST/status" "$OWN" '{"status":2}' > /dev/null

INV="$(send POST "/api/projects/$KITCHEN/invoices" "$OFF" "{\"title\":\"Deposit\",\"issueDate\":\"$(day '-9 days')\",\"dueDate\":\"$(day '+5 days')\",\"notes\":\"Zelle 619-555-0199 or check to Demo Contracting.\",\"lines\":[{\"description\":\"Deposit, 30% of contract\",\"amount\":4220.63}]}" | pick id)"
send PUT "/api/invoices/$INV/status" "$OFF" '{"status":1}' > /dev/null
send POST "/api/invoices/$INV/payments" "$OFF" "{\"amount\":2500,\"date\":\"$(day '-4 days')\",\"method\":3,\"reference\":\"Zelle\"}" > /dev/null

# A few days of José's time (added by the office), and José on the clock now.
for n in 4 3 2 1; do
  d="$(day "-$n days")"
  [[ "$(TZ=America/Los_Angeles date -d "$d" +%u)" -ge 6 ]] && continue   # weekdays only
  send POST /api/time "$OFF" "{\"userId\":\"$CREW_ID\",\"projectId\":\"$KITCHEN\",\"clockIn\":\"${d}T07:00:00\",\"clockOut\":\"${d}T15:30:00\",\"breakMinutes\":30}" > /dev/null
done
send POST /api/time/clock-in "$CREW" "{\"projectId\":\"$KITCHEN\",\"notes\":\"Cabinet prep\"}" > /dev/null

echo "Sample company added: Demo Contracting."
