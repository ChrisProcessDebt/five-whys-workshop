# Five Whys Workshop & Living Company Process System — Documentation

Welcome to the engineering and deployment documentation for **Five Whys · Five Hows · Five Whos** (`five-whys-workshop`).

> **Core Philosophy:** *"It's not your people, it's your process."*  
> **UI Vocabulary Rule:** Never display developer jargon (`git`, `branch`, `commit`, `PR`, `merge`) in the UI. Use executive/Main Street business terminology (**Company Main Line**, **Workstreams**, **Work Tracks**, **Progress Check-In**, **Approval**, **Adopted into Process**, **Ruled Out**).

---

## Documentation Index

| Document | Purpose |
| :--- | :--- |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Codebase directory map, component responsibilities, services, and key engineering invariants. |
| [DATA_MODEL.md](./DATA_MODEL.md) | Cloud Firestore collections, TypeScript schemas, approval/lineage rules, and Security Rules checklist. |
| [BUILD_AND_DEPLOY.md](./BUILD_AND_DEPLOY.md) | Local development, production build, Firebase Hosting & Firestore Rules deployment, and release checklist. |
| [DEPLOYMENTS.md](./DEPLOYMENTS.md) | Chronological release and deployment log (update on every deploy). |

---

## Quick Reference

- **Live Production URL:** https://five-whys-workshop.web.app
- **Firebase Console:** https://console.firebase.google.com/project/five-whys-workshop/overview
- **Firebase Project ID:** `five-whys-workshop`
- **Firestore Database:** `five-whys-db` (Enterprise edition, `nam5`)
- **GitHub Repository:** `https://github.com/ChrisProcessDebt/five-whys-workshop.git` (`main` branch)
- **Local Source of Truth:** `C:\dev\five-whys-workshop`

### Tech Stack
- **Frontend:** React 19, TypeScript 5.7, Vite 6, Tailwind CSS v4, Lucide Icons
- **AI:** `@google/genai` (`gemini-2.5-flash` with strict JSON `responseSchema` + local fallback)
- **Backend:** Firebase Authentication (Google Sign-In, Email/Password, Anonymous), Cloud Firestore (`five-whys-db`), Firebase Hosting (SPA)
