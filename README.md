# PointForge

Turns Modbus device documentation into ALC WebCTRL network point schedules: addresses, ref names and display names, ready to type into EIKON, plus a commissioning helper for checking values on site.

- `docs/PROJECT_SCOPE.md`: what the app is for (v0.3)
- `docs/BUILD_STATUS.md`: what is built
- `docs/DEPLOY.md`: GitHub Pages deploy, installing on devices
- `docs/WEBSITE_STRATEGY.md`: who the website is for, what it says, and why it looks the way it does
- `library_updates/`: site findings committed by leads, folded into the library on every build

## Layout

```
config/        ALC address grammar, naming profile, spares, equipment templates (YAML, read by both engines)
backend/       Python domain core + FastAPI + library seed migration + tests
scripts/       export_engine_cases.py: fixtures that keep the TS engine equal to Python
shared/        engine_cases.json (generated)
frontend/      React + Vite app (TS engine port, pages, export, document intake), served at /app/
site/          the public website (static + live demos using the app's engine), served at /
library/       base.json: the device library, cleaned for publication (the app's starting point)
```

## Backend

```bash
cd backend && pip install -r requirements.txt
python -m pytest -q
python -m pointforge.library.build              # library/base.json + library_updates/ -> frontend/public/data/library.json
uvicorn pointforge.api:app --reload
```

## Frontend

```bash
python -m pointforge.library.build      # from backend/: run once before the app or website
python scripts/export_engine_cases.py   # after any engine change
cd frontend && npm install
npx vitest run                          # parity + pipeline tests
npm run dev                             # local; jobs fall back to localStorage
npm run build                           # dist/ is the app (GitHub Pages or claude.ai artifact)
```

The published app uses the claude.ai artifact platform for storage (`db`), the signed-in user (`user`), document extraction (`sample`) and file saving (`downloads`). Run outside it, it falls back to the browser's local storage, and AI extraction is unavailable (the paste-a-table route still works).

## Website

```bash
cd site && npm install
npm run dev      # facts are recomputed from frontend/public/data/library.json on every build
npm run build
```

## Company documents

The company Modbus documents the library was built from are private and are not in this repository. `library/base.json` is the library made from them, with source details removed. To rebuild it, put the documents in `fixtures/` and `docs/` (both are git-ignored) and run `python -m pointforge.library.seed` from `backend/`.
