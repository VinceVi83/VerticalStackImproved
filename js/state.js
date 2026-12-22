/**
 * VerticalStackImproved - application state.
 *
 * Single source of truth for the panel: active view, search filter,
 * virtual groups (persisted) and collapsed groups (session only).
 * Pure logic module: no DOM, no browser API.
 *
 * UI-only changes (view, filter, collapse) notify subscribers directly.
 * Group changes are persisted through storage.js, which notifies once the
 * write completed.
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */

/** Title of the pseudo-group holding tabs that belong to no virtual group. */
export const UNSORTED_TITLE = 'Unsorted Tabs';

const state = {
    /** @type {'site'|'group'} Active view. */
    view: 'site',
    /** Search filter, already trimmed and lowercased. */
    filter: '',
    /** { [groupName]: string[] } - key order is the display order. */
    groups: {},
    /** Titles of collapsed groups (UI only, not persisted). */
    collapsed: new Set(),
    /** Names of permanent groups (persisted): members survive tab closure. */
    permanent: new Set(),
    /** Names of temporary groups whose native mirroring is checked (persisted). */
    nativeMirrors: new Set(),
    /** Map<url, timestamp> last-seen times, used by the inactive cleanup. */
    lastSeen: new Map(),
    /** Inactivity threshold (days) for the cleanup action. */
    inactiveDays: 7
};

const listeners = new Set();

/**
 * Registers a refresh callback; returns an unsubscribe function.
 * @param {Function} listener
 */
export function subscribe(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

/** Asks every subscriber to refresh (rendering is debounced in render.js). */
export function notify() {
    for (const listener of listeners) {
        listener();
    }
}

/** Live state snapshot (mutated only through the helpers below). */
export function getState() {
    return state;
}

/** Current virtual groups object: { [groupName]: string[] of URLs }. */
export function getGroups() {
    return state.groups;
}

/** Group names in display order. */
export function getGroupNames() {
    return Object.keys(state.groups);
}

/** Names of the permanent groups, as an array. */
export function getPermanentGroups() {
    return [...state.permanent];
}

/** @param {string} name */
export function isPermanent(name) {
    return state.permanent.has(name);
}

/** Replaces the permanent set from a stored array. */
export function setPermanent(names) {
    state.permanent = new Set(Array.isArray(names) ? names : []);
}

/** Flips the permanent state of a group (caller persists via storage). */
export function togglePermanent(name) {
    if (state.permanent.has(name)) {
        state.permanent.delete(name);
    } else {
        state.permanent.add(name);
    }
}

/** Names of the temporary groups whose native mirror is checked. */
export function getNativeMirrors() {
    return [...state.nativeMirrors];
}

/** @param {string} name */
export function isNativeMirror(name) {
    return state.nativeMirrors.has(name);
}

/** Replaces the native-mirror set from a stored array. */
export function setNativeMirrors(names) {
    state.nativeMirrors = new Set(Array.isArray(names) ? names : []);
}

/** Flips the native-mirror state of a group (caller persists via storage). */
export function toggleNativeMirror(name) {
    if (state.nativeMirrors.has(name)) {
        state.nativeMirrors.delete(name);
    } else {
        state.nativeMirrors.add(name);
    }
}

/** Replaces the last-seen map from a stored { url: timestamp } record. */
export function setLastSeen(record) {
    state.lastSeen = new Map(Object.entries((record && typeof record === 'object') ? record : {}));
}

/** The last-seen map as a plain { url: timestamp } record. */
export function getLastSeenRecord() {
    return Object.fromEntries(state.lastSeen);
}

/** @param {string} url */
export function hasLastSeen(url) {
    return state.lastSeen.has(url);
}

/** @param {string} url */
export function getLastSeen(url) {
    return state.lastSeen.get(url);
}

/** Records "url seen now" (or at `ts`). */
export function touchLastSeen(url, ts = Date.now()) {
    state.lastSeen.set(url, ts);
}

/**
 * Drops last-seen entries for URLs that are no longer open.
 * @param {Set<string>} openUrls
 * @returns {boolean} true when something was dropped
 */
export function pruneLastSeen(openUrls) {
    let changed = false;
    for (const url of state.lastSeen.keys()) {
        if (!openUrls.has(url)) {
            state.lastSeen.delete(url);
            changed = true;
        }
    }
    return changed;
}

/** @param {number} days */
export function setInactiveDays(days) {
    state.inactiveDays = days;
}

export function getInactiveDays() {
    return state.inactiveDays;
}

/** Switches between the 'site' and 'group' views. */
export function setView(view) {
    state.view = view;
    notify();
}

/** Updates the search filter (trimmed and lowercased). */
export function setFilter(value) {
    state.filter = (value || '').trim().toLowerCase();
    notify();
}

/** @param {string} title */
export function isCollapsed(title) {
    return state.collapsed.has(title);
}

/** Toggles a group collapse state and refreshes the panel. */
export function toggleCollapsed(title) {
    if (state.collapsed.has(title)) {
        state.collapsed.delete(title);
    } else {
        state.collapsed.add(title);
    }
    notify();
}

/**
 * Restores groups from persisted storage, honoring the saved display order.
 * Mirrors the v1.1 loading rules: ordered keys first, remaining keys after,
 * or alphabetical order when no order was saved.
 *
 * @param {Object} [sourceGroups] { [groupName]: string[] }
 * @param {string[]|null} [order] saved display order (myGroupsOrder)
 */
export function setGroups(sourceGroups, order) {
    const source = (sourceGroups && typeof sourceGroups === 'object') ? sourceGroups : {};
    const restored = {};

    if (Array.isArray(order)) {
        const ordered = {};
        for (const name of order) {
            if (source[name]) {
                ordered[name] = source[name];
            }
        }
        // Keys missing from the saved order are appended, as in v1.1.
        Object.assign(restored, ordered, source);
    } else {
        const sortedKeys = Object.keys(source).sort((a, b) => a.localeCompare(b));
        for (const key of sortedKeys) {
            restored[key] = source[key];
        }
    }

    state.groups = restored;
}

/** Creates an empty group (caller must check name uniqueness). */
export function createGroup(name) {
    state.groups[name] = [];
}

/**
 * Renames a group. The new name is appended at the end of the display
 * order; an existing group with the same name is replaced (v1.1 behavior).
 * The collapsed state follows the renamed group.
 */
export function renameGroup(oldName, newName) {
    state.groups[newName] = state.groups[oldName];
    delete state.groups[oldName];
    if (state.collapsed.delete(oldName)) {
        state.collapsed.add(newName);
    }
    if (state.permanent.delete(oldName)) {
        state.permanent.add(newName);
    }
    if (state.nativeMirrors.delete(oldName)) {
        state.nativeMirrors.add(newName);
    }
}

/** Removes a group without closing its tabs (they become "Unsorted"). */
export function dissolveGroup(name) {
    delete state.groups[name];
    state.permanent.delete(name);
    state.nativeMirrors.delete(name);
}

/**
 * Moves `sourceName` into the slot of `targetName` (drag & drop reorder),
 * exactly like the v1.1 DOM-based algorithm.
 *
 * @returns {boolean} true when the order changed
 */
export function reorderGroups(sourceName, targetName) {
    const keys = Object.keys(state.groups);
    const fromIndex = keys.indexOf(sourceName);
    const toIndex = keys.indexOf(targetName);

    if (fromIndex === -1 || toIndex === -1) {
        return false;
    }

    keys.splice(fromIndex, 1);
    keys.splice(toIndex, 0, sourceName);

    const reordered = {};
    for (const key of keys) {
        reordered[key] = state.groups[key];
    }
    state.groups = reordered;
    return true;
}

/**
 * Adds URLs to a group (created when missing). A URL lives in at most one
 * group: URLs already grouped elsewhere are skipped.
 *
 * @param {string} groupName
 * @param {string[]} urls
 * @returns {number} how many URLs were actually added
 */
export function addUrlsToGroup(groupName, urls) {
    if (!state.groups[groupName]) {
        state.groups[groupName] = [];
    }

    const groupedUrls = new Set(Object.values(state.groups).flat());
    let added = 0;

    for (const url of urls) {
        if (!groupedUrls.has(url)) {
            state.groups[groupName].push(url);
            groupedUrls.add(url);
            added++;
        }
    }

    return added;
}

/**
 * Removes a URL from every group, then adds it to `groupName` when that
 * group exists. Dropping a tab on "Unsorted Tabs" therefore ungroups it.
 */
export function moveUrlToGroup(url, groupName) {
    for (const name of Object.keys(state.groups)) {
        state.groups[name] = state.groups[name].filter(u => u !== url);
    }
    if (state.groups[groupName]) {
        state.groups[groupName].push(url);
    }
}

/**
 * Drops URLs of tabs that are no longer open (URL-based, like v1.1).
 *
 * @param {Set<string>} openUrls
 * @returns {boolean} true when at least one group changed
 */
export function pruneGroups(openUrls) {
    let changed = false;

    for (const name of Object.keys(state.groups)) {
        // Permanent groups keep closed members: they come back as
        // checkable "closed" rows instead of being pruned.
        if (state.permanent.has(name)) {
            continue;
        }
        const kept = state.groups[name].filter(url => openUrls.has(url));
        if (kept.length !== state.groups[name].length) {
            state.groups[name] = kept;
            changed = true;
        }
    }

    return changed;
}

/**
 * Removes a single URL from one group.
 * @returns {boolean} true when the URL was present
 */
export function removeUrlFromGroup(groupName, url) {
    if (!state.groups[groupName]) {
        return false;
    }
    const kept = state.groups[groupName].filter(u => u !== url);
    if (kept.length === state.groups[groupName].length) {
        return false;
    }
    state.groups[groupName] = kept;
    return true;
}