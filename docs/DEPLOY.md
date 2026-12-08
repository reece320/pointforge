# Deploying PointForge

The app is a static, installable web app. GitHub holds the code; every push to `main` runs the tests and, if they pass, publishes the app to Cloudflare Pages. Cloudflare Access puts a sign-in in front of it so only your people can open it.

Cost: free (Cloudflare Pages and Access are free for up to 50 users).

## One-time setup (about 20 minutes)

### 1. Cloudflare account and API token

1. Sign up at dash.cloudflare.com (free plan).
2. Copy your **Account ID**: Workers & Pages → Overview, right-hand side.
3. Create a token: My Profile → API Tokens → Create Token → **Custom token**:
   - Permissions: Account → **Cloudflare Pages** → **Edit**
   - Account resources: your account
   - Copy the token (it is shown once).

### 2. Add the secrets to GitHub

In `reece320/pointforge` on GitHub: Settings → Secrets and variables → Actions → New repository secret:

| Name | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | the token from step 1 |
| `CLOUDFLARE_ACCOUNT_ID` | the Account ID from step 1 |

Then Actions → **Test and deploy** → Run workflow. When it finishes, the app is at `https://pointforge.pages.dev`.

### 3. Lock it to your team (Cloudflare Access)

Until this is done, anyone with the link can open the app and read the device library.

1. Cloudflare dashboard → Zero Trust (choose the free plan; pick any team name).
2. Access → Applications → Add an application → **Self-hosted**.
3. Application domain: `pointforge.pages.dev`. Add a second one: `*.pointforge.pages.dev` (preview builds).
4. Policy: Action **Allow**, Include → **Emails ending in** → `@yourcompany.com` (or list individual emails).
5. Login method: **One-time PIN** works with no setup (a code is emailed). If you use Microsoft 365, add **Azure AD** under Settings → Authentication so people sign in with their work account.

Technicians sign in once per device; the session lasts 30 days by default (Access → Applications → your app → Session duration).

## Installing on devices

Open the link and sign in, then:

- **Android / Chrome / Edge:** menu → **Install app** (or the install icon in the address bar).
- **iPhone / iPad:** Safari → Share → **Add to Home Screen**.
- **Windows / Mac laptop:** Chrome or Edge → install icon in the address bar.

Open it once with signal. After the bar says "PointForge now works offline on this device", it works with no signal: jobs, the library, exports and the address tools.

## Updates

- Push to `main` (or merge a pull request) → tests → deploy, about 3 minutes.
- Open apps check for a new version hourly and on launch, and show **Update now**. Jobs are kept.
- A pull request runs the tests but does not deploy.

## Where data lives

| Data | Where |
|---|---|
| Device library | In the repository; built into the app |
| Jobs | On each device (browser storage). Export the XLSX to share or archive a job |
| New devices, site verifications, change requests | On the device until the technician saves an **updates file** and a lead commits it to `library_updates/` (see that folder's README) |

Clearing the browser's site data, or uninstalling the app, deletes that device's jobs. The app asks the browser to keep its storage, but export the as-built XLSX when a job closes.

## Not in this version

- AI reading of datasheets. "Paste a table" covers it. Adding AI back needs a small Cloudflare function holding an Anthropic API key, plus the approval in open item O9.
- Shared live data between devices (jobs, verifications). That needs a database; see Stage 2 in the hosting notes.

The claude.ai artifact build still works from the same code: it uses claude.ai storage and AI when opened there.
