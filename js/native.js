/**
 * VerticalStackImproved - native browser tab group mirroring.
 *
 * One-way mirror: the open member tabs of every mirrored virtual group are
 * kept inside a native browser tab group with the same title, window by
 * window (tabs are never moved between windows here). Permanent groups
 * mirror automatically; temporary groups mirror while their header checkbox
 * is checked.
 *
 * Everything is gated by the browser capability (`hasNativeGroups`): on
 * browsers without the tabGroups API every function is a no-op, so the
 * feature can never block anything.
 *
 * Sync deliberately runs only while the panel is open (startup, membership
 * changes, tab events) - there is no background worker by design.
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import { api, hasNativeGroups, ignoreErrors } from './api.js';
import { isExternalUrl } from './urls.js';
import * as state from './state.js';

/** Native tab group colors (same names on Firefox and Chromium). */
const PALETTE = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

/** groupId value meaning "not in a native group". */
const UNGROUPED_ID = (api.tabGroups && api.tabGroups.TAB_GROUP_ID_NONE !== undefined)
    ? api.tabGroups.TAB_GROUP_ID_NONE
    : -1;

/** True when `name` currently mirrors to a native group. */
export function isMirrored(name) {
    return hasNativeGroups && (state.isPermanent(name) || state.isNativeMirror(name));
}

/** Names of the groups to mirror right now. */
export function mirroredGroupNames() {
    return state.getGroupNames().filter(isMirrored);
}

/** Deterministic palette color from the group name (stable across syncs). */
function colorForName(name) {
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
        hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
    }
    return PALETTE[hash % PALETTE.length];
}

/**
 * Ensures the open member tabs of `groupName` sit in the native group with
 * the same title, per window. Pinned tabs and internal pages are excluded
 * (grouping would unpin them); the color is only set when the native group
 * is created, so manual color changes are respected.
 */
export async function reconcileGroup(groupName) {
    if (!hasNativeGroups) {
        return;
    }
    try {
        const groupUrls = state.getGroups()[groupName];
        if (!groupUrls || groupUrls.length === 0) {
            return;
        }

        const tabs = await api.tabs.query({});
        const members = tabs.filter(tab =>
            tab.id !== undefined
            && groupUrls.includes(tab.url)
            && !tab.pinned
            && isExternalUrl(tab.url)
        );
        if (members.length === 0) {
            return;
        }

        // Native groups cannot span windows: mirror window by window.
        const windowIds = [...new Set(members.map(tab => tab.windowId))];
        for (const windowId of windowIds) {
            const windowMembers = members.filter(tab => tab.windowId === windowId);
            const existing = await api.tabGroups.query({ title: groupName, windowId });

            let nativeGroupId;
            if (existing.length > 0) {
                nativeGroupId = existing[0].id;
            } else {
                // Create from the first member tab, then name and color it.
                nativeGroupId = await api.tabs.group({ tabIds: [windowMembers[0].id] });
                await api.tabGroups.update(nativeGroupId, {
                    title: groupName,
                    color: colorForName(groupName)
                });
            }

            for (const tab of windowMembers) {
                if (tab.groupId !== nativeGroupId) {
                    await api.tabs.group({ tabIds: tab.id, groupId: nativeGroupId });
                }
            }
        }
    } catch (err) {
        // Mirroring must never break the panel: log and move on.
        console.error(`[VerticalStackImproved] native mirror failed for "${groupName}"`, err);
    }
}

/** Re-mirrors every mirrored group (startup and bulk changes). */
export async function syncAllMirrored() {
    for (const name of mirroredGroupNames()) {
        await reconcileGroup(name); // Errors are logged inside.
    }
}

let syncTimer = null;

/** Debounced full re-mirror, for tab events while the panel is open. */
export function scheduleSync() {
    if (!hasNativeGroups) {
        return;
    }
    clearTimeout(syncTimer);
    syncTimer = setTimeout(() => {
        syncTimer = null;
        syncAllMirrored();
    }, 400);
}

/** Removes the given tabs from whatever native group they sit in. */
export async function ungroupTabs(tabIds) {
    if (!hasNativeGroups || tabIds.length === 0) {
        return;
    }
    await ignoreErrors(api.tabs.ungroup(tabIds));
}

/**
 * Takes the open tabs whose URL is listed out of their native groups
 * (unchecking a group or dissolving it). The browser removes native groups
 * that become empty.
 */
export async function ungroupUrls(urls) {
    if (!hasNativeGroups || urls.length === 0) {
        return;
    }
    try {
        const tabs = await api.tabs.query({});
        const ids = tabs
            .filter(tab => urls.includes(tab.url)
                && tab.groupId !== undefined
                && tab.groupId !== UNGROUPED_ID)
            .map(tab => tab.id);
        await ungroupTabs(ids);
    } catch (err) {
        console.error('[VerticalStackImproved] native ungroup failed', err);
    }
}