/**
 * VerticalStackImproved - cross-browser WebExtension API layer.
 *
 * Firefox exposes the promise-based `browser` namespace while Chromium-based
 * browsers expose `chrome` (with promise support under Manifest V3).
 * Every other module goes through this single import instead of touching
 * the globals directly.
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */

/** The platform WebExtension API (`browser` on Firefox, `chrome` elsewhere). */
export const api = globalThis.browser ?? globalThis.chrome;

/**
 * True when the browser can create and manage native tab groups
 * (Firefox >= 133, Chromium >= 89). Every native-mirroring feature is gated
 * on this flag: browsers without support simply never show it.
 */
export const hasNativeGroups = Boolean(
    api.tabGroups
    && typeof api.tabGroups.query === 'function'
    && typeof api.tabGroups.update === 'function'
    && api.tabs
    && typeof api.tabs.group === 'function'
    && typeof api.tabs.ungroup === 'function'
);

/**
 * Awaits a promise-based API call and silently swallows failures.
 * Mirrors the old `chrome.runtime.lastError` checks: discarding or closing
 * a tab that disappeared mid-operation must not break the panel.
 *
 * @param {Promise} promise API call to run
 */
export async function ignoreErrors(promise) {
    try {
        await promise;
    } catch {
        /* The tab/window is gone: nothing to do. */
    }
}