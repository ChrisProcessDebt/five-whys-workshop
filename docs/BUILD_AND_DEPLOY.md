# Build & Deployment Runbook

All commands below assume the active repository at **`C:\dev\five-whys-workshop`**.

> **Important CLI Rule:** Always invoke the Firebase CLI via `npx -y firebase-tools@latest ...` rather than a globally installed `firebase` binary.

---

## 1. Local Development

```powershell
cd C:\dev\five-whys-workshop
npm install
npm run dev
```

- Starts the Vite dev server (default `http://localhost:5173`).
- Required `.env.local` (gitignored — copy from `.env.example` and fill in your Firebase Web App config):
  ```env
  VITE_FIREBASE_API_KEY=your_firebase_web_api_key
  VITE_FIREBASE_AUTH_DOMAIN=five-whys-workshop.firebaseapp.com
  VITE_FIREBASE_PROJECT_ID=five-whys-workshop
  VITE_FIREBASE_STORAGE_BUCKET=five-whys-workshop.firebasestorage.app
  VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
  VITE_FIREBASE_APP_ID=your_firebase_app_id
  VITE_FIREBASE_MEASUREMENT_ID=your_measurement_id
  VITE_GEMINI_API_KEY=optional_gemini_key
  ```
  *(Users can also enter a runtime Gemini API key directly in the top bar **Gemini Key** button; it is stored in `localStorage`.)*

---

## 2. Production Build & Type Check

Always run a full TypeScript + Vite production build before deploying:

```powershell
npm --prefix C:\dev\five-whys-workshop run build
```

This runs `tsc -b && vite build` and outputs the SPA bundle into `C:\dev\five-whys-workshop\dist`.

---

## 3. Firebase CLI Authentication

If a deploy fails with `Authentication Error: Your credentials are no longer valid`:

```powershell
npx -y firebase-tools@latest login --reauth
```

- Sign in as **`chris@processdebt.com`**.
- In headless environments where localhost callback isn't available, Firebase prints a URL + session ID; complete login with:
  ```powershell
  npx -y firebase-tools@latest login <authorizationCode>
  ```

---

## 4. Deploying to Firebase

### Deploy Hosting Only (Frontend Changes)
```powershell
npx -y firebase-tools@latest deploy --only hosting --project five-whys-workshop --config C:\dev\five-whys-workshop\firebase.json
```

### Deploy Firestore Security Rules Only (Schema / Permission Changes)
```powershell
npx -y firebase-tools@latest deploy --only firestore:rules --project five-whys-workshop --config C:\dev\five-whys-workshop\firebase.json
```

### Deploy Both Hosting and Firestore Rules Together
```powershell
npx -y firebase-tools@latest deploy --only hosting,firestore:rules --project five-whys-workshop --config C:\dev\five-whys-workshop\firebase.json
```

> **Note on GitHub Actions Auto-Deploy:** The GCP organization enforces `constraints/iam.managed.disableServiceAccountKeyCreation`, which blocks `firebase init hosting:github` from creating static service account JSON keys. Deploy manually using the CLI commands above (or configure Workload Identity Federation in GCP if automated CI deploys are needed later).

---

## 5. Git & GitHub Workflow

```powershell
git -C C:\dev\five-whys-workshop status
git -C C:\dev\five-whys-workshop add <files>
git -C C:\dev\five-whys-workshop commit -m "Clear description of change"
git -C C:\dev\five-whys-workshop push
```

- Remote `origin`: `https://github.com/ChrisProcessDebt/five-whys-workshop.git` (`main` branch).

---

## 6. Standard Release Checklist (Update on Every Deploy)

1. [ ] Verify no `undefined` values are written to Firestore documents.
2. [ ] If new top-level Firestore fields were added, update `firestore.rules` (`hasOnlyAllowedFields`) and `docs/DATA_MODEL.md`.
3. [ ] Run `npm --prefix C:\dev\five-whys-workshop run build` and confirm 0 TypeScript / Vite errors.
4. [ ] Deploy `firestore:rules` (if changed) and `hosting` to `five-whys-workshop`.
5. [ ] Add a new entry at the top of [`docs/DEPLOYMENTS.md`](./DEPLOYMENTS.md) with the date, commit hash, summary of changes, and deployed targets.
6. [ ] Commit and push code + updated docs to `origin/main`.
7. [ ] Hard-refresh https://five-whys-workshop.web.app (`Ctrl+Shift+R`) and smoke-test the change.
