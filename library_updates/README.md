# Library updates from site

Technicians save an updates file in the app (Device library → "Save updates file") and send it to a lead.

To publish it to everyone:

1. Open the file and check it. It lists new devices, points verified on site, and change requests.
2. Add it to this folder (on GitHub: Add file → Upload files) and commit. A pull request lets a second person review it.
3. The deploy rebuilds the library. New devices and verified points reach every technician on their next app update.

Change requests are never applied automatically. The build log lists them: make the correction in `backend/pointforge/library/seed.py` (`LEGACY_FIXES`) or edit the device in `library/base.json`.
