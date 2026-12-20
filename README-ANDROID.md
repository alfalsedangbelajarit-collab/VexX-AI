# VexX AI — Android build (GitHub Actions)

This repository builds the existing VexX AI React/Vite app into a **debug Android APK** using GitHub Actions. Android/Gradle compilation runs on GitHub's Ubuntu runner, not on the phone.

## 1. Upload the project to GitHub

Extract the ZIP, create or open a GitHub repository, and upload the project files including the hidden `.github` folder. Keep `package.json`, `vite.config.ts`, `capacitor.config.ts`, `src/`, `server.ts`, `server/`, and `public/` at the repository root.

## 2. Build the APK

1. Push the files to the `main` or `master` branch, or open **Actions → Build VexX AI Android APK → Run workflow**.
2. Wait for the workflow to finish. A failed type-check or test stops the APK build so errors are not hidden.
3. Open the successful workflow run, scroll to **Artifacts**, and download `VexX-AI-debug-apk`.
4. Extract the downloaded artifact ZIP. Install `app-debug.apk` on the Android phone.

## 3. Termux commands (phone workflow)

Install Git and Node.js in Termux, then run:

```bash
pkg update && pkg upgrade -y
pkg install git nodejs -y
cd ~/storage/downloads
 git clone YOUR_GITHUB_REPOSITORY_URL vexx-ai
cd vexx-ai
git status
```

After editing files, send them to GitHub:

```bash
git add .
git commit -m "Prepare VexX AI Android build"
git push
```

The APK compilation itself is performed by GitHub Actions.

## 4. Important backend requirement

The APK packages the web interface. It does **not** run the Express backend (`server.ts`) inside Android. VexX AI's Gemini chat, key-management, document, TTS, and authentication API routes use `/api/...`; those routes require the Express server to be deployed to a public HTTPS host.

If the frontend is configured to call a separately hosted API, set the GitHub repository variable `VITE_API_BASE_URL` to that backend's HTTPS base URL (no trailing slash). The current source still uses relative `/api/...` paths, so setting this variable alone does not yet redirect those requests. Until an API-base integration is added and the backend is deployed, the APK can install and display the interface, but server-backed features will not work from the packaged app.

Do not put Gemini private keys, Firebase Admin credentials, or encryption secrets in `VITE_*` variables: Vite embeds those values in the client bundle. Keep private secrets in the backend host's secret manager.

## 5. Build type

This workflow creates an unsigned **debug APK** suitable for installation/testing. It is not a Play Store release build. A signed release APK/AAB needs a keystore and GitHub Actions secrets, which should be configured separately after the debug build succeeds.
