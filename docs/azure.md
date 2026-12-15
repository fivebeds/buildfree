# Putting BuildFree on Azure

This puts BuildFree online for CHCO on Microsoft Azure, paid for by the nonprofit Azure grant ($2,000 a year in credits). It takes about 30 minutes, mostly waiting. You do it once; after that, every change merged into `main` goes live by itself.

**Who does it:** the person who activated the Azure grant (Kyle, `kyle@chcorganization.onmicrosoft.com`), because the grant's subscription is in his account. He also needs access to the GitHub repository.

## What it sets up

Everything goes in one resource group called `buildfree`, in West US 2 (close to San Diego):

| What | Size | What it's for |
|---|---|---|
| App Service | Basic B1, Linux, always on | Runs BuildFree (the web app and the API) with https |
| Azure Database for PostgreSQL | Burstable B1ms, 32 GB | The data. Backed up every day, backups kept 7 days |
| Storage account | Standard, locally redundant | Photos and job files, private. A deleted file can be brought back for 14 days |
| Container registry | Basic | Keeps the versions of BuildFree that GitHub builds |
| Spending alert | $100 a month | Emails at 50%, 80% and 100%, and if Azure forecasts going over |

All of these are Microsoft's own services, which the grant covers. Expect roughly $30 to $40 a month, well inside the grant's $166 a month; check the real number in the portal after the first month (Cost Management). The alert never stops anything, it only emails.

Nothing has a password you need to keep: the database password and login key are made randomly by the setup script and saved only in the app's settings. The app reaches the photos and the registry with its own Azure identity (no storage keys), and GitHub deploys without any Azure password (Azure trusts only the `main` branch of this repository).

## Before you start

1. **The grant is active.** In [portal.azure.com](https://portal.azure.com), signed in as Kyle, search for **Subscriptions**. You should see one called something like "Azure Sponsorship", state Active. If not, finish activating the grant from the email Microsoft sent, or from the Nonprofit Hub (Offers > Azure $2,000 Sponsorship > Activate).
2. **You can sign in to GitHub** with an account that can open `fivebeds/buildfree`.

## Step 1: Open Cloud Shell

In [portal.azure.com](https://portal.azure.com), click the **>_** button at the top of the page (Cloud Shell). Pick **Bash**. The first time, it asks how to store files: choose **No storage account required** (or let it create one; either works) and pick the Sponsorship subscription.

## Step 2: Get BuildFree's setup files

Cloud Shell already has the GitHub tool. Type these one at a time and follow what `gh auth login` asks (GitHub.com, HTTPS, log in with a web browser, then type the code it shows on the page it opens):

```bash
gh auth login
gh repo clone fivebeds/buildfree
cd buildfree
```

## Step 3: Run the setup

Use the email that should get the spending alerts:

```bash
bash infra/azure/setup.sh kyle@chcorg.net
```

It shows which subscription and region it will use and asks **Go ahead?** Type `y`. If you have more than one subscription it stops and lists them; run it again with the Sponsorship one, like:

```bash
SUBSCRIPTION="Azure Sponsorship" bash infra/azure/setup.sh kyle@chcorg.net
```

The first run takes about 10 to 15 minutes (the database is the slow part). It ends with **Done** and BuildFree's address, like `https://buildfree-abc123.azurewebsites.net`. Since you logged in to GitHub in step 2, it also saves the six settings GitHub needs; if it couldn't, it prints them with where to add them in GitHub (Settings > Secrets and variables > Actions > Variables). None of them is a password.

If it stops with an error saying a size isn't available in the region (it happens with some new subscriptions), run it again in West US 3:

```bash
LOCATION=westus3 bash infra/azure/setup.sh kyle@chcorg.net
```

## Step 4: The first deploy

In GitHub, open the repository's **Actions** tab, pick **Deploy to Azure** on the left, click **Run workflow** (branch `main`), then **Run workflow** again. In about 5 minutes it turns green and its summary says which version is live.

From now on you don't run it: every pull request merged into `main` deploys by itself once its checks pass.

## Step 5: Sign up

Open BuildFree's address. The first person to sign up owns that company, so sign up right away as CHCO (or the first contractor you're setting up). Everyone else joins by invite from inside the app.

## Your own address (app.chcorg.net)

Optional, about 15 minutes plus waiting for DNS:

1. In the portal, open the App Service (search for **App Services**, pick `buildfree-...`), then **Custom domains** > **Add custom domain**.
2. Domain provider: **All other domain services**. TLS/SSL certificate: **App Service Managed Certificate**. Domain: `app.chcorg.net`.
3. It shows two records to add where chcorg.net's DNS is managed: a **CNAME** (`app` pointing to `buildfree-....azurewebsites.net`) and a **TXT** (`asuid.app` with a long code). Add both there, wait a few minutes, click **Validate**, then **Add**. Azure makes and renews the certificate for free.

The `azurewebsites.net` address keeps working too.

## Turning on email

Without email, everything works; reset links and invites are copied and texted instead. To send them by email, Azure Communication Services can send from `no-reply@chcorg.net` (it's a Microsoft service, so the grant covers it). Once it's set up, add the settings from the README's "Email" section in the App Service under **Settings > Environment variables**, including `App__Url` (BuildFree's address). The app restarts by itself.

## Day to day

- **Is it up?** Open `https://<address>/api/health`. It says `ok` and which version is running.
- **Something's wrong:** in the App Service, **Log stream** shows what the app is printing right now. **Diagnose and solve problems** helps with crashes.
- **Undo a bad change:** on the pull request in GitHub, click **Revert**, then merge the revert. It deploys like any change.
- **Bring back data:** the database can be restored to any point in the last 7 days (in the database server, **Overview > Restore**; it makes a new server, so ask for help before switching the app to it). Deleted photos and files can be brought back for 14 days (in the storage account, **Containers > photos > Show deleted blobs**).
- **Spending:** Cost Management in the portal, or [microsoftazuresponsorships.com](https://www.microsoftazuresponsorships.com) for what's left of the grant.
- **Download everything:** the owner can download all of a company's data from inside BuildFree (Clients tab > Download everything) at any time.

## Every year

The grant runs from activation for a year, and unused credit doesn't carry over. Renew it in the Nonprofit Hub before it ends (you can renew up to 30 days early). If the credit runs out, Azure can stop the services until it's renewed, so keep an eye on the spending alert emails.

## Running the setup again

It's safe to run `bash infra/azure/setup.sh ...` again, for example to fix a setting or after changes to `infra/azure`. It keeps the same database password and login key, so no data or logins are lost, and it leaves the running version alone.
