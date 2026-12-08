# Deploying Macro Counter

This guide is for the owner. It sets up the identity database on **Supabase** and the app on **Azure
App Service** (research R12 and R15 in `specs/003-auth-security-foundations/research.md`). Nothing
here goes in the repository: every secret lives in Supabase, App Service settings or Key Vault, and
your password manager.

Before inviting anyone other than yourself, complete the security review in the last section
(Constitution: Governance).

## 1. Supabase (identity, security and activity data)

1. **Create a project** in the region closest to where the app will run. Turn on **MFA on your
   Supabase account**: anyone with access to it controls every account in the app.
2. **Turn off the Data API** (Project Settings → API). The app never uses it, so nothing in the
   database is reachable through PostgREST. The tables also sit in the private `macro` and
   `macro_data` schemas with row-level security as a second layer.
3. **Enable `pg_cron`** (Database → Extensions). This lets the migration schedule the daily
   retention purge, which also removes entry history after 90 days. Without it, nothing is purged:
   history and deleted food data would stay until you run `select macro_admin.purge_expired();`.
4. **Download the root certificate** (Database Settings → SSL Configuration) and save it as
   `backend/MacroCounter.Api/certs/supabase-root-ca.crt`. It is public, not a secret, and is
   committed so `SSL Mode=VerifyFull` can check the server.
5. **Apply the migrations** as the owner (`postgres`). Generate the idempotent script:

   ```powershell
   dotnet tool install --global dotnet-ef   # once; skip if `dotnet ef --version` already works
   dotnet ef migrations script --idempotent --project backend/MacroCounter.Api --output migrate.sql
   ```

   Paste `migrate.sql` into the SQL editor and run it. Running it again later only applies new
   migrations. Then delete the local `migrate.sql`.
6. **Create the app's database login.** Generate a long random password and keep it in your
   password manager. In the SQL editor:

   ```sql
   create role macro_app login password '<long random password>';
   select macro_admin.grant_app_role('macro_app');
   ```

   `macro_app` can read and update sign-in data, but it **cannot create, rename, promote or
   re-enable accounts**, and it can only add audit rows, never read or change them
   (`specs/003-auth-security-foundations/data-model.md`). It can never delete activity data, and it
   sees only the rows of the user each request is for
   (`specs/007-cross-device-sync/data-model.md`). Migrations re-grant existing roles; for a role
   added later, run `select macro_admin.grant_app_role('<role>');`.
7. **Restrict network access** (Database Settings → Network Restrictions) to the App Service's
   outbound IP addresses (step 2.3) and your own IP.
8. **Invite yourself:** `select macro_admin.invite_user('<you>', 'owner');`. Keep the printed code
   for your first sign-in. From now on, the owner runbook in
   `specs/003-auth-security-foundations/contracts/owner-procedures.md` covers adding and managing
   people.

The connection string the app uses (Supavisor **session** pooler, IPv4):

```text
Host=aws-0-<region>.pooler.supabase.com;Port=5432;Database=postgres;Username=macro_app.<project-ref>;Password=<macro_app password>;SSL Mode=VerifyFull;Root Certificate=certs/supabase-root-ca.crt
```

**Backups and removal.** Removing someone with `macro_admin.delete_user` deletes their activity data
from the database at once. Supabase keeps daily backups for at most 7 days (none on the free plan),
and point-in-time recovery stays off, so their data is fully gone after 7 days.

## 2. Azure App Service (one instance)

1. **Create the app:** Linux, .NET 10, plan **B1**, in the same region as Supabase. Step by step,
   with the Key Vault and a cost alert: `docs/azure-app-service.md`.
   - Settings → Configuration: **Always On** on, **HTTPS Only** on, minimum TLS 1.2, FTP state
     **Disabled**.
   - Scale out: **1 instance**. The per-IP and per-minute rate limits are kept in memory, so more
     instances would multiply them. The AI quotas are safe with any number of instances because
     they live in the database.
2. **Create the Data Protection certificate.** It encrypts the key ring that protects sessions,
   CSRF tokens and **every authenticator secret**. Keep the PFX and its password safe in your
   password manager. If it is lost, everyone is signed out and every account needs
   `macro_admin.reset_user`. In PowerShell:

   ```powershell
   $cert = New-SelfSignedCertificate -Subject 'CN=MacroCounter Data Protection' -KeyExportPolicy Exportable `
       -KeyAlgorithm RSA -KeyLength 3072 -NotAfter (Get-Date).AddYears(5) -CertStoreLocation Cert:\CurrentUser\My
   $password = Read-Host -AsSecureString 'PFX password'
   Export-PfxCertificate -Cert $cert -FilePath .\dp.pfx -Password $password | Out-Null
   [Convert]::ToBase64String([IO.File]::ReadAllBytes('.\dp.pfx')) | Set-Clipboard   # paste into Key Vault
   Remove-Item .\dp.pfx; Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)"
   ```

3. **Note the outbound IPs** (Networking → Outbound addresses) for the Supabase network restriction.
4. **App settings.** Prefer Key Vault references, for example
   `@Microsoft.KeyVault(SecretUri=...)`, for every secret:

   | Setting | Value |
   |---|---|
   | `ASPNETCORE_ENVIRONMENT` | `Production` |
   | `ASPNETCORE_FORWARDEDHEADERS_ENABLED` | `true` |
   | `AllowedHosts` | your host name, e.g. `<app>.azurewebsites.net` (never `*`) |
   | `Security__AllowedOrigins__0` | `https://<app>.azurewebsites.net` |
   | `ConnectionStrings__Identity` | the connection string from step 1 (secret) |
   | `DataProtection__CertificatePfxBase64` | the base64 PFX (secret) |
   | `DataProtection__CertificatePassword` | its password (secret) |
   | `Anthropic__ApiKey` | your Anthropic API key (secret) |
   | `Limits__Ai__GlobalMonthly` | `285` (a $100 monthly worst case: 285 × $0.35) |
   | `Limits__Ai__GlobalDaily` | `40` (a $14 daily worst case, so one day can't use up the month) |

   The app **refuses to start** in Production if `AllowedHosts` is `*` or missing, if no allowed
   origin is set, if the connection is not `SSL Mode=VerifyFull`, or if the Data Protection
   certificate is missing. At startup it logs the worst-case AI spend its limits allow. With the
   settings above that is $14.00 a day and $99.75 a month; check that the log says so. The built-in
   defaults (200 a day, 3,000 a month) allow about $70 a day and $1,050 a month, so don't leave
   these two settings out. The owner's budget is $100 a month (raised from $25). To raise it, set
   `GlobalMonthly` to the budget divided by `Limits__Ai__WorstCaseCostPerRequestUsd`, rounded down.

   Also set a **$100 monthly spend limit** for the API key's workspace in the Claude Console. It is
   the backstop if the app's worst-case estimate is ever wrong, for example if a retried call
   is billed twice (research R8).

## 3. Build and deploy

**Migrate first, then deploy.** New code expects the new tables, and every migration so far works
with the app version before it. For an update, repeat step 1.5, then run the commands below.

```powershell
npm --prefix frontend ci
npm --prefix frontend run build                    # writes the app into backend/MacroCounter.Api/wwwroot
dotnet publish backend/MacroCounter.Api -c Release -o publish
tar -a -c -f app.zip -C publish .                 # not Compress-Archive: see below
az webapp deploy --resource-group <group> --name <app> --src-path app.zip --type zip --clean true
Remove-Item -Recurse publish, app.zip
```

Use `tar` (built into Windows 10 and later), not `Compress-Archive`. Windows PowerShell 5.1's
`Compress-Archive` writes `\` between folder names, and the Linux host can't unpack those: the
deploy fails with `rsync ... failed to stat "/home/site/wwwroot/wwwroot\sw.js"`. `--clean true`
removes files left behind by an earlier or failed deploy.

The owner's invite code from step 1.8 expires after 72 hours. If it has expired, sign-in fails
with the same message as a wrong password: run `select macro_admin.reset_user('<you>');` for a new
code.

Then sign in as the owner with the code from step 1.8.

### Meal entries (feature 009, migration `MealEntries`)

This migration turns every entry into a meal of 1 to 30 foods (an `items` jsonb column). It works with the app
version before it: a trigger fills `items` for anything the old code writes, so migrate first and deploy after,
as for any update.

1. **Back up first.** Down cannot undo meals with more than one food: it refuses while any exist, so the only way
   back after people have logged meals is the backup.
2. Generate and apply the idempotent script (step 1.5). It adds `items`, back-fills one-food meals from the old
   columns, and installs the expand-window trigger.
3. Deploy. Open devices upgrade their local database on their next load and keep working offline.
4. Check with the owner account: log a meal of several foods, re-add it from Recent meals, and see it on a second
   device.
5. In a **later** release, after this one is deployed everywhere, ship `DropLegacyEntryColumns`. It drops the
   trigger, `macro_data.entry_items_from_legacy()` and the 8 old columns from `log_entries` and `entry_versions`
   (specs/009-meal-entries/research.md R4).

## 4. Before inviting anyone else

1. Run the production smoke check, quickstart **V12**
   (`specs/003-auth-security-foundations/quickstart.md`). It covers the HTTPS redirect, every
   protective header, refusing a foreign origin, refusing an unknown host, and `macro_app` being
   unable to insert users.
2. Run `/security-review` on the branch and an OWASP ASVS Level 2 checklist pass
   (`specs/003-auth-security-foundations/checklists/asvs-l2.md`). Resolve each finding, or record a
   written risk acceptance in `plan.md`.
3. Tell each friend what is sent to Claude, that their log is stored on your server where you can
   read it, and that you run it. The app also shows this during their first-time setup, and to
   existing users before their first sync.
