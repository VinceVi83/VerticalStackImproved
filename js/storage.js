/**
 * VerticalStackImproved - persistence layer (browser.storage.local).
 *
 * Storage format is backward compatible with v1.1 (the group keys are
 * unchanged); v1.3 adds optional keys:
 *   myGroups         { [groupName]: string[] }  tab URLs per group
 *   myGroupsOrder    string[]                   display order of the groups
 *   permanentGroups  string[]                   groups keeping closed members
 *   nativeMirrors    string[]                   temporary groups mirrored natively
 *   tabLastSeen      { [url]: timestamp }       last-seen times (inactive cleanup)
 *   inactiveDays     number                     cleanup threshold, in days
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import { api } from './api.js';
import * as state from './state.js';

/** Loads persisted data into the state, then triggers the first render. */
export async function load() {
    const stored = await api.storage.local.get([
        'myGroups', 'myGroupsOrder', 'permanentGroups', 'nativeMirrors', 'tabLastSeen', 'inactiveDays'
    ]);

    state.setGroups(stored.myGroups, stored.myGroupsOrder);
    state.setPermanent(stored.permanentGroups);
    state.setNativeMirrors(stored.nativeMirrors);
    state.setLastSeen(stored.tabLastSeen);
    if (typeof stored.inactiveDays === 'number' && stored.inactiveDays >= 1) {
        state.setInactiveDays(stored.inactiveDays);
    }
    state.notify();
}

/** Persists groups, their display order and the permanent flags. */
export async function save() {
    const groups = state.getGroups();
    await api.storage.local.set({
        myGroups: groups,
        myGroupsOrder: Object.keys(groups),
        permanentGroups: state.getPermanentGroups(),
        nativeMirrors: state.getNativeMirrors()
    });
    state.notify();
}

/** Persists the last-seen map (inactive cleanup tracking). */
export async function saveLastSeen() {
    await api.storage.local.set({ tabLastSeen: state.getLastSeenRecord() });
}

/** Persists the inactivity threshold (days). */
export async function saveSettings() {
    await api.storage.local.set({ inactiveDays: state.getInactiveDays() });
}

/**
 * Keeps the panels in sync when data is edited from another window
 * (the popup and the sidebar can be open at the same time).
 */
export function watchExternalChanges() {
    api.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') {
            return;
        }
        let relevant = false;

        if (changes.myGroups) {
            const orderChange = changes.myGroupsOrder;
            state.setGroups(
                changes.myGroups.newValue,
                (orderChange && Array.isArray(orderChange.newValue)) ? orderChange.newValue : null
            );
            relevant = true;
        }
        if (changes.permanentGroups) {
            state.setPermanent(changes.permanentGroups.newValue);
            relevant = true;
        }
        if (changes.nativeMirrors) {
            state.setNativeMirrors(changes.nativeMirrors.newValue);
            relevant = true;
        }
        if (changes.tabLastSeen) {
            state.setLastSeen(changes.tabLastSeen.newValue);
            relevant = true;
        }
        if (changes.inactiveDays && typeof changes.inactiveDays.newValue === 'number') {
            state.setInactiveDays(changes.inactiveDays.newValue);
            relevant = true;
        }

        if (relevant) {
            state.notify();
        }
    });
}