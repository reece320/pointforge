# Deploying PointForge

The website is at **https://reece320.github.io/pointforge/** and the app at **https://reece320.github.io/pointforge/app/**. Both are static, hosted on GitHub Pages; the app installs and works offline.

Every push to `main` runs the tests, rebuilds the device library and, if everything passes, publishes the app. Pull requests run the tests only. It's free.

The repository is public, so the app and its device library can be opened by anyone with the link. To restrict it later, make the repository private and host it behind a sign-in. Cloudflare Pages with Cloudflare Access works for this, and is free for up to 50 users.

## One-time setup

In the repository on GitHub: Settings → Pages → Build and deployment → Source: **GitHub Actions**. Then Actions → **Test and deploy** → Run workflow (or push any change).

## Installing on devices

Open the link, then:

- **Android / Chrome / Edge:** menu → **Install app** (or the install icon in the address bar).
- **iPhone / iPad:** Safari → Share → **Add to Home Screen**.
- **Windows / Mac laptop:** Chrome or Edge → install icon in the address bar.

Open it once with signal. After the bar says "PointForge now works offline on this device", it works with no signal: jobs, the library, exports and the address tools.

## Updates

- Push to `main` (or merge a pull request) → tests → deploy, about 3 minutes. GitHub Pages caches files for up to 10 minutes, so allow that before checking.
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

- AI reading of datasheets. "Paste a table" covers it. Adding AI back needs a small server holding an Anthropic API key (GitHub Pages can't keep a secret), plus the approval in open item O9.
- Shared live data between devices (jobs, verifications). That needs a database; see Stage 2 in the hosting notes.

The claude.ai artifact build still works from the same code: it uses claude.ai storage and AI when opened there.
