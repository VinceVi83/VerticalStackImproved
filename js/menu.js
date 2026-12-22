/**
 * VerticalStackImproved - custom "Add to group" context menu.
 *
 * Opened by right-clicking the ➕ button of a group header; lists every
 * existing group plus a "+ New Group…" entry creating one named after the
 * current group title (v1.1 behavior).
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import * as state from './state.js';
import * as actions from './actions.js';

/** Clamping margins matching the menu CSS size (width 180px, max-height 250px). */
const MENU_CLAMP_WIDTH = 190;
const MENU_CLAMP_HEIGHT = 260;

/**
 * Shows the context menu at the cursor position.
 *
 * @param {MouseEvent} event      opening event (used for positioning)
 * @param {string} currentTitle   title of the group whose ➕ was right-clicked
 * @param {Object[]} tabs         tabs to add (the filtered group content)
 */
export function showContextMenu(event, currentTitle, tabs) {
    document.getElementById('custom-context-menu')?.remove();

    const menu = document.createElement('div');
    menu.id = 'custom-context-menu';
    menu.style.left = `${Math.min(event.clientX, window.innerWidth - MENU_CLAMP_WIDTH)}px`;
    menu.style.top = `${Math.min(event.clientY, window.innerHeight - MENU_CLAMP_HEIGHT)}px`;

    for (const groupName of state.getGroupNames()) {
        const item = document.createElement('div');
        item.className = 'context-menu-item';
        item.textContent = `Add to: ${groupName}`;
        item.onclick = () => {
            actions.addTabsToGroup(groupName, tabs);
            menu.remove();
        };
        menu.appendChild(item);
    }

    const newGroupItem = document.createElement('div');
    newGroupItem.className = 'context-menu-new-group';
    newGroupItem.textContent = '+ New Group...';
    newGroupItem.onclick = () => {
        actions.addTabsToGroup(currentTitle.trim(), tabs);
        menu.remove();
    };
    menu.appendChild(newGroupItem);

    document.body.appendChild(menu);

    const closeMenu = () => {
        menu.remove();
        document.removeEventListener('click', closeMenu);
    };
    // Deferred so the click that opened the menu does not close it again.
    setTimeout(() => document.addEventListener('click', closeMenu), 10);
}