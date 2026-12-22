/**
 * VerticalStackImproved - tab URL policies shared across modules.
 *
 * Internal pages are protected from every bulk action: hibernation,
 * inactive cleanup, duplicate removal and native mirroring.
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @license   MIT (See LICENSE file for details)
 */

/** URL prefixes treated as internal pages. */
export const NON_BULK_ACTION_PREFIXES = ['about:', 'chrome:', 'moz-extension:'];

/** True for external URLs usable by bulk actions. */
export function isExternalUrl(url) {
    return Boolean(url) && !NON_BULK_ACTION_PREFIXES.some(prefix => url.startsWith(prefix));
}