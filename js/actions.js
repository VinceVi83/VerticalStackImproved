/**
 * VerticalStackImproved - high-level operations.
 *
 * Every user action (create/rename/dissolve/flush a group, move tabs,
 * hibernate, merge windows, close, activate…) goes through this module.
 * Actions changing persisted state save through storage.js (which refreshes
 * the panel afterwards); pure UI refreshes use state.notify().
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import { api, ignoreErrors } from './api.js';
import { isExternalUrl } from './urls.js';
import * as state from './state.js';
import * as storage from './storage.js';
import * as native from './native.js';

/**
 * Creates a group from the "new group" input.
 * No-op on an empty name or on a duplicate (the input keeps its value).
 */
export function createGroup(rawName) {
    const name = rawName.trim();
    if (!name || state.getGroups()[name]) {
        return;
    }
    state.createGroup(name);
    return storage.save();
}

/**
 * Renames a group and persists the change. A mirrored group is re-mirrored
 * under the new title; its tabs leave the old-title native group on their
 * own, and the browser removes it once empty.
 */
export async function renameGroup(oldName, newName) {
    const wasMirrored = native.isMirrored(oldName);

    state.renameGroup(oldName, newName);
    await storage.save();

    if (wasMirrored) {
        await native.reconcileGroup(newName);
    }
}

/**
 * Dissolves a group without closing its tabs. When the group was mirrored,
 * its tabs leave the native group (the browser removes it once empty).
 */
export async function dissolveGroup(groupName) {
    const wasMirrored = native.isMirrored(groupName);
    const memberUrls = (state.getGroups()[groupName] || []).slice();

    state.dissolveGroup(groupName);
    await storage.save();

    if (wasMirrored) {
        await native.ungroupUrls(memberUrls);
    }
}

/**
 * Closes every open tab of a group.
 * Regular groups are dissolved afterwards; permanent groups keep their
 * members, which reappear as closed (checkable) rows.
 */
export async function flushGroup(groupName) {
    const groupUrls = state.getGroups()[groupName] || [];
    const tabs = await api.tabs.query({});
    const tabIds = tabs.filter(tab => groupUrls.includes(tab.url)).map(tab => tab.id);

    if (tabIds.length > 0) {
        await ignoreErrors(api.tabs.remove(tabIds));
    }

    if (state.isPermanent(groupName)) {
        state.notify();
        return;
    }

    state.dissolveGroup(groupName);
    await storage.save();
}

/**
 * Adds the tabs of a list to a group (created when missing).
 * A URL already belonging to another group is skipped.
 */
export async function addTabsToGroup(groupName, tabs) {
    const urls = tabs.map(tab => tab.url).filter(Boolean);
    const added = state.addUrlsToGroup(groupName, urls);
    if (added === 0) {
        return;
    }
    await storage.save();
    if (native.isMirrored(groupName)) {
        await native.reconcileGroup(groupName);
    }
}

/** Reorders groups after a drag & drop; persists only when it changed. */
export function reorderGroups(sourceName, targetName) {
    if (state.reorderGroups(sourceName, targetName)) {
        return storage.save();
    }
}

/**
 * Moves a single tab (by id) into a group and out of any other group.
 * Invalid ids and tabs closed in the meantime are ignored.
 */
export async function moveToGroup(tabId, groupName) {
    if (Number.isNaN(tabId)) {
        return;
    }

    let tab = null;
    try {
        tab = await api.tabs.get(tabId);
    } catch {
        return; // The tab was closed while being dragged.
    }
    if (!tab || !tab.url) {
        return;
    }

    // When the target is not mirrored but a source group was, this tab must
    // leave the source's native group. (Grouping it into a mirrored target
    // moves it out automatically, so only this case needs cleanup.)
    const leaveMirrored = !native.isMirrored(groupName) && state.getGroupNames().some(
        name => state.getGroups()[name].includes(tab.url) && native.isMirrored(name)
    );

    state.moveUrlToGroup(tab.url, groupName);
    await storage.save();

    if (native.isMirrored(groupName)) {
        await native.reconcileGroup(groupName);
    } else if (leaveMirrored && tab.id !== undefined) {
        await native.ungroupTabs([tab.id]);
    }
}

/**
 * A tab can be hibernated (discarded) when it is not the active tab, not
 * playing sound, not already discarded, not an internal page and complete.
 * Firefox silently refuses discards of active/beforeunload tabs; we skip the
 * ones we know about so the button behavior stays honest.
 */
function isHibernateCandidate(tab) {
    if (!tab.id || !tab.url) {
        return false;
    }
    if (tab.active || tab.audible || tab.discarded === true) {
        return false;
    }
    return isExternalUrl(tab.url);
}

/** Tabs of the list that the hibernate action would actually discard. */
export function computeHibernateCandidates(tabs) {
    return tabs.filter(isHibernateCandidate);
}

/**
 * Discards (hibernates) the eligible tabs of the list; they reload when
 * revisited. The panel refreshes once the discards settled.
 */
export async function hibernateTabs(tabs) {
    const candidates = tabs.filter(isHibernateCandidate);
    await Promise.all(candidates.map(tab => ignoreErrors(api.tabs.discard(tab.id))));
    state.notify();
}

/** Hibernates every open tab except the active one (toolbar 💤 button). */
export async function hibernateAllTabs() {
    const tabs = await api.tabs.query({});
    await hibernateTabs(tabs);
}

/**
 * Moves the tabs of a group from other windows into the current window.
 * The active tab cannot be moved (known limitation), so it is skipped.
 */
export async function mergeIntoCurrentWindow(tabs) {
    try {
        const currentWindow = await api.windows.getCurrent();
        for (const tab of tabs) {
            if (!tab.id || tab.windowId === currentWindow.id || tab.active) {
                continue;
            }
            await ignoreErrors(api.tabs.move(tab.id, { windowId: currentWindow.id, index: -1 }));
        }
    } catch (err) {
        console.error('[VerticalStackImproved] merge into current window failed', err);
    }
    native.scheduleSync(); // Moved tabs may need their native mirror again.
    state.notify();
}

/** Activates a tab (switches the browser to it). */
export function activateTab(tabId) {
    ignoreErrors(api.tabs.update(tabId, { active: true }));
}

/** Closes a tab; the onRemoved listener cleans the groups and re-renders. */
export function closeTab(tabId) {
    ignoreErrors(api.tabs.remove(tabId));
}

/**
 * Keeps groups in sync after tabs were closed:
 * - regular groups drop the URLs of closed tabs;
 * - permanent groups keep them (they become closed member rows);
 * - the last-seen map is pruned to the URLs that are still open.
 */
export async function syncGroupsWithOpenTabs() {
    const tabs = await api.tabs.query({});
    const openUrls = new Set(tabs.map(tab => tab.url));

    const groupsChanged = state.pruneGroups(openUrls);
    const lastSeenChanged = state.pruneLastSeen(openUrls);

    if (groupsChanged) {
        await storage.save(); // Notifies subscribers.
    }
    if (lastSeenChanged) {
        await storage.saveLastSeen();
    }
    if (!groupsChanged) {
        state.notify();
    }
}

// --- Permanent groups ---------------------------------------------------------

/**
 * Flips the "permanent" state of a group and persists it. Pinning starts the
 * native mirror immediately; unpinning stops it (unless the group is a
 * checked temporary mirror).
 */
export async function togglePermanentGroup(groupName) {
    const nowPermanent = !state.isPermanent(groupName);

    state.togglePermanent(groupName);
    await storage.save();

    if (nowPermanent) {
        await native.reconcileGroup(groupName);
    } else if (!state.isNativeMirror(groupName)) {
        await native.ungroupUrls(state.getGroups()[groupName] || []);
    }
}

/** Flips the native mirror of a (temporary) group and syncs it. */
export async function toggleNativeMirror(groupName) {
    state.toggleNativeMirror(groupName);
    await storage.save();

    if (state.isNativeMirror(groupName)) {
        await native.reconcileGroup(groupName);
    } else {
        await native.ungroupUrls(state.getGroups()[groupName] || []);
    }
}

/**
 * Reopens a closed member of a permanent group in a new tab; a mirrored
 * group receives it in its native group right away.
 */
export async function reopenTab(url) {
    try {
        await api.tabs.create({ url });
    } catch {
        return;
    }

    const groupName = state.getGroupNames().find(name => state.getGroups()[name].includes(url));
    if (groupName && native.isMirrored(groupName)) {
        await native.reconcileGroup(groupName);
    }
}

/** Removes a closed member from its group (URL-level, not tab-level). */
export function removeGroupMember(groupName, url) {
    if (state.removeUrlFromGroup(groupName, url)) {
        return storage.save();
    }
}

// --- Inactive tabs cleanup ------------------------------------------------------

/** Debounced persistence of the last-seen map. */
let lastSeenSaveTimer = null;
function scheduleLastSeenSave() {
    clearTimeout(lastSeenSaveTimer);
    lastSeenSaveTimer = setTimeout(() => {
        lastSeenSaveTimer = null;
        storage.saveLastSeen();
    }, 1000);
}

/** Seeds the last-seen map for open tabs never tracked yet (e.g. at startup). */
export async function seedMissingLastSeen() {
    const tabs = await api.tabs.query({});
    let seeded = false;
    for (const tab of tabs) {
        if (tab.url && !state.hasLastSeen(tab.url)) {
            state.touchLastSeen(tab.url);
            seeded = true;
        }
    }
    if (seeded) {
        await storage.saveLastSeen();
    }
}

/** Tracks a tab activation: the user has just seen this tab. */
export async function trackActivation(tabId) {
    try {
        const tab = await api.tabs.get(tabId);
        if (tab && tab.url) {
            state.touchLastSeen(tab.url);
            scheduleLastSeenSave();
        }
    } catch {
        /* The tab was closed right after being activated. */
    }
    state.notify();
}

/** Tracks navigations: a new URL starts being tracked. */
export function trackNavigation(changeInfo, tab) {
    if (changeInfo && changeInfo.url && tab && tab.url) {
        state.touchLastSeen(tab.url);
        scheduleLastSeenSave();
    }
}

/** Tracks tab creation; restored tabs keep their historical timestamp. */
export function trackTabCreated(tab) {
    if (tab && tab.url && !state.hasLastSeen(tab.url)) {
        state.touchLastSeen(tab.url);
        scheduleLastSeenSave();
    }
}

/** Updates the inactivity threshold (days) and persists it. */
export function setInactiveDays(rawDays) {
    const days = parseInt(rawDays, 10);
    state.setInactiveDays(Number.isNaN(days) || days < 1 ? 7 : days);
    state.notify();
    return storage.saveSettings();
}

/**
 * Open tabs whose URL has not been seen for longer than the threshold.
 * Internal pages are protected; unknown URLs are ignored (they were just
 * seeded, so they count as seen).
 */
export function computeInactiveTabs(tabs) {
    const cutoff = Date.now() - state.getInactiveDays() * 24 * 60 * 60 * 1000;
    return tabs.filter(tab => {
        if (!isExternalUrl(tab.url)) {
            return false;
        }
        const seenAt = state.getLastSeen(tab.url);
        return seenAt !== undefined && seenAt < cutoff;
    });
}

/** Closes every inactive tab (the two-step confirmation lives in the UI). */
export async function closeInactiveTabs() {
    const tabs = await api.tabs.query({});
    const tabIds = computeInactiveTabs(tabs).map(tab => tab.id);

    if (tabIds.length === 0) {
        return;
    }
    await ignoreErrors(api.tabs.remove(tabIds));
    state.notify();
}

// --- Duplicate tabs & window consolidation -------------------------------------

/**
 * Tabs to close as duplicates: for every URL opened more than once, keep the
 * tab the user is currently viewing (preferred) or the first opened one.
 */
export function computeDuplicateTabs(tabs) {
    const groupsByUrl = new Map();
    for (const tab of tabs) {
        if (!tab.id || !isExternalUrl(tab.url)) {
            continue;
        }
        if (!groupsByUrl.has(tab.url)) {
            groupsByUrl.set(tab.url, []);
        }
        groupsByUrl.get(tab.url).push(tab);
    }

    const toClose = [];
    for (const group of groupsByUrl.values()) {
        if (group.length < 2) {
            continue;
        }
        const sorted = [...group].sort((a, b) => a.id - b.id);
        const keeper = sorted.find(tab => tab.active) || sorted[0];
        toClose.push(...sorted.filter(tab => tab !== keeper));
    }
    return toClose;
}

/** Closes every duplicate tab (the two-step confirmation lives in the UI). */
export async function closeDuplicateTabs() {
    const tabs = await api.tabs.query({});
    const tabIds = computeDuplicateTabs(tabs).map(tab => tab.id);

    if (tabIds.length === 0) {
        return;
    }
    await ignoreErrors(api.tabs.remove(tabIds));
    state.notify();
}

/** Hostname of a tab URL (www. stripped), or null for internal/unparseable URLs. */
function tabDomain(tab) {
    if (!isExternalUrl(tab.url)) {
        return null;
    }
    try {
        return new URL(tab.url).hostname.replace('www.', '') || null;
    } catch {
        return null;
    }
}

/**
 * Majority window of a domain: the window holding the most of its tabs.
 * Ties go to the window hosting the domain's first tab (lowest id), else to
 * the lowest window id — deterministic on every run.
 */
function pickTargetWindow(domainTabs) {
    const counts = new Map();
    for (const tab of domainTabs) {
        counts.set(tab.windowId, (counts.get(tab.windowId) || 0) + 1);
    }

    const maxCount = Math.max(...counts.values());
    const candidates = [...counts.entries()]
        .filter(([, count]) => count === maxCount)
        .map(([windowId]) => windowId);
    if (candidates.length === 1) {
        return candidates[0];
    }

    const firstTab = domainTabs.reduce((a, b) => (a.id <= b.id ? a : b));
    return candidates.includes(firstTab.windowId) ? firstTab.windowId : Math.min(...candidates);
}

/** Moves planning: one entry per tab that must leave its current window. */
export function computeDomainSortMoves(tabs) {
    const tabsByDomain = new Map();
    for (const tab of tabs) {
        const domain = tabDomain(tab);
        if (!domain || tab.windowId === undefined) {
            continue;
        }
        if (!tabsByDomain.has(domain)) {
            tabsByDomain.set(domain, []);
        }
        tabsByDomain.get(domain).push(tab);
    }

    const moves = [];
    for (const domainTabs of tabsByDomain.values()) {
        const targetWindowId = pickTargetWindow(domainTabs);
        for (const tab of domainTabs) {
            if (tab.windowId !== targetWindowId) {
                moves.push({ tab, targetWindowId });
            }
        }
    }
    return moves;
}

/**
 * Move a tab to another window, working around the "active tab" limitation:
 * when the tab to move is active, a sibling tab of its window is activated
 * first so the move goes through. A single-tab window has no sibling: the
 * move is attempted directly (the browser may refuse; nothing is broken).
 */
async function moveTabAvoidingActive(tab, targetWindowId) {
    let windowTabs = [];
    try {
        windowTabs = await api.tabs.query({ windowId: tab.windowId });
    } catch {
        return; // The window is gone.
    }

    const current = windowTabs.find(t => t.id === tab.id);
    if (!current) {
        return; // Closed meanwhile.
    }

    if (current.active && windowTabs.length > 1) {
        const sibling = windowTabs.find(t => t.id !== tab.id);
        if (sibling) {
            await ignoreErrors(api.tabs.update(sibling.id, { active: true }));
        }
    }

    await ignoreErrors(api.tabs.move(tab.id, { windowId: targetWindowId, index: -1 }));
}

/**
 * Consolidates windows: every domain ends up in a single window (the majority
 * one). Tabs of internal pages are left alone.
 */
export async function consolidateDomainsByWindow() {
    const tabs = await api.tabs.query({});
    const moves = computeDomainSortMoves(tabs);

    for (const { tab, targetWindowId } of moves) {
        await moveTabAvoidingActive(tab, targetWindowId);
    }
    native.scheduleSync(); // Moved tabs may need their native mirror again.
    state.notify();
}