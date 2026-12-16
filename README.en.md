# Lunarbooth

**English** · [Bahasa Indonesia](README.md)

A multi-event photobooth application for **Windows** (Electron) and **iPad/iPhone** (Capacitor), inspired by the dslrBooth/LumaBooth workflow.

## Screenshots

| Welcome screen | Screen editor | Print template |
|---|---|---|
| ![Welcome screen](docs/preview/welcome-fm-night-landscape.png) | ![Screen editor](docs/preview/editor-layar.png) | ![Print template](docs/preview/print-fm-night.jpg) |

Example theme: **Fun Match Badminton** — Night Court, Daylight, and Smash Comic (see `docs/preview/` for all of them).

## Features

| Area | Features |
|---|---|
| **Events** | Multiple events, duplicate events (design copies over), delete (moves to Recycle Bin), session/print/online statistics |
| **Open folder** | `Pictures\Digilunar Booth Events\<event date>\` contains `Originals\`, `Prints\`, `GIF\`, `Assets\`, `event.json`, `sessions.json`. Main folder can be changed |
| **Capture modes** | Photo (print), animated GIF + print, Boomerang. Guests can pick their own mode (optional) |
| **Print layouts** | 9 layouts at 300 dpi 4×6: 2×6 Strip (3/4 photos, 2 strips per sheet), Portrait 1/2 photos, Polaroid, 2×2 Grid, Landscape 1/3/6 photos |
| **Themes** | Categorized theme gallery (Sports, Wedding, Birthday, Party, Corporate, My templates) + search. One click applies welcome screen + print template + colors. Includes 3 **Fun Match Badminton** themes (Night Court, Daylight, Smash Comic). See `docs/preview/` |
| **Screen editor** | Canva-style "Welcome" screen designer: text (auto/free), images, shapes, Photo/GIF/Boomerang buttons with ON/OFF toggles, guest gallery button, admin lock button, camera live view (dark/blur), background, iPad/monitor screen size, layers, undo/redo |
| **Photo capture** | Separate countdown for photo 1 and other photos, photo display duration, flip photo, "Also make a GIF from photos" |
| **Photo screen** | Live view on/off, live view rotation 0/90/180/270° (output rotates too), auto capture or guest taps each photo, white flash, cancel button ✕, thumbnails, "Say cheese" image |
| **Share screen** | Title, timeout back to start, QR direct/via button, original photo thumbnail, Retry button, delete photo button (text is editable), done button text |
| **Survey & consent** | Multiple choice / text questions (required/optional), agree/cancel disclaimer (cancel = photo deleted), answers saved in `sessions.json`, CSV export from Gallery, answers 1–3 printable on templates |
| **Voice assistant** | Offline voice guide (Indonesian TTS) at 6 session moments: greeting, countdown before photo, after photo, processing, share screen, thank you. Sentences can be edited/shuffled, or replaced with your own MP3/M4A |
| **Custom templates** | Drag & drop editor: photo slots, auto title/subtitle/date, free text, PNG logo/stickers, color boxes, background, overlay. Resize, rotate, transparency, layers, lock/hide, undo/redo, grid snap. Saved to the library (`_Templates\`) and reusable in any event |
| **Frame guides** | Download PNG guides with marked photo holes and exact dimensions, for designing in Canva/Photopea |
| **Design** | Background colors & images, PNG overlay (frames from Canva), title/subtitle, fonts, rounded corners, borders, live preview |
| **Filters & effects** | Normal, B&W, Noir, Vintage, Warm, Cool, Vivid, Glam, Glam B&W + your own **.cube LUTs**. Guests choose (live preview) or auto-rotate per session, pick a filter subset. **Beauty filter** (skin smoothing) with strength level |
| **Green screen** | Chroma key, adjustable strength, multiple backgrounds: fixed / rotating / guest picks |
| **Booth screen** | Custom start screen, countdown with sound, flash, per-shot thumbnail, GIF/print review, retry, auto-reset when idle |
| **Printing** | Windows: direct printing without dialogs to **Canon SELPHY** (auto-detected), Postcard 100×148 / 4×6 / 5×7 / A6 / A5 / A4 sizes, auto print, print limits per session & per event (matching paper stock), reprint from gallery. iOS: AirPrint |
| **Online** | Google Drive: one public folder per event, auto upload, QR code on the review screen, offline queue (re-uploads automatically when online), event QR album, copy link |
| **Gallery** | Grid per event, reprint, upload, QR, show in folder, delete, full-screen **slideshow** (live update) |
| **Kiosk** | Full screen, admin PIN to exit, physical buttons (Space/Enter from a USB buzzer, foot pedal, or presenter remote) |

## Running on Windows

```powershell
npm install
npm start
```

Building the `.exe` installer (output in `dist\`):

```powershell
npm run dist:win
```

### Canon DSLR cameras
Install **EOS Webcam Utility** from Canon, then select that camera in **Settings › Camera**. Other mirrorless/DSLR cameras work via their manufacturer's webcam utility or an HDMI capture card.

### Canon SELPHY (CP1300/CP1500)
1. Install the SELPHY driver, connect via USB or Wi-Fi.
2. In the driver's **Printing Preferences**, set Paper = **Postcard** and **Borderless = On**.
3. In the app: **Settings › Printer**, pick the SELPHY (usually auto-selected), paper "Canon SELPHY Postcard", then click **Test print**.

## Google Drive (Settings menu)
1. Open [console.cloud.google.com](https://console.cloud.google.com) and create a project.
2. Enable the **Google Drive API**.
3. Configure the OAuth consent screen: choose External, then add your email as a Test user.
4. Go to Credentials › Create OAuth client ID:
   - For Windows choose the **Desktop app** type, then copy the Client ID and Secret into Settings.
   - For iOS choose the **iOS** type with Bundle ID `id.digilunar.booth`, then copy the Client ID into the "iOS Client ID" field.
5. Click **Connect Google Drive**.

The app uses the `drive.file` scope, so it can only read files it created itself. Event folders are shared as "anyone with the link can view".

## iPad / iPhone
iOS builds must be done on a **Mac with Xcode**:

```bash
npm install
npx cap add ios
npx cap sync ios
npx cap open ios
```

Then in Xcode, add these settings to `ios/App/App/Info.plist`:
- `NSCameraUsageDescription`: "The camera is used for the photobooth"
- `UIFileSharingEnabled` = YES and `LSSupportsOpeningDocumentsInPlace` = YES. This makes event folders visible in the **Files** app.
- URL Types: add the scheme `com.googleusercontent.apps.<CLIENT_ID_PREFIX>` for Google sign-in.

Printing on iOS: the Print button opens the share sheet. Choose **Print**, then pick the SELPHY (via AirPrint, on the same Wi-Fi).

## Browser mode (testing)
`npm run serve` then open http://localhost:5173. Data is stored in IndexedDB. This mode is for trying the UI only — no Drive and no folders.

## Structure
```
electron/main.js      Window, app:// & media:// protocols, file system (locked to event folders), print, OAuth, Google API proxy
electron/preload.js   Secure bridge to the renderer
renderer/js/platform  Windows / iOS / browser adapters
renderer/js/store.js  Events, sessions, settings
renderer/js/imaging.js Filters, green screen, layouts, GIF
renderer/js/drive.js  Google Drive (PKCE OAuth, upload, queue)
renderer/js/templates.js Custom template library
renderer/js/screens/  Dashboard, Editor, Template Editor, Templates, Booth, Gallery, Settings
```

## Support Development ☕

Lunarbooth is free and open source (MIT license). If this app is useful to you, your support means a lot for future development.

**Donate via QRIS** (works with all e-wallets & mobile banking) — click the button to open the QR:

<a href="https://digilunar.eu.org/qris-digilunar.jpg"><img src="https://img.shields.io/badge/%E2%98%95_Donate_via_QRIS-Open_QR-orange?style=for-the-badge" alt="Donate via QRIS"></a>

Thank you to all supporters 🙏

## License

[MIT](LICENSE)
