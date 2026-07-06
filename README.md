# Liver Department — Frontend

The real, deployable version of the app (Screens 1–8), built with Vite + React.
This replaces the Claude artifact preview — artifacts run in a sandbox that
blocks calls to outside servers, which is why "Couldn't reach the server"
showed up when testing against the live backend. A real deployed site doesn't
have that restriction.

## Local testing (optional)

```bash
npm install
npm run dev
```

Opens at `http://localhost:5173`. This talks to whatever `API_BASE` is set to
in `src/App.jsx` (already pointed at your live Render backend).

## Deploy (same pattern as the backend)

### 1. Push to GitHub

```bash
cd liver-frontend
git init
git add .
git commit -m "Initial frontend"
git branch -M main
git remote add origin https://github.com/<your-username>/liver-frontend.git
git push -u origin main
```

(Create the empty `liver-frontend` repo on GitHub first, same way you did for
the backend.)

### 2. Deploy on Render using the included Blueprint

1. On **render.com**, click **New +** → **Blueprint**
2. Select the `liver-frontend` repo
3. Render reads `render.yaml` and sets it up as a **Static Site** automatically
   — no environment variables needed this time, since `API_BASE` is already
   baked into the code
4. Click **Deploy**

When it finishes, you'll get a URL like:
```
https://liver-dept-app.onrender.com
```

**That's the link to share with your 5 colleagues.** Opening it on a phone
and choosing "Add to Home Screen" (Safari) or "Add to Home screen" (Chrome)
gives it an app-like icon and full-screen feel, no App Store needed.

## If you change the backend URL later

Edit `API_BASE` near the top of `src/App.jsx`, then push the change to GitHub
— Render redeploys automatically on every push to `main`.
