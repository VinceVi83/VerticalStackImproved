/**
 * VerticalStackImproved
 * improved vertical tab management for Opera GX & Firefox
 * * @author    Vincent Nguyen (VinceVi83)
 * @contact   Vincent@Nguyen.LT
 * @link      https://github.com/VinceVi83
 * @license   MIT (See LICENSE file for details)
 * @copyright (c) 2026 Vincent Nguyen
 */

var chrome = chrome || browser;

const tabList = document.getElementById('tab-list');
const searchInput = document.getElementById('search');
let currentView = 'site';
let virtualGroups = {};
let collapsedGroups = new Set();

chrome.storage.local.get(['myGroups', 'myGroupsOrder'], (res) => {
    if (res.myGroups) {
        if (res.myGroupsOrder && Array.isArray(res.myGroupsOrder)) {
            const orderedGroups = {};
            res.myGroupsOrder.forEach(name => {
                if (res.myGroups[name]) {
                    orderedGroups[name] = res.myGroups[name];
                }
            });
            virtualGroups = { ...orderedGroups, ...res.myGroups };
        } else {
            const sortedKeys = Object.keys(res.myGroups).sort((a, b) => a.localeCompare(b));
            virtualGroups = {};
            sortedKeys.forEach(k => virtualGroups[k] = res.myGroups[k]);
        }
    }
    renderTabs();
});

async function renderTabs() {
    const tabs = await chrome.tabs.query({});
    const filter = (searchInput.value || "").toLowerCase();
    while (tabList.firstChild) {
        tabList.removeChild(tabList.firstChild);
    }

    renderHeader();

    if (currentView === 'site') {
        renderBySite(tabs, filter);
    } else {
        renderByVirtualGroups(tabs, filter);
    }
}

function renderHeader() {
    const header = document.createElement('div');
    header.className = 'view-switch';

    const btnSite = document.createElement('button');
    btnSite.className = `view-btn ${currentView === 'site' ? 'active' : ''}`;
    btnSite.id = 'btn-site';
    btnSite.textContent = 'By site';
    btnSite.onclick = () => { currentView = 'site'; renderTabs(); };

    const btnGroup = document.createElement('button');
    btnGroup.className = `view-btn ${currentView === 'group' ? 'active' : ''}`;
    btnGroup.id = 'btn-group';
    btnGroup.textContent = 'My Group';
    btnGroup.onclick = () => { currentView = 'group'; renderTabs(); };

    header.appendChild(btnSite);
    header.appendChild(btnGroup);
    tabList.appendChild(header);
}

function renderByVirtualGroups(tabs, filter) {
    const addContainer = document.createElement('div');
    addContainer.className = 'group-actions-header';
    const input = document.createElement('input');
    input.type = 'text';
    input.id = 'new-group-name';
    input.className = 'new-group-input';
    input.placeholder = 'Group name...';

    const btnAdd = document.createElement('button');
    btnAdd.id = 'confirm-add';
    btnAdd.textContent = '+';
    
    addContainer.appendChild(input);
    addContainer.appendChild(btnAdd);
    tabList.appendChild(addContainer);

    document.getElementById('confirm-add').onclick = () => {
        const input = document.getElementById('new-group-name');
        const name = input.value.trim();
        if (name && !virtualGroups[name]) {
            virtualGroups[name] = [];
            saveGroups();
            renderTabs();
        }
    };

    Object.keys(virtualGroups).forEach(groupName => {
        const groupUrls = virtualGroups[groupName];
        const groupTabs = tabs.filter(t => 
            groupUrls.includes(t.url) && 
            (t.title.toLowerCase().includes(filter) || t.url.toLowerCase().includes(filter))
        );
        const groupEl = createGroupUI(groupName, groupTabs, true);
        
        
        groupEl.draggable = true;
        groupEl.addEventListener('dragstart', (e) => {
            if (e.target === groupEl) {
                e.dataTransfer.setData('sourceGroupName', groupName);
                e.dataTransfer.effectAllowed = 'move';
                e.stopPropagation();
            }
        });

        groupEl.addEventListener('dragover', (e) => {
            const sourceName = e.dataTransfer.getData('sourceGroupName');
            if (sourceName && sourceName !== groupName) {
                e.preventDefault();
                groupEl.classList.add('group-drag-over');
            }
        });

        groupEl.addEventListener('dragleave', () => groupEl.classList.remove('group-drag-over'));

        groupEl.addEventListener('drop', (e) => {
            const sourceName = e.dataTransfer.getData('sourceGroupName');
            if (sourceName && sourceName !== groupName) {
                e.preventDefault();
                reorderGroups(sourceName, groupName);
            }
        });
    });

    const allGroupedUrls = Object.values(virtualGroups).flat();
    const orphans = tabs.filter(t => 
        !allGroupedUrls.includes(t.url) && 
        (t.title.toLowerCase().includes(filter) || t.url.toLowerCase().includes(filter))
    );
    if (orphans.length > 0) {
        createGroupUI("Unsorted Tabs", orphans, false);
    }
}

function renderBySite(tabs, filter) {
    const groups = {};
    tabs.forEach(tab => {
        try {
            const domain = new URL(tab.url).hostname.replace('www.', '');
            const matches = tab.title.toLowerCase().includes(filter) || 
                            tab.url.toLowerCase().includes(filter);
            
            if (matches) {
                if (!groups[domain]) groups[domain] = [];
                groups[domain].push(tab);
            }
        } catch (e) { /* Handle invalid URLs like 'chrome://' */ }
    });

    Object.entries(groups)
    .sort(([nameA], [nameB]) => nameA.toLowerCase().localeCompare(nameB.toLowerCase()))
    .forEach(([name, tbs]) => createGroupUI(name, tbs, false));
}

function createGroupUI(title, domainTabs, isVirtual) {
    const isCollapsed = collapsedGroups.has(title);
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
    titleSpan.textContent = `${title} (${domainTabs.length})`;
    
    toggleArea.append(arrow, titleSpan);
    toggleArea.onclick = () => {
        if (isCollapsed) collapsedGroups.delete(title);
        else collapsedGroups.add(title);
        renderTabs();
    };

    const actionsArea = document.createElement('div');
    actionsArea.className = 'group-actions-area';
    
    const createBtn = (className, titleText, icon) => {
        const btn = document.createElement('button');
        btn.className = `btn-action ${className}`;
        btn.title = titleText;
        btn.textContent = icon;
        return btn;
    };

    const addBtn = createBtn('add-to-virtual', 'Add to group', '➕');
    const hibBtn = createBtn('hibernate-group', 'Hibernate', '🌙');
    const mergeBtn = createBtn('merge-group', 'Merge windows here', '🪟');

    actionsArea.append(addBtn, hibBtn, mergeBtn);

    if (isVirtual) {
        const renameBtn = createBtn('rename-group', 'Rename', '✏️');
        const dissolveBtn = createBtn('dissolve-group', 'Dissolve (Keep tabs)', '✕');
        const flushBtn = createBtn('flush-group', 'Close all tabs', '🗑️');
        
        renameBtn.onclick = (e) => {
            e.stopPropagation();
            titleSpan.textContent = '';
            const input = document.createElement('input');
            input.type = 'text';
            input.id = 'edit-group-name';
            input.value = title;
            titleSpan.appendChild(input);
            input.focus();
            
            const finalize = () => {
                const newName = input.value.trim();
                if (newName && newName !== title) {
                    virtualGroups[newName] = virtualGroups[title];
                    delete virtualGroups[title];
                    collapsedGroups.delete(title);
                    saveGroups(); 
                } else { 
                    renderTabs(); 
                }
            };

            input.onkeydown = (ev) => { 
                if(ev.key === 'Enter') { input.onblur = null; finalize(); }
                if(ev.key === 'Escape') { input.onblur = null; renderTabs(); }
            };
            input.onblur = finalize;
        };

        dissolveBtn.onclick = (e) => {
            e.stopPropagation();
            delete virtualGroups[title];
            saveGroups();
        };

        flushBtn.onclick = (e) => {
            e.stopPropagation();
            if (!flushBtn.classList.contains('confirm-mode')) {
                flushBtn.classList.add('confirm-mode');
                flushBtn.textContent = 'Confirm ?';
                setTimeout(() => { 
                    flushBtn.classList.remove('confirm-mode'); 
                    flushBtn.textContent = '🗑️'; 
                }, 3000);
            } else {
                const urlsToRemove = virtualGroups[title];
                chrome.tabs.query({}, (allTabs) => {
                    const ids = allTabs.filter(t => urlsToRemove.includes(t.url)).map(t => t.id);
                    if (ids.length) chrome.tabs.remove(ids);
                    delete virtualGroups[title];
                    saveGroups();
                });
            }
        };

        actionsArea.append(renameBtn, dissolveBtn, flushBtn);
    }
    
    addBtn.addEventListener('contextmenu', (e) => {
        e.preventDefault(); 
        e.stopPropagation();
        showContextMenu(e, title, domainTabs);
    });

    addBtn.onclick = (e) => { 
        e.stopPropagation(); 
        addTabsToGroup(title.trim(), domainTabs); 
    };

    hibBtn.onclick = (e) => { 
        e.stopPropagation(); 
        domainTabs.forEach(t => {
            if (t.id && t.url && !t.url.startsWith('about:') && !t.url.startsWith('chrome:')) {
                chrome.tabs.discard(t.id, () => {
                    if (chrome.runtime.lastError) { }
                });
            }
        }); 
    };

    mergeBtn.onclick = async (e) => {
        e.stopPropagation();
        try {
            const currentWin = await chrome.windows.getCurrent();
            for (const tab of domainTabs) {
                if (tab.id && tab.windowId !== currentWin.id && !tab.active) {
                    await chrome.tabs.move(tab.id, { windowId: currentWin.id, index: -1 }).catch(() => {});
                }
            }
        } catch (err) {
            console.error(err);
        }
        renderTabs();
    };

    header.append(toggleArea, actionsArea);
    container.appendChild(header);

    if (!isCollapsed) {
        const sortedTabs = [...domainTabs].sort((a, b) => {
        const audioDiff = (b.audible ? 1 : 0) - (a.audible ? 1 : 0);
        if (audioDiff !== 0) return audioDiff;

        const urlDiff = (a.url || "").localeCompare(b.url || "");
        if (urlDiff !== 0) return urlDiff;

        return (a.title || "").localeCompare(b.title || "");
    });
        
        sortedTabs.forEach(tab => {
            const item = document.createElement('div');
            item.className = `tab-item ${tab.active ? 'tab-active' : ''}`;
            item.draggable = true;

            const audioWrapper = document.createElement('div');
            audioWrapper.className = 'tab-audio-wrapper';
            audioWrapper.textContent = tab.audible ? '🔊' : '';

            const icon = document.createElement('img');
            icon.src = tab.favIconUrl || 'icon.png';
            icon.width = 16;
            icon.onerror = () => { icon.src = 'icon.png'; };

            const text = document.createElement('span');
            text.className = 'tab-title-text';
            text.textContent = tab.title;
            text.title = tab.title;

            const closeBtn = document.createElement('button');
            closeBtn.className = 'btn-close-tab';
            closeBtn.textContent = '✕';
            closeBtn.onclick = (e) => { e.stopPropagation(); chrome.tabs.remove(tab.id); };

            item.append(audioWrapper, icon, text, closeBtn);
            item.onclick = () => chrome.tabs.update(tab.id, { active: true });
            item.ondragstart = (e) => e.dataTransfer.setData('tabId', tab.id);
            
            container.appendChild(item);
        });
    }

    container.ondragover = (e) => { e.preventDefault(); if (currentView === 'group') container.classList.add('drag-over'); };
    container.ondragleave = () => container.classList.remove('drag-over');
    container.ondrop = (e) => {
        e.preventDefault();
        container.classList.remove('drag-over');
        const tabId = parseInt(e.dataTransfer.getData('tabId'));
        if (currentView === 'group') moveToGroup(tabId, title);
    };

    tabList.appendChild(container);
    return container;
}

function showContextMenu(e, title, domainTabs) {
    const existingMenu = document.getElementById('custom-context-menu');
    if (existingMenu) existingMenu.remove();

    const menu = document.createElement('div');
    menu.id = 'custom-context-menu';
    menu.style.left = `${Math.min(e.clientX, window.innerWidth - 190)}px`;
    menu.style.top = `${Math.min(e.clientY, window.innerHeight - 260)}px`;

    Object.keys(virtualGroups).forEach(groupName => {
        const item = document.createElement('div');
        item.className = 'context-menu-item';
        item.textContent = `Add to: ${groupName}`;
        item.onclick = () => { addTabsToGroup(groupName, domainTabs); menu.remove(); };
        menu.appendChild(item);
    });

    const newGroupItem = document.createElement('div');
    newGroupItem.className = 'context-menu-new-group';
    newGroupItem.textContent = "+ New Group...";
    newGroupItem.onclick = () => { addTabsToGroup(title.trim(), domainTabs); menu.remove(); };
    menu.appendChild(newGroupItem);

    document.body.appendChild(menu);
    const closeMenu = () => { menu.remove(); document.removeEventListener('click', closeMenu); };
    setTimeout(() => document.addEventListener('click', closeMenu), 10);
}

function addTabsToGroup(groupName, tabsToAdd) {
    if (!virtualGroups[groupName]) {
        virtualGroups[groupName] = []; 
    }
    
    const allGroupedUrls = Object.values(virtualGroups).flat();
    let count = 0;

    tabsToAdd.forEach(t => {
        if (t.url && !allGroupedUrls.includes(t.url)) {
            virtualGroups[groupName].push(t.url);
            allGroupedUrls.push(t.url);
            count++;
        }
    });
    if (count > 0) saveGroups();
}

function reorderGroups(sourceName, targetName) {
    const currentKeys = Array.from(document.querySelectorAll('.group-container'))
                             .map(el => el.querySelector('.group-title')?.textContent.split(' (')[0])
                             .filter(name => name && name !== "Unsorted Tabs");

    const fromIndex = currentKeys.indexOf(sourceName);
    const toIndex = currentKeys.indexOf(targetName);
    
    if (fromIndex !== -1 && toIndex !== -1) {
        currentKeys.splice(fromIndex, 1);
        currentKeys.splice(toIndex, 0, sourceName);
        
        const newOrderedObject = {};
        currentKeys.forEach(k => {
            if (virtualGroups[k]) newOrderedObject[k] = virtualGroups[k];
        });
        
        virtualGroups = newOrderedObject;
        saveGroups();
    }
}

function moveToGroup(tabId, groupName) {
    const numericId = parseInt(tabId, 10);
    if (isNaN(numericId)) return;

    chrome.tabs.get(numericId, (tab) => {
        if (chrome.runtime.lastError || !tab || !tab.url) return;
        
        const url = tab.url;
        Object.keys(virtualGroups).forEach(name => {
            virtualGroups[name] = virtualGroups[name].filter(u => u !== url);
        });
        if (virtualGroups[groupName]) {
            virtualGroups[groupName].push(url);
        }
        saveGroups();
    });
}

function saveGroups() {
    const groupOrder = Object.keys(virtualGroups);
    chrome.storage.local.set({ 
        myGroups: virtualGroups,
        myGroupsOrder: groupOrder 
    }, () => renderTabs());
}

chrome.tabs.onUpdated.addListener(renderTabs);
chrome.tabs.onRemoved.addListener(() => {
    chrome.tabs.query({}, (tabs) => {
        const activeUrls = new Set(tabs.map(t => t.url));
        
        let changed = false;
        Object.keys(virtualGroups).forEach(name => {
            const originalLength = virtualGroups[name].length;
            virtualGroups[name] = virtualGroups[name].filter(url => activeUrls.has(url));
            if (virtualGroups[name].length !== originalLength) changed = true;
        });

        if (changed) {
            saveGroups();
        } else {
            renderTabs();
        }
    });
});

chrome.storage.onChanged.addListener((changes) => {
    if (changes.myGroups) {
        virtualGroups = changes.myGroups.newValue || {};
        renderTabs();
    }
});
searchInput.oninput = renderTabs;