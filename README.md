# ForgeCry — Photo Gallery Module

A high-detail screenshot & photo gallery that mounts as a **native tab in the Tools overlay** (no floating windows, no header buttons).

## Features
- **Grid / Masonry** layout toggle
- **Lightbox** with prev/next and full keyboard navigation (arrows, Esc)
- **Zoom & pan** inside the lightbox (wheel + drag)
- **Per-image metadata**: filename, dimensions, date, size
- **Tag / folder filtering** and **search**
- **Sort** by name / date / size
- **Drag-to-reorder** with persisted order
- **Copy path** and **copy image**
- Polished **empty-state** and a smooth **dark neon** aesthetic matching ForgeCry
- State persisted via the module store

## Install
Copy this folder into `~/.forgecry/modules/photo-gallery/` and it registers on next start (Settings → Modules). `Ctrl+Shift+M` is the panic-off for a misbehaving module.

## Files
- `module.json` — manifest
- `panel.js` — the full UI, injected into the running app via `ForgeModules.addToolsTab`
