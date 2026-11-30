# Direct One-Click Deployment Guide - Lokesh Motors

This application is ready to deploy directly to the cloud so it runs 24/7 without needing your laptop to be on.

---

## OPTION 1: Render.com (Recommended - 100% Free & Simplest)

We created a `render.yaml` blueprint in your project. Render will read this file and set up everything (Web server + WebSocket + Persistent disk + HTTPS) automatically.

### Step-by-Step:
1. Initialize git and commit:
   ```powershell
   git init
   git add .
   git commit -m "Initial commit for Lokesh Motors"
   ```
2. Create a repository on [GitHub](https://github.com/new) named `lokesh-motors`.
3. Push your code to GitHub:
   ```powershell
   git branch -M main
   git remote add origin https://github.com/<YOUR_GITHUB_USERNAME>/lokesh-motors.git
   git push -u origin main
   ```
4. Go to **[dashboard.render.com](https://dashboard.render.com)** and log in with GitHub.
5. Click **New +** -> **Blueprint**.
6. Select your `lokesh-motors` repository.
7. Render will automatically detect [render.yaml](file:///c:/Users/ADMIN/OneDrive/Desktop/lokesh%20motors%20app/render.yaml) and click **Apply**.
8. Within 2-3 minutes, Render gives you a live permanent address:
   `https://lokesh-motors.onrender.com`

---

## OPTION 2: Railway.app (Zero-Config Direct Deploy)

We created [railway.json](file:///c:/Users/ADMIN/OneDrive/Desktop/lokesh%20motors%20app/railway.json) and [Dockerfile](file:///c:/Users/ADMIN/OneDrive/Desktop/lokesh%20motors%20app/Dockerfile).

1. Push your code to GitHub.
2. Go to **[railway.app](https://railway.app)** and log in with GitHub.
3. Click **New Project** -> **Deploy from GitHub repo**.
4. Select `lokesh-motors`.
5. Click **Add a Volume** (mount path `/app/data`) so your database never gets lost.
6. Click **Generate Domain**. You will get an instant live HTTPS link!

---

## OPTION 3: Fly.io

We created [fly.toml](file:///c:/Users/ADMIN/OneDrive/Desktop/lokesh%20motors%20app/fly.toml).

Run:
```powershell
fly launch
fly deploy
```

---

## Once Deployed:
1. Open the URL on your mobile phone (e.g. Chrome / Safari).
2. Tap **Install App** (or **Add to Home screen**).
3. Log in with your admin credentials.
4. Add your shop workers under **Staff Management**.
5. Your shop workers can install the app on their phones using the exact same link and log in with their staff accounts.
6. All changes sync in real-time across all devices on any network, even with your laptop turned off!
