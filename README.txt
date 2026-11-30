======================================================================
VOCABULARY CARTOONS - OFFLINE FLASHCARD APPLICATION
======================================================================

CONTENTS OF THIS FOLDER
- index.html            Main flashcard web application
- style.css             Responsive mobile & desktop styles
- app.js                Learning modes, swipe/keyboard controls, storage
- vocabulary.json       Structured vocabulary database (580 words)
- vocabulary_data.js    Offline file:// companion loader for vocabulary.json
- images/               579 cropped cartoon illustrations for card fronts
- original_pages/       608 complete original PDF page images (WebP)
- extraction_report.txt Complete extraction manifest & quality audit
- manifest.json, sw.js  Offline PWA support files (for local server mode)
- README.txt            This guide

----------------------------------------------------------------------
1. OPENING ON WINDOWS CHROME
----------------------------------------------------------------------
Option A (Instant - No Server Needed):
  1. Extract Vocabulary_Flashcards.zip completely to a normal folder
     (do NOT open index.html from inside the compressed ZIP preview).
  2. Double-click index.html to open it in Google Chrome.
  3. Everything works offline immediately, including progress saving.

Option B (Recommended for PWA / App Mode):
  1. Open Command Prompt or PowerShell inside the Vocabulary_Flashcards folder.
  2. Run:
       python -m http.server 8000
  3. Open Chrome and go to:
       http://localhost:8000
  4. Optional: Click the "Install" icon in Chrome's address bar to save
     it as a standalone offline desktop app.

----------------------------------------------------------------------
2. USING OFFLINE ON ANDROID CHROME
----------------------------------------------------------------------
Android Chrome blocks local file:// sub-resource loading in many Android
versions, so running a tiny local server on your phone (or serving once
from your PC over Wi-Fi) is the cleanest offline setup:

Method 1 — Local Server Directly on Android (100% Offline, No PC Needed):
  1. Copy the extracted Vocabulary_Flashcards folder to your phone's
     internal storage (e.g., Download/Vocabulary_Flashcards).
  2. Install a lightweight local web server app (for example, Termux
     with Python, or "Simple HTTP Server" / "Web Server for Chrome").
  3. Point the server to the Vocabulary_Flashcards folder (e.g. in Termux:
       cd ~/storage/downloads/Vocabulary_Flashcards
       python -m http.server 8000
     )
  4. Open Android Chrome and visit: http://localhost:8000
  5. Tap Chrome Menu (three dots) -> "Add to Home screen" / "Install app".

Method 2 — Transfer & Install Over Same Wi-Fi From Windows PC:
  1. On Windows, run `python -m http.server 8000` inside Vocabulary_Flashcards.
  2. Find your PC's local IP (run `ipconfig`, e.g., 192.168.1.25).
  3. On Android Chrome (same Wi-Fi), open http://192.168.1.25:8000.

----------------------------------------------------------------------
3. LEARNING MODES
----------------------------------------------------------------------
MODE A: Sequential
  - Follows the exact original page order of PDF 1 (words 1–290),
    then continues through PDF 2 (words 291–580).
  - Swipe Right (or Right Arrow): Mark Remembered and move forward.
  - Swipe Left (or Left Arrow): Mark Difficult and move forward.
  - Difficult words are NEVER automatically repeated in this mode;
    every entry appears once per session.

MODE B: A–Z Random Groups
  - Words are grouped alphabetically (A through Z) and shuffled
    randomly inside each letter group at the start of a session.
  - Select any letter directly from the quick A–Z strip or the "A–Z"
    progress modal.
  - Swipe Right (or Right Arrow): Mark Remembered and remove from queue.
  - Swipe Left (or Left Arrow): Mark Difficult and send to the END of
    the current queue (never repeats immediately while other words remain).
  - Difficult words repeat after remaining words until marked Remembered.
  - Automatically advances to the next letter when a group is finished.

----------------------------------------------------------------------
4. CONTROLS & SHORTCUTS
----------------------------------------------------------------------
Mobile:
  - Tap card or "Reveal" button to flip to the complete original PDF page.
  - Swipe Right = Remembered | Swipe Left = Difficult.
  - Tap "Zoom" on the back of a card for full-resolution page viewing.

Laptop / Desktop Keyboard:
  - Space         Flip / Reveal card
  - Right Arrow   Mark Remembered (Swipe Right)
  - Left Arrow    Mark Difficult (Swipe Left)
  - P / N         Previous / Next card without changing status
  - B             Toggle Bookmark
  - /             Open Vocabulary Search
  - Esc           Close open modal

----------------------------------------------------------------------
5. SAVING, BACKUP & RESTORE
----------------------------------------------------------------------
- Learning progress (mode, position, remembered, difficult, bookmarks,
  completed A–Z groups) is saved automatically in browser localStorage,
  completely separate from vocabulary.json.
- Click "Backup" -> "Download Backup (.json)" to save your progress to
  a file, and "Restore Backup (.json)" to restore it on another device.
======================================================================
