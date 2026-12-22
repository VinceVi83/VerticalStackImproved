# VerticalStackImproved v1.6

Advanced vertical tab management for Firefox and Chromium-based browsers, featuring a minimalist dark aesthetic and group organization.

## Overview
VerticalStackImproved provides a streamlined sidebar to manage tabs. It allows you to organize your workspace into custom named groups, independent of the browser's native grouping.

## Core Features
* **Group Management**: Create, rename, and manage custom tab categories (e.g., YouTube, Coding, Research).
* **Dual-View System**: 
    * **By Site**: Automatic alphabetical sorting by domain.
    * **My Group**: Persistent, manual organization of tabs.
* **Inter-Window Transfer**: Move entire tab groups between different browser windows.
* **Search Filter**: Real-time tab retrieval via the integrated search bar.
* **Auto-Save**: Custom groups and organization are automatically preserved between sessions.
* **Efficiency Actions**: Bulk close or merge tabs directly from group headers.
* **Group Reordering**: Drag group containers to reorder them (order is persisted).
* **Permanent Groups**: Pin a group (📌) so its members survive tab closure — closed members appear as checkable rows that reopen the tab on click.
* **Inactive Tab Cleanup**: The 🧹 button closes tabs not seen for N+ days (threshold configurable). Last-seen timestamps are stored locally and survive browser restarts.
* **Duplicate Tabs Removal**: The 👥 button closes extra copies of the same URL — the tab being viewed is kept, otherwise the first opened one. Internal pages are protected.
* **Window Consolidation**: The 🗂 button moves tabs so every domain lives in a single window (majority window wins, ties are deterministic). The "active tab cannot be moved" limitation is handled automatically: a sibling tab is activated before the move.
* **Tab Hibernate**: The 💤 button hibernates every tab except the active one (playing and internal tabs are skipped); the 🌙 group button does the same per group. Hibernated tabs reload when revisited and show a 💤 marker when the browser exposes the discarded state.
* **Native Group Mirroring**: On browsers supporting native tab groups (Firefox ≥ 133, Chromium ≥ 89), permanent groups automatically mirror their open tabs into a same-named native browser group; temporary groups mirror while their header checkbox is checked. Browsers without support see no change at all. Mirroring runs while the panel is open — there is no background worker.

## Current Limitations
* **Firefox Tab Discarding**: Compatibility with Firefox's native tab sleep mode is not supported.
* **Active Tab Transfer**: The currently active tab cannot be moved during an inter-window transfer. Switch to another tab before moving the group.
* **Native Sync**: Uses custom internal grouping, independent of browser-native sync features.

## Project Structure
* **panel.js**: entry point (initialization and browser event wiring).
* **js/api.js**: cross-browser WebExtension API layer (`browser` / `chrome`).
* **js/state.js**: application state and pub/sub (view, filter, groups) — pure logic.
* **js/storage.js**: persistence to `browser.storage.local` (format compatible with v1.1).
* **js/actions.js**: high-level operations (group CRUD, merge windows, hibernate, flush…).
* **js/render.js**: debounced DOM rendering.
* **js/dnd.js**: drag & drop (group reordering, tab → group).
* **js/menu.js**: custom "Add to group" context menu.
* **js/native.js**: native browser tab group mirroring (capability-gated; every function is a no-op without support).
* **js/urls.js**: shared tab URL policies (internal pages are protected from bulk actions).

## Installation
* **Firefox**: Available via [AMO (Official)](https://addons.mozilla.org/fr/firefox/addon/verticalstackimproved/).
* **Chromium (Chrome, Opera GX, Brave)**: 
    * **Note**: No official Chrome Web Store hosting (refusal to pay the $5 registration fee). 
    * **Manual Setup**: Enable "Developer Mode" in browser settings and use "Load unpacked" on the project folder.

## License
This project is licensed under the MIT License (see the LICENSE file).

## Author
Vincent Nguyen (VinceVi83)
* Email: Vincent@Nguyen.LT
* GitHub: https://github.com/VinceVi83

© 2026 Vincent Nguyen
