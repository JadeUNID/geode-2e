# FF2E Character Builder

A Pathbuilder 2e–inspired character builder for the **Final Fantasy 2E (FF2E)** & **Pathfinder 2E (PF2E)** tabletop RPG system.

---

## Downloading the Desktop App

You can download and run **FF2E Character Builder** as a standalone computer application (no coding or browser setup required):

1. Open the **[Releases](../../releases)** page on the right side of this GitHub repository.
2. Click the latest release and download the file for your system:
   - **Windows**: `FF2E Character Builder ... Portable.exe` (just double-click to run!) or the `Setup.exe` installer.
   - **macOS**: `.dmg` disk image.
   - **Linux**: `.AppImage` file.

> **First-run note:** Because this is an unsigned community app, Windows SmartScreen may show a blue prompt the first time you open it — click **More info → Run anyway** (or right-click → Open on macOS).

### How to Publish a New Desktop Release (for Maintainers)

1. Go to the **Actions** tab at the top of this GitHub repository.
2. Click **Build & Release Desktop App** on the left sidebar.
3. Click **Run workflow**, type a version number (like `v0.2.0`), and press the green **Run workflow** button.
4. GitHub will automatically build the Windows, macOS, and Linux apps and attach them to a new **Release** in a few minutes!

---

## Running Locally (Development)

If you want to run or edit the code on your own computer:

```bash
npm install
npm run dev
```

To build a local desktop installer on your own computer:

```bash
npm run dist
```
