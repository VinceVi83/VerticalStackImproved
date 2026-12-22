/**
 * VerticalStackImproved - DOM rendering.
 *
 * Builds the whole panel content (view switch, groups, tab rows) from the
 * state. Every refresh goes through scheduleRender(), a debounced entry
 * point shared by all events, so rapid tab updates cannot overlap renders.
 *
 * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */
import { api, hasNativeGroups } from './api.js';
import * as state from './state.js';
import * as actions from './actions.js';
import { makeGroupDraggable, makeGroupReorderTarget, makeTabDraggable, makeTabDropTarget } from './dnd.js';
import { showContextMenu } from './menu.js';

const tabList = document.getElementById('tab-list');

/** Debounce window (ms) shared by every render trigger. */
const RENDER_DEBOUNCE_MS = 80;

/** Time (ms) before an armed confirmation button resets. */
const CONFIRM_TIMEOUT_MS = 3000;

let renderPending = false;

/** Schedules a debounced render; safe to call from any event handler. */
export function scheduleRender() {
    if (renderPending) {
        return;
    }
    renderPending = true;
    setTimeout(async () => {
        renderPending = false;
        try {
            await render();
        } catch (err) {
            console.error('[VerticalStackImproved] render failed', err);
        }
    }, RENDER_DEBOUNCE_MS);
}

/** Full panel render: view switch + groups of the active view. */
export async function render() {
    const { view, filter } = state.getState();
    const tabs = await api.tabs.query({});

    tabList.replaceChildren();
    renderViewSwitch();
    renderCleanupBar(tabs);

    if (view === 'site') {
        renderBySite(tabs, filter);
    } else {
        renderByGroups(tabs, filter);
    }
}

/** True when a tab matches the search filter (title or URL, case-insensitive). */
function matchesFilter(tab, filter) {
    if (!filter) {
        return true;
    }
    return (tab.title || '').toLowerCase().includes(filter)
        || (tab.url || '').toLowerCase().includes(filter);
}

/** True when a closed member URL matches the search filter (no title available). */
function matchesUrlFilter(url, filter) {
    return !filter || url.toLowerCase().includes(filter);
}

/** 'By site' / 'My Group' switch. */
function renderViewSwitch() {
    const { view } = state.getState();
    const header = document.createElement('div');
    header.className = 'view-switch';

    const btnSite = document.createElement('button');
    btnSite.type = 'button';
    btnSite.className = `view-btn ${view === 'site' ? 'active' : ''}`;
    btnSite.id = 'btn-site';
    btnSite.textContent = 'By site';
    btnSite.onclick = () => state.setView('site');

    const btnGroup = document.createElement('button');
    btnGroup.type = 'button';
    btnGroup.className = `view-btn ${view === 'group' ? 'active' : ''}`;
    btnGroup.id = 'btn-group';
    btnGroup.textContent = 'My Group';
    btnGroup.onclick = () => state.setView('group');

    header.append(btnSite, btnGroup);
    tabList.appendChild(header);
}

/** Groups tabs alphabetically by domain (www. stripped). */
function renderBySite(tabs, filter) {
    const groupsByDomain = {};

    for (const tab of tabs) {
        let domain;
        try {
            domain = new URL(tab.url).hostname.replace('www.', '');
        } catch {
            continue; // Unparseable URL (internal schemes…): skipped, as in v1.1.
        }
        if (!matchesFilter(tab, filter)) {
            continue;
        }
        if (!groupsByDomain[domain]) {
            groupsByDomain[domain] = [];
        }
        groupsByDomain[domain].push(tab);
    }

    const sortedDomains = Object.entries(groupsByDomain)
        .sort(([nameA], [nameB]) => nameA.toLowerCase().localeCompare(nameB.toLowerCase()));

    for (const [domain, domainTabs] of sortedDomains) {
        createGroupUI(domain, domainTabs, false);
    }
}

/** Virtual groups in display order, plus the "Unsorted Tabs" pseudo-group. */
function renderByGroups(tabs, filter) {
    renderAddGroupRow();

    const { groups } = state.getState();
    const openUrls = new Set(tabs.map(tab => tab.url));

    for (const groupName of Object.keys(groups)) {
        const groupUrls = groups[groupName];
        const groupTabs = tabs.filter(tab =>
            groupUrls.includes(tab.url) && matchesFilter(tab, filter)
        );

        // Permanent groups also list their closed members (as checkable rows).
        const closedUrls = state.isPermanent(groupName)
            ? groupUrls.filter(url => !openUrls.has(url) && matchesUrlFilter(url, filter))
            : [];

        const groupEl = createGroupUI(groupName, groupTabs, true, closedUrls);
        makeGroupDraggable(groupEl, groupName);
        makeGroupReorderTarget(groupEl, groupName);
    }

    const groupedUrls = new Set(Object.values(groups).flat());
    const orphans = tabs.filter(tab => !groupedUrls.has(tab.url) && matchesFilter(tab, filter));

    if (orphans.length > 0) {
        createGroupUI(state.UNSORTED_TITLE, orphans, false);
    }
}

/** "Group name…" input + "+" button shown on top of the group view. */
function renderAddGroupRow() {
    const row = document.createElement('div');
    row.className = 'group-actions-header';

    const input = document.createElement('input');
    input.type = 'text';
    input.id = 'new-group-name';
    input.className = 'new-group-input';
    input.placeholder = 'Group name...';

    const btnAdd = document.createElement('button');
    btnAdd.type = 'button';
    btnAdd.id = 'confirm-add';
    btnAdd.textContent = '+';

    const submit = () => actions.createGroup(input.value);
    btnAdd.onclick = submit;
    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            submit();
        }
    });

    row.append(input, btnAdd);
    tabList.appendChild(row);
}

/**
 * Builds one group: header (collapse toggle + action buttons) and, when
 * expanded, its tab rows. Returns the container element.
 *
 * @param {string} title        group title (domain, group name or "Unsorted Tabs")
 * @param {Object[]} domainTabs tabs to display (already filter-matched)
 * @param {boolean} isVirtual   true for user groups (extra buttons + reorder DnD)
 * @param {string[]} closedUrls closed members of a permanent group (checkable)
 */
function createGroupUI(title, domainTabs, isVirtual, closedUrls = []) {
    const isCollapsed = state.isCollapsed(title);

    const container = document.createElement('div');
    container.className = `group-container ${isCollapsed ? 'group-collapsed' : ''}`;

    const header = document.createElement('div');
    header.className = 'group-header';

    const toggleArea = document.createElement('div');
    toggleArea.className = 'group-toggle-area';

    const arrow = document.createElement('span');
    arrow.className = 'arrow';
    arrow.textContent = isCollapsed ? '▶' : '▼';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'group-title';
    titleSpan.textContent = `${title} (${domainTabs.length + closedUrls.length})`;

    toggleArea.append(arrow, titleSpan);
    toggleArea.onclick = () => state.toggleCollapsed(title);

    const actionsArea = document.createElement('div');
    actionsArea.className = 'group-actions-area';

    const addBtn = createActionButton('add-to-virtual', 'Add to group', '➕');
    const hibBtn = createActionButton('hibernate-group', 'Hibernate this group: tabs reload when revisited (active & playing tabs are skipped)', '🌙');
    const mergeBtn = createActionButton('merge-group', 'Merge windows here', '🪟');

    actionsArea.append(addBtn, hibBtn, mergeBtn);

    if (isVirtual) {
        const isPermanentGroup = state.isPermanent(title);
        const permanentBtn = createActionButton(
            'permanent-toggle',
            isPermanentGroup
                ? 'Permanent group: members stay when tabs are closed (click to disable)'
                : 'Make permanent: members stay when tabs are closed (click to enable)',
            '📌'
        );
        if (isPermanentGroup) {
            permanentBtn.classList.add('permanent-on');
        }
        permanentBtn.onclick = (event) => {
            event.stopPropagation();
            actions.togglePermanentGroup(title);
        };
        // The pin comes first: it is a group state, not an action on tabs.
        actionsArea.prepend(permanentBtn);

        // Native mirroring checkbox: permanent groups mirror automatically
        // (checked + disabled); temporary groups opt in by checking it.
        if (hasNativeGroups) {
            const mirrorCheckbox = document.createElement('input');
            mirrorCheckbox.type = 'checkbox';
            mirrorCheckbox.className = 'native-mirror-checkbox';
            mirrorCheckbox.checked = isPermanentGroup || state.isNativeMirror(title);
            mirrorCheckbox.disabled = isPermanentGroup;
            mirrorCheckbox.title = isPermanentGroup
                ? 'Permanent group: tabs are always mirrored to a native browser group'
                : 'Mirror this group to a native browser group';
            mirrorCheckbox.setAttribute('aria-label', mirrorCheckbox.title);
            mirrorCheckbox.addEventListener('click', (event) => event.stopPropagation());
            mirrorCheckbox.addEventListener('change', () => actions.toggleNativeMirror(title));
            actionsArea.insertBefore(mirrorCheckbox, permanentBtn.nextSibling);
        }
    }

    if (isVirtual) {
        const renameBtn = createActionButton('rename-group', 'Rename', '✏️');
        const dissolveBtn = createActionButton('dissolve-group', 'Dissolve (Keep tabs)', '✕');
        const flushBtn = createActionButton('flush-group', 'Close all tabs', '🗑️');

        renameBtn.onclick = (event) => {
            event.stopPropagation();
            startInlineRename(titleSpan, title);
        };

        dissolveBtn.onclick = (event) => {
            event.stopPropagation();
            actions.dissolveGroup(title);
        };

        attachFlushConfirmation(flushBtn, title);

        actionsArea.append(renameBtn, dissolveBtn, flushBtn);
    }

    addBtn.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        event.stopPropagation();
        showContextMenu(event, title, domainTabs);
    });

    addBtn.onclick = (event) => {
        event.stopPropagation();
        actions.addTabsToGroup(title.trim(), domainTabs);
    };

    hibBtn.onclick = async (event) => {
        event.stopPropagation();
        await actions.hibernateTabs(domainTabs);
    };

    mergeBtn.onclick = async (event) => {
        event.stopPropagation();
        await actions.mergeIntoCurrentWindow(domainTabs);
    };

    header.append(toggleArea, actionsArea);
    container.appendChild(header);

    if (!isCollapsed) {
        appendTabRows(container, sortTabs(domainTabs));
        appendClosedMemberRows(container, title, closedUrls);
    }

    makeTabDropTarget(container, title);

    tabList.appendChild(container);
    return container;
}

/** Small helper building a header action button. */
function createActionButton(className, tooltip, icon) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn-action ${className}`;
    btn.title = tooltip;
    btn.textContent = icon;
    return btn;
}

/**
 * Two-step confirmation wiring shared by impactful buttons: the first click
 * arms the button for a few seconds ("Confirm ?"), the second one runs it.
 */
function attachConfirmStep(btn, label, onConfirm) {
    btn.onclick = (event) => {
        event.stopPropagation();

        if (!btn.classList.contains('confirm-mode')) {
            btn.classList.add('confirm-mode');
            btn.textContent = 'Confirm ?';
            setTimeout(() => {
                btn.classList.remove('confirm-mode');
                btn.textContent = label();
            }, CONFIRM_TIMEOUT_MS);
            return;
        }

        onConfirm();
    };
}

/** Destructive "Close all tabs" button of a group header. */
function attachFlushConfirmation(flushBtn, groupName) {
    attachConfirmStep(flushBtn, () => '🗑️', () => actions.flushGroup(groupName));
}

/**
 * Inline group rename: Enter or blur confirms, Escape cancels.
 * An empty or unchanged name simply restores the previous title.
 */
function startInlineRename(titleSpan, oldName) {
    titleSpan.textContent = '';

    const input = document.createElement('input');
    input.type = 'text';
    input.id = 'edit-group-name';
    input.value = oldName;
    titleSpan.appendChild(input);
    input.focus();

    let settled = false;
    const finish = (shouldCommit) => {
        if (settled) {
            return;
        }
        settled = true;

        const newName = input.value.trim();
        if (shouldCommit && newName && newName !== oldName) {
            actions.renameGroup(oldName, newName);
        } else {
            state.notify(); // Cancel (or no-op): re-render to restore the title.
        }
    };

    input.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
            finish(true);
        }
        if (event.key === 'Escape') {
            finish(false);
        }
    });
    input.addEventListener('blur', () => finish(true));
}

/** Audible tabs first, then URL, then title (v1.1 ordering). */
function sortTabs(tabs) {
    return [...tabs].sort((a, b) => {
        const audioDiff = (b.audible ? 1 : 0) - (a.audible ? 1 : 0);
        if (audioDiff !== 0) {
            return audioDiff;
        }
        const urlDiff = (a.url || '').localeCompare(b.url || '');
        if (urlDiff !== 0) {
            return urlDiff;
        }
        return (a.title || '').localeCompare(b.title || '');
    });
}

/** Appends one row per tab (favicon, audio marker, title, close button). */
function appendTabRows(container, tabs) {
    for (const tab of tabs) {
        const item = document.createElement('div');
        item.className = `tab-item ${tab.active ? 'tab-active' : ''}`;

        const audioWrapper = document.createElement('div');
        audioWrapper.className = 'tab-audio-wrapper';
        // A discarded tab cannot play sound; the audio marker keeps priority.
        audioWrapper.textContent = tab.audible ? '🔊' : (tab.discarded === true ? '💤' : '');
        if (tab.discarded === true) {
            item.classList.add('tab-discarded');
        }

        const icon = document.createElement('img');
        icon.src = tab.favIconUrl || 'icon.png';
        icon.width = 16;
        icon.alt = '';
        icon.onerror = () => { icon.src = 'icon.png'; };

        const text = document.createElement('span');
        text.className = 'tab-title-text';
        text.textContent = tab.title;
        text.title = tab.discarded === true ? `${tab.title} (hibernated — reloads on visit)` : tab.title;

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'btn-close-tab';
        closeBtn.textContent = '✕';
        closeBtn.onclick = (event) => {
            event.stopPropagation();
            actions.closeTab(tab.id);
        };

        item.append(audioWrapper, icon, text, closeBtn);
        item.onclick = () => actions.activateTab(tab.id);
        makeTabDraggable(item, tab.id);

        container.appendChild(item);
    }
}

/** Rows for closed members of permanent groups: the checkbox reopens the tab. */
function appendClosedMemberRows(container, groupName, closedUrls) {
    for (const url of closedUrls) {
        const item = document.createElement('div');
        item.className = 'tab-item tab-closed';
        item.title = 'Closed tab — click to reopen';

        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.className = 'tab-reopen-checkbox';
        // The click must not reach the row handler (which would reopen twice).
        checkbox.addEventListener('click', (event) => event.stopPropagation());
        checkbox.addEventListener('change', () => actions.reopenTab(url));

        const text = document.createElement('span');
        text.className = 'tab-title-text';
        text.textContent = formatClosedUrl(url);
        text.title = url;

        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'btn-close-tab';
        removeBtn.textContent = '✕';
        removeBtn.title = 'Remove from group';
        removeBtn.onclick = (event) => {
            event.stopPropagation();
            actions.removeGroupMember(groupName, url);
        };

        item.append(checkbox, text, removeBtn);
        item.onclick = () => actions.reopenTab(url);

        container.appendChild(item);
    }
}

/** "hostname/pathname" display for a closed member (no title available). */
function formatClosedUrl(url) {
    try {
        const parsed = new URL(url);
        return parsed.hostname + parsed.pathname;
    } catch {
        return url;
    }
}

/**
 * Tools bar: inactive cleanup (🧹), duplicate removal (👥) and window
 * consolidation (🗂). Counters show how many tabs each action would touch;
 * every button uses the two-step confirmation.
 */
function renderCleanupBar(tabs) {
    const bar = document.createElement('div');
    bar.className = 'cleanup-bar';

    const inactiveCount = actions.computeInactiveTabs(tabs).length;
    const duplicateCount = actions.computeDuplicateTabs(tabs).length;
    const sortMoves = actions.computeDomainSortMoves(tabs);

    const cleanupBtn = createActionButton(
        'cleanup-btn',
        `Close tabs not seen for ${state.getInactiveDays()}+ days`,
        `🧹 ${inactiveCount}`
    );
    cleanupBtn.id = 'btn-cleanup';
    if (inactiveCount === 0) {
        cleanupBtn.classList.add('cleanup-empty');
    }
    attachConfirmStep(cleanupBtn, () => `🧹 ${inactiveCount}`, () => actions.closeInactiveTabs());

    const duplicateBtn = createActionButton(
        'cleanup-btn dedupe-btn',
        `Close duplicate tabs (${duplicateCount} to close) — keeps the viewed tab, else the first opened`,
        `👥 ${duplicateCount}`
    );
    if (duplicateCount === 0) {
        duplicateBtn.classList.add('cleanup-empty');
    }
    attachConfirmStep(duplicateBtn, () => `👥 ${duplicateCount}`, () => actions.closeDuplicateTabs());

    const sortBtn = createActionButton(
        'cleanup-btn sort-btn',
        `Group tabs of the same domain into one window (${sortMoves.length} tab(s) to move) — majority window wins`,
        `🗂 ${sortMoves.length}`
    );
    if (sortMoves.length === 0) {
        sortBtn.classList.add('cleanup-empty');
    }
    attachConfirmStep(sortBtn, () => `🗂 ${sortMoves.length}`, () => actions.consolidateDomainsByWindow());

    // Hibernation is reversible (tabs reload on visit, like Firefox's
    // "Unload Tab"), so this button acts immediately — no confirmation.
    const hibernateCount = actions.computeHibernateCandidates(tabs).length;
    const hibernateBtn = createActionButton(
        'cleanup-btn hibernate-btn',
        `Hibernate all tabs except the active one (${hibernateCount} to hibernate) — they reload when revisited`,
        `💤 ${hibernateCount}`
    );
    if (hibernateCount === 0) {
        hibernateBtn.classList.add('cleanup-empty');
    }
    hibernateBtn.onclick = (event) => {
        event.stopPropagation();
        actions.hibernateAllTabs();
    };

    const daysInput = document.createElement('input');
    daysInput.type = 'number';
    daysInput.id = 'inactive-days';
    daysInput.min = '1';
    daysInput.max = '365';
    daysInput.value = String(state.getInactiveDays());
    daysInput.setAttribute('aria-label', 'Inactivity threshold in days');
    daysInput.addEventListener('change', () => actions.setInactiveDays(daysInput.value));

    const label = document.createElement('span');
    label.className = 'cleanup-label';
    label.textContent = 'days';

    bar.append(cleanupBtn, daysInput, label, duplicateBtn, sortBtn, hibernateBtn);
    tabList.appendChild(bar);
}