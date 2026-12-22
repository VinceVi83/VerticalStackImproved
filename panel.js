/**
 * VerticalStackImproved
 * Improved vertical tab management for Firefox & Opera GX.
 *
 * Entry point: wires state, storage, actions, rendering and the browser
 * events. All rendering flows through state.subscribe(scheduleRender).
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import { api } from './js/api.js';
import * as state from './js/state.js';
import * as storage from './js/storage.js';
import * as actions from './js/actions.js';
import * as native from './js/native.js';
import { scheduleRender } from './js/render.js';

const searchInput = document.getElementById('search');

// Any state change (view, filter, groups…) refreshes the panel (debounced).
state.subscribe(scheduleRender);

// --- Search ------------------------------------------------------------
searchInput.addEventListener('input', () => state.setFilter(searchInput.value));

// --- Browser tab events --------------------------------------------------
api.tabs.onUpdated.addListener(scheduleRender);
api.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    actions.trackNavigation(changeInfo, tab);
    if (changeInfo && changeInfo.url) {
        native.scheduleSync(); // The new URL may belong to a mirrored group.
    }
});
api.tabs.onCreated.addListener(scheduleRender);
api.tabs.onCreated.addListener((tab) => {
    actions.trackTabCreated(tab);
    native.scheduleSync(); // A fresh tab may belong to a mirrored group.
});
api.tabs.onActivated.addListener((activeInfo) => actions.trackActivation(activeInfo.tabId));
api.tabs.onMoved.addListener(() => native.scheduleSync()); // Moved tabs leave their native group.
api.tabs.onRemoved.addListener(() => {
    actions.syncGroupsWithOpenTabs();
});

// Groups edited from another window (popup and sidebar can be open together).
storage.watchExternalChanges();

// Footer version, single-sourced from manifest.json.
const footerVersion = document.getElementById('footer-version');
if (footerVersion) {
    footerVersion.textContent = api.runtime.getManifest().version;
}

// Initial paint: load persisted groups → notify → scheduleRender, then seed
// the last-seen map for open tabs never tracked yet (browser restarts keep
// the historical timestamps, so the inactive cleanup survives restarts).
storage.load()
    .then(() => actions.seedMissingLastSeen())
    .then(() => native.syncAllMirrored())
    .catch((err) => {
        console.error('[VerticalStackImproved] storage load failed', err);
    });