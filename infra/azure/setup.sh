#!/usr/bin/env bash
# Puts BuildFree on Azure, or updates the setup. Run it in Azure Cloud Shell
# (the >_ button at the top of portal.azure.com, in Bash), signed in as the
# person who activated the nonprofit grant. Step by step: docs/azure.md.
#
#   bash infra/azure/setup.sh you@example.org
#
# The email gets the monthly spending alerts. Optional settings, set before
# the command like LOCATION=westus3 bash infra/azure/setup.sh ...:
#   SUBSCRIPTION    subscription name or id (asked for when there are several)
#   RESOURCE_GROUP  default buildfree
#   LOCATION        default westus2 (close to San Diego)
#   BUDGET          monthly alert amount in US dollars, default 100
#   REPO            the GitHub repository that deploys, default fivebeds/buildfree
#   YES=1           don't ask before starting
#
# It makes (see main.bicep): the app, the database, photo storage, a container
# registry and a spending alert, plus a login GitHub uses to deploy (no
# password: GitHub proves who it is to Azure for each deploy). Running it again
# is safe: it keeps the same database password and login key, so data and
# logins are kept.
set -euo pipefail

EMAIL="${1:-}"
if [[ -z "$EMAIL" || "$EMAIL" != *@*.* ]]; then
  echo "Usage: bash infra/azure/setup.sh <email for spending alerts>"
  exit 1
fi
RG="${RESOURCE_GROUP:-buildfree}"
LOCATION="${LOCATION:-westus2}"
BUDGET="${BUDGET:-100}"
REPO="${REPO:-fivebeds/buildfree}"
HERE="$(cd "$(dirname "$0")" && pwd)"
DEPLOYER="buildfree-github-deploy"

say() { printf '\n== %s\n' "$*"; }

# ---------- Which subscription ----------
if [[ -n "${SUBSCRIPTION:-}" ]]; then
  az account set --subscription "$SUBSCRIPTION"
else
  count="$(az account list --query "length([?state=='Enabled'])" -o tsv)"
  if [[ "$count" -gt 1 ]]; then
    echo "You have $count Azure subscriptions:"
    az account list --query "[?state=='Enabled'].{Name:name, Id:id}" -o table
    echo
    echo "Run it again with the grant's subscription, like:"
    echo "  SUBSCRIPTION=\"<name or id>\" bash infra/azure/setup.sh $EMAIL"
    exit 1
  fi
fi
SUB_ID="$(az account show --query id -o tsv)"
SUB_NAME="$(az account show --query name -o tsv)"
TENANT_ID="$(az account show --query tenantId -o tsv)"

echo "Subscription:   $SUB_NAME ($SUB_ID)"
echo "Resource group: $RG, in $LOCATION"
echo "GitHub repo:    $REPO"
echo "Alerts to:      $EMAIL (over \$$BUDGET a month)"
if [[ "${YES:-}" != "1" ]]; then
  read -r -p "Go ahead? [y/N] " answer
  [[ "$answer" == [yY]* ]] || { echo "Stopped. Nothing was changed."; exit 1; }
fi

# ---------- Azure services this subscription needs ----------
say "Turning on the Azure services BuildFree uses (a few minutes the first time)"
for ns in Microsoft.Web Microsoft.DBforPostgreSQL Microsoft.ContainerRegistry Microsoft.Storage Microsoft.Consumption; do
  az provider register --namespace "$ns" --wait -o none
done

say "Resource group $RG"
az group create --name "$RG" --location "$LOCATION" -o none

# ---------- Keep the secrets from last time, or make new ones ----------
APP_NAME="$(az webapp list --resource-group "$RG" --query "[0].name" -o tsv 2>/dev/null || true)"
JWT=""; DBPASS=""; TAG="latest"
if [[ -n "$APP_NAME" ]]; then
  say "Found the app $APP_NAME; keeping its database password and login key"
  settings="$(az webapp config appsettings list --resource-group "$RG" --name "$APP_NAME" -o json)"
  JWT="$(jq -r '.[] | select(.name == "Jwt__Key") | .value' <<< "$settings")"
  DBPASS="$(jq -r '.[] | select(.name == "ConnectionStrings__Default") | .value' <<< "$settings" | sed -n 's/.*Password=\([^;]*\);.*/\1/p')"
  image="$(az webapp config show --resource-group "$RG" --name "$APP_NAME" --query linuxFxVersion -o tsv)"
  TAG="${image##*:}"
fi
[[ -n "$JWT" ]] || JWT="$(openssl rand -base64 48 | tr -d '\n')"
# Upper case, lower case and digits, nothing that needs escaping.
[[ -n "$DBPASS" ]] || DBPASS="Bf$(openssl rand -hex 20)"

params="$(mktemp)"
chmod 600 "$params"
trap 'rm -f "$params"' EXIT
jq -n --arg jwt "$JWT" --arg db "$DBPASS" --arg tag "$TAG" --arg app "$APP_NAME" '{
  "$schema": "https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#",
  contentVersion: "1.0.0.0",
  parameters: ({ jwtKey: { value: $jwt }, dbPassword: { value: $db }, imageTag: { value: $tag } }
    + (if $app == "" then {} else { appName: { value: $app } } end))
}' > "$params"

# ---------- The app, database, storage and registry ----------
say "Creating or updating the app, database, storage and registry (about 10 minutes the first time)"
az deployment group create --resource-group "$RG" --name buildfree \
  --template-file "$HERE/main.bicep" --parameters "@$params" -o none
outputs="$(az deployment group show --resource-group "$RG" --name buildfree --query properties.outputs -o json)"
out() { jq -r ".$1.value" <<< "$outputs"; }
APP_NAME="$(out appName)"; APP_URL="$(out appUrl)"; REGISTRY="$(out registryName)"

# ---------- Spending alert ----------
say "Monthly spending alert"
if az deployment group create --resource-group "$RG" --name buildfree-budget \
     --template-file "$HERE/budget.bicep" \
     --parameters amount="$BUDGET" emails="[\"$EMAIL\"]" startDate="$(date -u +%Y-%m-01)" -o none 2>/tmp/budget-error; then
  echo "Emails go to $EMAIL at 50%, 80% and 100% of \$$BUDGET a month."
else
  echo "WARNING: couldn't set up the spending alert:"
  sed 's/^/  /' /tmp/budget-error | head -5
  echo "  Everything else is fine. Check spending at https://www.microsoftazuresponsorships.com instead."
fi

# ---------- A login for GitHub's deploys ----------
say "Login for GitHub's deploys ($DEPLOYER)"
CLIENT_ID="$(az ad app list --display-name "$DEPLOYER" --query "[0].appId" -o tsv)"
if [[ -z "$CLIENT_ID" ]]; then
  CLIENT_ID="$(az ad app create --display-name "$DEPLOYER" --query appId -o tsv)"
fi
az ad sp show --id "$CLIENT_ID" -o none 2>/dev/null || az ad sp create --id "$CLIENT_ID" -o none
SP_ID="$(az ad sp show --id "$CLIENT_ID" --query id -o tsv)"

# GitHub may deploy only from the main branch of this repository.
if [[ -z "$(az ad app federated-credential list --id "$CLIENT_ID" --query "[?name=='github-main'].name" -o tsv)" ]]; then
  cred="$(mktemp)"
  jq -n --arg subject "repo:$REPO:ref:refs/heads/main" '{
    name: "github-main",
    issuer: "https://token.actions.githubusercontent.com",
    subject: $subject,
    description: "BuildFree deploys from GitHub Actions (main branch only)",
    audiences: ["api://AzureADTokenExchange"]
  }' > "$cred"
  az ad app federated-credential create --id "$CLIENT_ID" --parameters "@$cred" -o none
  rm -f "$cred"
fi

# It can push images to the registry and switch the app's image. Nothing else.
grant() {
  local role="$1" scope="$2"
  if [[ -n "$(az role assignment list --assignee "$SP_ID" --role "$role" --scope "$scope" --query "[0].id" -o tsv)" ]]; then return; fi
  for i in 1 2 3 4 5 6; do
    if az role assignment create --assignee-object-id "$SP_ID" --assignee-principal-type ServicePrincipal \
         --role "$role" --scope "$scope" -o none 2>/dev/null; then return; fi
    sleep 15   # a brand-new login takes a moment to show up everywhere
  done
  echo "Couldn't give $DEPLOYER the $role role. Run this script again in a few minutes."; exit 1
}
grant AcrPush "$(az acr show --name "$REGISTRY" --query id -o tsv)"
grant "Website Contributor" "$(az webapp show --resource-group "$RG" --name "$APP_NAME" --query id -o tsv)"

# ---------- What GitHub needs ----------
VARS=(
  "AZURE_CLIENT_ID=$CLIENT_ID"
  "AZURE_TENANT_ID=$TENANT_ID"
  "AZURE_SUBSCRIPTION_ID=$SUB_ID"
  "AZURE_RESOURCE_GROUP=$RG"
  "AZURE_WEBAPP_NAME=$APP_NAME"
  "AZURE_REGISTRY_NAME=$REGISTRY"
)
say "GitHub settings"
if command -v gh > /dev/null && gh auth status > /dev/null 2>&1 && gh repo view "$REPO" > /dev/null 2>&1; then
  for v in "${VARS[@]}"; do gh variable set "${v%%=*}" --body "${v#*=}" --repo "$REPO"; done
  echo "Saved in $REPO's Actions variables."
else
  echo "In GitHub, open $REPO > Settings > Secrets and variables > Actions > Variables,"
  echo "and add these six (New repository variable). None of them is a password."
  echo
  for v in "${VARS[@]}"; do printf '  %-22s %s\n' "${v%%=*}" "${v#*=}"; done
fi

say "Done"
echo "BuildFree's address: $APP_URL"
echo "It shows an error until the first deploy. In GitHub: Actions > Deploy to Azure > Run workflow."
echo "After that, every change merged into main goes live by itself once its checks pass."
