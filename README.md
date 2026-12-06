# Project Tracker Voice PWA

Installable mobile & desktop Progressive Web App (PWA) for interacting with your Project Tracker Apps Script deployment by voice or text.

- **Configured Web App URL:** `https://script.google.com/a/macros/antifilms.in/s/AKfycbyXt6i1vvqjNO_HBd0uBy-VEeJOLzsTsn-_f8f0iRufnPA88BqkLjB-sJzfTWT30j8/exec`

## Included Files

- `index.html` — App shell & PWA meta tags
- `styles.css` — Acoustic Studio light/dark responsive UI
- `app.js` — Voice recognition, speech synthesis, Apps Script bridge client
- `sw.js` — Service worker for offline app-shell caching
- `manifest.webmanifest` — PWA install manifest & "Speak" shortcut
- `icon.svg`, `icon-192.png`, `icon-512.png` — App icons
- `.nojekyll` — Ensures GitHub Pages serves files directly

## Deploy to GitHub Pages

1. Create a new repository on GitHub (e.g. `pt-voice-pwa`).
2. Upload all files from this folder to the root of the `main` branch.
3. In your GitHub repository, go to **Settings → Pages**.
4. Under **Build and deployment**, select **Deploy from a branch**, choose **`main`** and **`/ (root)`**, then click **Save**.
5. Wait ~1 minute for GitHub Pages to publish your HTTPS URL:
   `https://<your-github-username>.github.io/<repo-name>/`

## Important: Allow Your GitHub Pages Origin in Project Tracker

In your Project Tracker Google Sheet **Config** tab, add your GitHub Pages origin (without a trailing slash or repo path) to `VOICE_PWA_ORIGINS`, for example:

```text
https://<your-github-username>.github.io
```

*(You can check the exact origin anytime inside the app by tapping **Setup** → **This App Origin** → **Copy**.)*

## Install on Mobile

- **Android (Chrome / Edge):** Open your GitHub Pages URL, sign in with your `@antifilms.in` Google account if prompted (tap **Connect Google Session** if third-party cookies block auto-connect), then tap **Install App** (or browser menu **⋮ → Install app / Add to Home screen**).
- **iPhone / iPad (Safari):** Open your GitHub Pages URL in Safari, tap **Share** (`□↑`), then choose **Add to Home Screen**.
