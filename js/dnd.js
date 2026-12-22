/**
 * VerticalStackImproved - HTML5 drag & drop wiring.
 *
 * Two drag payloads travel through the panel:
 *   - sourceGroupName: a virtual group being reordered (group view only);
 *   - tabId: a tab row being dropped onto a group container.
 *
 * getData() is restricted during dragover in some browsers, so the group
 * currently dragged is also tracked in a module variable to drive the
 * hover highlight reliably on Firefox and Chromium.
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import * as state from './state.js';
import * as actions from './actions.js';

const GROUP_DRAG_TYPE = 'sourceGroupName';
const TAB_DRAG_TYPE = 'tabId';

/** Name of the group currently being dragged (same-document DnD only). */
let draggedGroupName = null;

/** Clears the drag highlight left over from an interrupted drag. */
function clearDragHighlights() {
    draggedGroupName = null;
    for (const el of document.querySelectorAll('.group-drag-over')) {
        el.classList.remove('group-drag-over');
    }
}

/** Makes a virtual group container reorderable (group view only). */
export function makeGroupDraggable(element, groupName) {
    element.draggable = true;

    element.addEventListener('dragstart', (event) => {
        if (event.target !== element) {
            return; // Only drags started on the container itself carry data.
        }
        draggedGroupName = groupName;
        event.dataTransfer.setData(GROUP_DRAG_TYPE, groupName);
        event.dataTransfer.effectAllowed = 'move';
        event.stopPropagation();
    });

    element.addEventListener('dragend', clearDragHighlights);
}

/**
 * Drop target reordering groups: dropping A onto B moves A into B's slot.
 * Self-drops and tab drags are ignored.
 */
export function makeGroupReorderTarget(element, groupName) {
    element.addEventListener('dragover', (event) => {
        if (!draggedGroupName || draggedGroupName === groupName) {
            return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        element.classList.add('group-drag-over');
    });

    element.addEventListener('dragleave', () => element.classList.remove('group-drag-over'));

    element.addEventListener('drop', (event) => {
        const sourceName = event.dataTransfer.getData(GROUP_DRAG_TYPE);
        element.classList.remove('group-drag-over');

        if (sourceName && sourceName !== groupName) {
            event.preventDefault();
            actions.reorderGroups(sourceName, groupName);
        }
    });
}

/** Makes a tab row draggable; the payload is its numeric tab id. */
export function makeTabDraggable(element, tabId) {
    element.draggable = true;
    element.ondragstart = (event) => event.dataTransfer.setData(TAB_DRAG_TYPE, String(tabId));
}

/**
 * Makes a group container accept tab drops (group view only, like v1.1).
 * Dropping on "Unsorted Tabs" removes the tab from its current group.
 */
export function makeTabDropTarget(container, groupName) {
    container.ondragover = (event) => {
        event.preventDefault();
        if (state.getState().view === 'group') {
            container.classList.add('drag-over');
        }
    };

    container.ondragleave = () => container.classList.remove('drag-over');

    container.ondrop = (event) => {
        event.preventDefault();
        container.classList.remove('drag-over');

        const tabId = parseInt(event.dataTransfer.getData(TAB_DRAG_TYPE), 10);
        if (state.getState().view === 'group') {
            actions.moveToGroup(tabId, groupName); // NaN ids are ignored there.
        }
    };
}