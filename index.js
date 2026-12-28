const siyuan = require("siyuan");
const { Plugin, fetchSyncPost, showMessage } = siyuan;

const PREFIX = "custom-";
const STORAGE_COLLAPSED = "siyuan-doc-properties:collapsed";
const STORAGE_ORDER_CACHE = "siyuan-doc-properties:order";
const STORAGE_ORDER = "property-order.json";
const VALID_SUFFIX = /^[a-z][a-z0-9-]*$/;
const BUILTIN_ATTRS = ["bookmark", "name", "alias", "memo", "tags"];
const BUILTIN_LABELS = { bookmark: "bookmark", name: "name", alias: "alias", memo: "memo", tags: "tags" };
const BUILTIN_SUGGESTIONS = Object.values(BUILTIN_LABELS);

const TYPE_ICONS = {
    text: "iconAlignLeft",
    number: "iconNumber",
    checkbox: "iconCheck",
    url: "iconLink",
    date: "iconCalendar",
    list: "iconList",
};

const FALLBACK_TEXT = {
    zh: {
        properties: "属性",
        addProperty: "添加属性",
        addNamePlaceholder: "属性名",
        addValuePlaceholder: "值",
        save: "保存",
        cancel: "取消",
        deleteProperty: "删除属性",
        editKeyTitle: "点击重命名属性",
        editValueTitle: "点击编辑属性值",
        invalidName: "属性名只能包含小写字母、数字和连字符，且须以字母开头",
        nameExists: "已存在同名属性",
        emptyValue: "属性值不能为空",
        updatedExisting: "已更新同名属性的值",
        removeValue: "移除此值",
        dragHandle: "拖动排序",
        movedProperty: "已移动属性",
        saveFailed: "保存属性失败",
        pluginName: "文档属性面板",
        type_text: "文本",
        type_number: "数字",
        type_checkbox: "复选框",
        type_url: "链接",
        type_date: "日期",
        type_list: "列表",
    },
    en: {
        properties: "Properties",
        addProperty: "Add property",
        addNamePlaceholder: "Property name",
        addValuePlaceholder: "Value",
        save: "Save",
        cancel: "Cancel",
        deleteProperty: "Delete property",
        editKeyTitle: "Click to rename property",
        editValueTitle: "Click to edit value",
        invalidName: "Property names may only contain lowercase letters, digits and hyphens, and must start with a letter",
        nameExists: "A property with this name already exists",
        emptyValue: "Value cannot be empty",
        updatedExisting: "Updated the value of the existing property",
        removeValue: "Remove this value",
        dragHandle: "Drag to reorder",
        movedProperty: "Moved property",
        saveFailed: "Failed to save property",
        pluginName: "Doc Properties",
        type_text: "Text",
        type_number: "Number",
        type_checkbox: "Checkbox",
        type_url: "URL",
        type_date: "Date",
        type_list: "List",
    },
};

function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, (ch) => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        "\"": "&quot;",
        "'": "&#39;",
    }[ch]));
}

function icon(name) {
    return `<svg class="sdp-icon" aria-hidden="true"><use xlink:href="#${name}"></use></svg>`;
}

function detectType(value) {
    const v = String(value == null ? "" : value).trim();
    if (!v) return "text";
    if (/^(true|false)$/i.test(v)) return "checkbox";
    if (/^-?\d+(\.\d+)?$/.test(v)) return "number";
    if (/^https?:\/\/\S+$/i.test(v)) return "url";
    if (/^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/.test(v)) return "date";
    if (/[,，、;；]/.test(v)) return "list";
    return "text";
}

function normalizeSuffix(raw) {
    let s = String(raw == null ? "" : raw).trim().toLowerCase();
    if (s.startsWith(PREFIX)) s = s.slice(PREFIX.length);
    s = s.replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, "").replace(/-{2,}/g, "-");
    return s.replace(/^-+/, "").replace(/-+$/, "");
}

class DocPropertiesPlugin extends Plugin {
    t(key) {
        if (this.i18n && typeof this.i18n[key] === "string" && this.i18n[key]) return this.i18n[key];
        const lang = (window.siyuan && window.siyuan.config && window.siyuan.config.lang) || "en";
        const table = String(lang).toLowerCase().startsWith("zh") ? FALLBACK_TEXT.zh : FALLBACK_TEXT.en;
        return table[key] || key;
    }

    isReadonly() {
        const s = window.siyuan;
        return !!(s && ((s.config && s.config.readonly) || s.isPublish));
    }

    readCollapsed() {
        try {
            return localStorage.getItem(STORAGE_COLLAPSED) === "1";
        } catch (err) {
            return false;
        }
    }

    readOrder(docId) {
        if (this._orderCache && Array.isArray(this._orderCache[docId])) {
            return this._orderCache[docId].filter((key) => typeof key === "string");
        }
        if (this._orderCacheLoaded) return null;
        try {
            const raw = localStorage.getItem(STORAGE_ORDER_CACHE);
            if (!raw) return null;
            const all = JSON.parse(raw);
            return all && Array.isArray(all[docId]) ? all[docId].filter((key) => typeof key === "string") : null;
        } catch (err) {
            return null;
        }
    }

    writeOrder(docId, order) {
        const clean = Array.from(new Set((order || []).filter((key) => typeof key === "string")));
        if (!this._orderCache || typeof this._orderCache !== "object" || Array.isArray(this._orderCache)) {
            this._orderCache = {};
        }
        this._orderCache[docId] = clean;
        try {
            const raw = localStorage.getItem(STORAGE_ORDER_CACHE);
            let cache = raw ? JSON.parse(raw) : {};
            if (!cache || typeof cache !== "object" || Array.isArray(cache)) cache = {};
            cache[docId] = clean;
            localStorage.setItem(STORAGE_ORDER_CACHE, JSON.stringify(cache));
        } catch (err) {
            // Local storage is only a cache; the order still lives in plugin data.
        }
        if (typeof this.saveData === "function") {
            try {
                const pending = this.saveData(STORAGE_ORDER, this._orderCache);
                if (pending && typeof pending.catch === "function") pending.catch(() => {});
            } catch (err) {
                // Keep the in-memory order if persisting plugin data fails.
            }
        }
    }

    reconcileOrder(order, keys) {
        const present = new Set(keys || []);
        const result = [];
        const seen = new Set();
        (Array.isArray(order) ? order : []).forEach((key) => {
            if (present.has(key) && !seen.has(key)) {
                seen.add(key);
                result.push(key);
            }
        });
        (keys || []).filter((key) => !seen.has(key)).sort((a, b) => a.localeCompare(b)).forEach((key) => result.push(key));
        return result;
    }

    settleOrder(st) {
        const keys = Object.keys(st.attrs || {});
        if (!Array.isArray(st.order)) st.order = keys.sort((a, b) => a.localeCompare(b));
        else st.order = this.reconcileOrder(st.order, keys);
        return st.order;
    }

    orderAfterChange(order, beforeAttrs, afterAttrs, options) {
        let next = this.reconcileOrder(order, Object.keys(beforeAttrs));
        const renameFrom = options && options.renameFrom;
        const renameTo = options && options.renameTo;
        if (renameFrom && renameTo) {
            const index = next.indexOf(renameFrom);
            next = next.filter((key) => key !== renameFrom && key !== renameTo);
            if (Object.prototype.hasOwnProperty.call(afterAttrs, renameTo)) {
                next.splice(index < 0 ? next.length : Math.min(index, next.length), 0, renameTo);
            }
        }
        next = next.filter((key) => Object.prototype.hasOwnProperty.call(afterAttrs, key));
        Object.keys(afterAttrs).forEach((key) => {
            if (!next.includes(key)) next.push(key);
        });
        return next;
    }

    async onload() {
        this._panels = new Set();
        this._docTimers = new Map();
        this._orderCache = {};
        this._orderCacheLoaded = false;
        if (typeof this.loadData === "function") {
            try {
                const saved = await this.loadData(STORAGE_ORDER);
                if (saved && typeof saved === "object" && !Array.isArray(saved)) this._orderCache = saved;
                this._orderCacheLoaded = true;
            } catch (err) {
                console.error("[siyuan-doc-properties] load property order failed:", err);
            }
        }
        this._handlers = {
            loaded: (ev) => {
                const protyle = ev && ev.detail && ev.detail.protyle;
                if (protyle) this.ensureForProtyle(protyle);
            },
            destroy: (ev) => {
                const protyle = ev && ev.detail && ev.detail.protyle;
                if (!protyle || !protyle.contentElement) return;
                const panel = protyle.contentElement.querySelector(".protyle-top > .sdp-panel");
                if (panel) this.removePanel(panel);
            },
            ws: (ev) => this.onWs(ev),
        };
        this.eventBus.on("loaded-protyle-static", this._handlers.loaded);
        this.eventBus.on("loaded-protyle-dynamic", this._handlers.loaded);
        this.eventBus.on("switch-protyle", this._handlers.loaded);
        this.eventBus.on("destroy-protyle", this._handlers.destroy);
        this.eventBus.on("ws-main", this._handlers.ws);
        this._timers = [
            setTimeout(() => this.scanAll(), 60),
            setTimeout(() => this.scanAll(), 600),
        ];
    }

    onLayoutReady() {
        this.scanAll();
    }

    onunload() {
        (this._timers || []).forEach((timer) => clearTimeout(timer));
        this._timers = [];
        (this._docTimers || []).forEach((timer) => clearTimeout(timer));
        this._docTimers.clear();
        if (this.eventBus && this._handlers) {
            this.eventBus.off("loaded-protyle-static", this._handlers.loaded);
            this.eventBus.off("loaded-protyle-dynamic", this._handlers.loaded);
            this.eventBus.off("switch-protyle", this._handlers.loaded);
            this.eventBus.off("destroy-protyle", this._handlers.destroy);
            this.eventBus.off("ws-main", this._handlers.ws);
        }
        Array.from(this._panels || []).forEach((panel) => this.removePanel(panel));
    }

    scanAll() {
        document.querySelectorAll(".protyle-top").forEach((top) => this.ensureTop(top));
    }

    ensureForProtyle(protyle) {
        if (!protyle || !protyle.contentElement || !protyle.contentElement.querySelector) return;
        const top = protyle.contentElement.querySelector(".protyle-top");
        if (top) this.ensureTop(top);
    }

    ensureTop(top) {
        if (!top || !top.isConnected) return;
        const titleEl = top.querySelector(":scope > .protyle-title");
        if (!titleEl) return;
        const docId = titleEl.getAttribute("data-node-id");
        if (!docId) return;
        let panel = top.querySelector(":scope > .sdp-panel");
        if (panel) {
            const st = panel.__sdpState;
            if (!st || st.docId !== docId) {
                this.removePanel(panel);
                panel = null;
            } else if (st._titleEl !== titleEl) {
                this.bindTitleObserver(panel, titleEl);
            }
        }
        if (!panel) {
            panel = this.mountPanel(titleEl, docId);
            this.refresh(panel);
            return;
        }
        this.refresh(panel);
    }

    mountPanel(titleEl, docId) {
        const panel = document.createElement("div");
        panel.className = "sdp-panel";
        panel.setAttribute("data-sdp-doc", docId);
        panel.__sdpState = {
            docId,
            attrs: {},
            loaded: false,
            collapsed: this.readCollapsed(),
            order: this.readOrder(docId),
            sorting: null,
            editing: null,
            adding: false,
            saving: false,
            aliasDraft: "",
            tagsDraft: "",
            pendingMulti: [],
            focusSel: null,
            rev: 0,
            refreshPending: false,
            _titleEl: null,
            _ro: null,
        };
        titleEl.insertAdjacentElement("afterend", panel);
        this.bindPanel(panel);
        this._panels.add(panel);
        this.bindTitleObserver(panel, titleEl);
        this.renderPanel(panel);
        return panel;
    }

    bindTitleObserver(panel, titleEl) {
        const st = panel.__sdpState;
        if (!st) return;
        if (st._ro) {
            st._ro.disconnect();
            st._ro = null;
        }
        st._titleEl = titleEl;
        if (typeof ResizeObserver !== "undefined") {
            try {
                st._ro = new ResizeObserver(() => this.syncMargins(panel));
                st._ro.observe(titleEl);
            } catch (err) {
                st._ro = null;
            }
        }
        this.syncMargins(panel);
    }

    removePanel(panel) {
        const st = panel && panel.__sdpState;
        if (st && st._ro) {
            st._ro.disconnect();
            st._ro = null;
        }
        if (panel && panel.parentElement) panel.remove();
        if (this._panels) this._panels.delete(panel);
    }

    syncMargins(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        const titleEl = st._titleEl && st._titleEl.isConnected
            ? st._titleEl
            : (panel.parentElement ? panel.parentElement.querySelector(".protyle-title") : null);
        if (!titleEl) return;
        const cs = getComputedStyle(titleEl);
        if (cs.marginLeft) panel.style.marginLeft = cs.marginLeft;
        if (cs.marginRight) panel.style.marginRight = cs.marginRight;
    }

    async fetchAttrs(docId) {
        const res = await fetchSyncPost("/api/attr/getBlockAttrs", { id: docId });
        if (!res || res.code !== 0) {
            throw new Error((res && res.msg) || this.t("loadFailed"));
        }
        const attrs = {};
        const data = res.data || {};
        Object.keys(data).forEach((name) => {
            // SiYuan stores tag timestamps in internal attributes. They are not
            // user-facing properties; the API exposes the real tags as "tags".
            if (name.startsWith("sy-tag-") || name.startsWith("custom-sy-tag-")) return;
            if (BUILTIN_ATTRS.includes(name)) {
                if (String(data[name] == null ? "" : data[name]).trim()) attrs[name] = data[name];
                return;
            }
            if (name.startsWith(PREFIX)) attrs[name] = data[name];
        });
        return attrs;
    }

    async refresh(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        if (st.editing || st.adding || st.saving || st.sorting) {
            st.refreshPending = true;
            return;
        }
        st.refreshPending = false;
        const rev = ++st.rev;
        try {
            const attrs = await this.fetchAttrs(st.docId);
            if (panel.__sdpState !== st || st.rev !== rev) return;
            st.attrs = attrs;
            st.loaded = true;
            if (st.editing || st.adding || st.saving || st.sorting) {
                st.refreshPending = true;
                return;
            }
            this.renderPanel(panel);
        } catch (err) {
            console.error("[siyuan-doc-properties] load attrs failed:", err);
        }
    }

    refreshIfPending(panel) {
        const st = panel && panel.__sdpState;
        if (!st || !st.refreshPending) return;
        if (st.editing || st.adding || st.saving || st.sorting) return;
        this.refresh(panel);
    }

    transactionList(data) {
        if (Array.isArray(data)) return data;
        if (typeof data !== "string") return [];
        try {
            const parsed = JSON.parse(data);
            return Array.isArray(parsed) ? parsed : [];
        } catch (err) {
            return [];
        }
    }

    attrOperationTouchesPanel(op) {
        if (!op || !op.id) return false;
        if (op.action === "updateAttrs") return true;
        if (op.action !== "setAttrs") return false;
        let attrs = op.data;
        if (typeof attrs === "string") {
            try {
                attrs = JSON.parse(attrs);
            } catch (err) {
                // Be conservative: a malformed payload may still be a property edit.
                return true;
            }
        }
        if (!attrs || typeof attrs !== "object" || Array.isArray(attrs)) return true;
        return Object.keys(attrs).some((key) => BUILTIN_ATTRS.includes(key) || key.startsWith(PREFIX));
    }

    onWs(ev) {
        const detail = ev && ev.detail;
        if (!detail || detail.cmd !== "transactions") return;
        this.transactionList(detail.data).forEach((tx) => {
            const ops = (tx && tx.doOperations) || [];
            ops.forEach((op) => {
                if (this.attrOperationTouchesPanel(op)) this.scheduleRefreshDoc(op.id);
            });
        });
    }

    scheduleRefreshDoc(docId) {
        const prev = this._docTimers.get(docId);
        if (prev) clearTimeout(prev);
        const timer = setTimeout(() => {
            this._docTimers.delete(docId);
            this._panels.forEach((panel) => {
                const st = panel.__sdpState;
                if (st && st.docId === docId) {
                    st.refreshPending = true;
                    this.refresh(panel);
                }
            });
        }, 120);
        this._docTimers.set(docId, timer);
    }

    renderPanel(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        this.syncMargins(panel);
        const readonly = this.isReadonly();
        // Before the first refresh, attrs is empty; do not prune the order loaded
        // from plugin data until the document's actual attribute keys arrive.
        const keys = st.loaded ? this.settleOrder(st) : [];
        const collapsed = !!st.collapsed;
        let bodyHtml = "";
        if (!collapsed) {
            const rows = keys.map((key) => this.rowHtml(st, key, readonly)).join("");
            const addRow = st.adding && !readonly ? this.addRowHtml(st) : "";
            const addBtn = readonly ? "" : `
                <button class="sdp-add" type="button" data-action="add">
                    ${icon("iconAdd")}<span>${esc(this.t("addProperty"))}</span>
                </button>`;
            bodyHtml = `<div class="sdp-body"><div class="sdp-list">${rows}${addRow}</div>${addBtn}</div>`;
        }
        panel.classList.toggle("sdp-panel--collapsed", collapsed);
        panel.innerHTML = `
            <div class="sdp-header" data-action="toggle" role="button" tabindex="0" aria-expanded="${collapsed ? "false" : "true"}">
                <span class="sdp-chevron">${icon("iconDown")}</span>
                <span class="sdp-heading">${esc(this.t("properties"))}</span>
                <span class="sdp-count">${keys.length}</span>
            </div>
            ${bodyHtml}
            <span class="sdp-sr-only" data-role="sort-status" role="status" aria-live="polite"></span>`;
        if (st.focusSel) {
            const sel = st.focusSel;
            st.focusSel = null;
            const input = panel.querySelector(sel);
            if (input) {
                input.focus();
                if (input.select && sel !== '[data-role="alias-input"]') input.select();
            }
        }
    }

    rowHtml(st, key, readonly) {
        const builtin = BUILTIN_ATTRS.includes(key);
        const label = builtin ? BUILTIN_LABELS[key] : key.slice(PREFIX.length);
        const raw = st.attrs[key];
        const value = raw == null ? "" : String(raw);
        const type = builtin ? "text" : detectType(value);
        const typeIcon = TYPE_ICONS[type] || TYPE_ICONS.text;
        const typeTitle = this.t("type_" + type);
        const editKind = st.editing && st.editing.key === key ? st.editing.kind : null;
        const typeControl = readonly
            ? `<span class="sdp-type" title="${esc(typeTitle)}">${icon(typeIcon)}</span>`
            : `<button class="sdp-type sdp-drag-handle" type="button" data-sort-handle="true" title="${esc(typeTitle + " · " + this.t("dragHandle"))} (Alt+↑/↓)" aria-label="${esc(typeTitle + " — " + this.t("dragHandle"))}" aria-pressed="false">${icon(typeIcon)}</button>`;

        let keyCell;
        if (editKind === "key" && !builtin) {
            keyCell = `<input class="sdp-input sdp-input--key" data-role="key-input" data-key="${esc(key)}" type="text" value="${esc(label)}" spellcheck="false" autocomplete="off">`;
        } else {
            const actionAttr = readonly || builtin ? "" : ` data-action="edit-key" data-key="${esc(key)}"`;
            const title = readonly || builtin ? key : `${this.t("editKeyTitle")} (${key})`;
            keyCell = `<span class="sdp-key${readonly || builtin ? " sdp-key--static" : ""}"${actionAttr} title="${esc(title)}">${esc(label)}</span>`;
        }

        let valueCell;
        if ((key === "alias" || key === "tags") && !editKind) {
            const items = this.parseAliases(value);
            const chips = items.map((item, index) => `<span class="sdp-alias-chip">${esc(item)}${readonly ? "" : `<button class="sdp-alias-remove" type="button" data-action="remove-multi-value" data-index="${index}" data-key="${esc(key)}" title="${esc(this.t("removeValue"))}">×</button>`}</span>`).join("");
            const role = key === "alias" ? "alias-input" : "tags-input";
            const draft = key === "alias" ? st.aliasDraft : st.tagsDraft;
            valueCell = `<div class="sdp-alias-values">${chips}${readonly ? "" : `<input class="sdp-input sdp-input--alias" data-role="${role}" type="text" value="${esc(draft || "")}" placeholder="" spellcheck="false" autocomplete="off">`}</div>`;
        } else if (editKind === "value") {
            valueCell = `<input class="sdp-input" data-role="value-input" data-key="${esc(key)}" type="text" value="${esc(value)}" spellcheck="false" autocomplete="off">`;
        } else {
            const actionAttr = readonly ? "" : ` data-action="edit-value" data-key="${esc(key)}"`;
            const titleAttr = readonly ? "" : ` title="${esc(this.t("editValueTitle"))}"`;
            const cls = `sdp-value${type === "url" ? " sdp-value--link" : ""}${readonly ? " sdp-value--static" : ""}`;
            valueCell = `<span class="${cls}"${actionAttr}${titleAttr}>${esc(value)}</span>`;
        }

        let actionsCell;
        if (readonly || editKind) {
            actionsCell = `<span class="sdp-actions"></span>`;
        } else {
            actionsCell = `<span class="sdp-actions">
                <button class="sdp-icon-btn sdp-icon-btn--danger" type="button" data-action="del" data-key="${esc(key)}" title="${esc(this.t("deleteProperty"))}">${icon("iconTrashcan")}</button>
            </span>`;
        }

        return `<div class="sdp-row${key === "alias" || key === "tags" ? " sdp-row--aliases" : ""}" data-key="${esc(key)}">
            ${typeControl}
            ${keyCell}
            ${valueCell}
            ${actionsCell}
        </div>`;
    }

    addRowHtml(st) {
        const listId = `sdp-suggest-list-${st.docId}`;
        return `<div class="sdp-row sdp-row--add">
            <span class="sdp-type">${icon("iconAdd")}</span>
            <div class="sdp-suggest">
                <input class="sdp-input sdp-input--key" data-role="add-key" type="text" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="${esc(listId)}" aria-label="${esc(this.t("addNamePlaceholder"))}" placeholder="${esc(this.t("addNamePlaceholder"))}" spellcheck="false" autocomplete="off">
                <div class="sdp-suggest-list" id="${esc(listId)}" role="listbox" hidden></div>
            </div>
            <input class="sdp-input" data-role="add-value" type="text" placeholder="${esc(this.t("addValuePlaceholder"))}" spellcheck="false" autocomplete="off">
        </div>`;
    }

    suggestionMatches(query, attrs) {
        const used = new Set();
        Object.keys(attrs || {}).forEach((key) => {
            if (Object.prototype.hasOwnProperty.call(BUILTIN_LABELS, key)) {
                used.add(BUILTIN_LABELS[key]);
            } else if (key.startsWith(PREFIX)) {
                used.add(key.slice(PREFIX.length));
            }
        });
        const available = BUILTIN_SUGGESTIONS.filter((item) => !used.has(item));
        const q = String(query || "").trim().toLowerCase();
        if (!q) return available;
        return available.filter((item) => item.includes(q));
    }

    showSuggestions(panel) {
        const st = panel && panel.__sdpState;
        const input = panel && panel.querySelector('[data-role="add-key"]');
        const list = panel && panel.querySelector(".sdp-suggest-list");
        if (!st || !input || !list) return;
        const matches = this.suggestionMatches(input.value, st.attrs);
        st.suggestIndex = -1;
        if (!matches.length) {
            this.hideSuggestions(panel);
            return;
        }
        list.innerHTML = matches.map((item, index) => `<div class="sdp-suggest-item" role="option" id="${esc(list.id)}-${index}" data-suggest-index="${index}" data-suggest-value="${item}" aria-selected="false">${item}</div>`).join("");
        list.hidden = false;
        input.setAttribute("aria-expanded", "true");
        input.removeAttribute("aria-activedescendant");
    }

    hideSuggestions(panel) {
        const st = panel && panel.__sdpState;
        const input = panel && panel.querySelector('[data-role="add-key"]');
        const list = panel && panel.querySelector(".sdp-suggest-list");
        if (st) st.suggestIndex = -1;
        if (list) list.hidden = true;
        if (input) {
            input.setAttribute("aria-expanded", "false");
            input.removeAttribute("aria-activedescendant");
        }
    }

    moveSuggestion(panel, step) {
        const st = panel && panel.__sdpState;
        const input = panel && panel.querySelector('[data-role="add-key"]');
        const list = panel && panel.querySelector(".sdp-suggest-list");
        if (!st || !input || !list || list.hidden) return;
        const items = Array.from(list.querySelectorAll(".sdp-suggest-item"));
        if (!items.length) return;
        let index = typeof st.suggestIndex === "number" ? st.suggestIndex : -1;
        if (step > 0) index = index < items.length - 1 ? index + 1 : 0;
        else index = index > 0 ? index - 1 : items.length - 1;
        st.suggestIndex = index;
        items.forEach((item, i) => {
            const active = i === index;
            item.classList.toggle("is-active", active);
            item.setAttribute("aria-selected", active ? "true" : "false");
        });
        input.setAttribute("aria-activedescendant", items[index].id);
    }

    applySuggestion(panel, value) {
        const keyInput = panel.querySelector('[data-role="add-key"]');
        if (!keyInput || !value) return;
        keyInput.value = value;
        this.hideSuggestions(panel);
        const valueInput = panel.querySelector('[data-role="add-value"]');
        if (valueInput && String(valueInput.value || "").trim() === "") valueInput.focus();
    }

    bindPanel(panel) {
        panel.addEventListener("click", (ev) => {
            const suggestion = ev.target instanceof Element ? ev.target.closest(".sdp-suggest-item") : null;
            if (suggestion && panel.contains(suggestion)) {
                ev.preventDefault();
                this.applySuggestion(panel, suggestion.getAttribute("data-suggest-value") || "");
                return;
            }
            if (ev.target instanceof HTMLInputElement && ev.target.getAttribute("data-role") === "add-key") {
                const list = panel.querySelector(".sdp-suggest-list");
                if (list && list.hidden) this.showSuggestions(panel);
                return;
            }
            const target = ev.target instanceof Element ? ev.target.closest("[data-action]") : null;
            if (!target || !panel.contains(target)) return;
            const action = target.getAttribute("data-action");
            const key = target.getAttribute("data-key");
            switch (action) {
                case "toggle":
                    this.toggleCollapsed(panel);
                    break;
                case "del":
                    ev.preventDefault();
                    ev.stopPropagation();
                    this.deleteAttr(panel, key);
                    break;
                case "remove-multi-value":
                    ev.preventDefault();
                    this.removeMultiValue(panel, key, Number(target.getAttribute("data-index")));
                    break;
                case "edit-key":
                    this.startEdit(panel, "key", key);
                    break;
                case "edit-value":
                    this.startEdit(panel, "value", key);
                    break;
                case "add":
                    ev.preventDefault();
                    this.startAdding(panel);
                    break;
                default:
                    break;
            }
        });

        panel.addEventListener("input", (ev) => {
            const target = ev.target;
            if (!(target instanceof HTMLInputElement)) return;
            const role = target.getAttribute("data-role");
            const st = panel.__sdpState;
            if (!st) return;
            if (role === "add-key") this.showSuggestions(panel);
            else if (role === "alias-input") st.aliasDraft = target.value;
            else if (role === "tags-input") st.tagsDraft = target.value;
        });

        panel.addEventListener("keydown", (ev) => {
            const target = ev.target;
            const st = panel.__sdpState;
            if (st && st.sorting && ev.key === "Escape") {
                ev.preventDefault();
                this.finishSort(panel, false);
                return;
            }
            if (!(target instanceof HTMLInputElement)) {
                const dragHandle = target instanceof Element ? target.closest(".sdp-drag-handle") : null;
                if (dragHandle && ev.altKey && (ev.key === "ArrowUp" || ev.key === "ArrowDown")) {
                    ev.preventDefault();
                    const row = dragHandle.closest(".sdp-row[data-key]");
                    if (row) this.shiftProperty(panel, row.getAttribute("data-key") || "", ev.key === "ArrowUp" ? -1 : 1);
                    return;
                }
                if ((ev.key === "Enter" || ev.key === " ") && target instanceof Element && target.closest('[data-action="toggle"]')) {
                    ev.preventDefault();
                    this.toggleCollapsed(panel);
                }
                return;
            }
            const role = target.getAttribute("data-role");
            if (!st) return;
            if (role === "add-key" && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
                ev.preventDefault();
                const list = panel.querySelector(".sdp-suggest-list");
                if (!list || list.hidden) this.showSuggestions(panel);
                this.moveSuggestion(panel, ev.key === "ArrowDown" ? 1 : -1);
                return;
            }
            if (role === "alias-input" || role === "tags-input") {
                if (ev.key === "Enter") {
                    ev.preventDefault();
                    this.addMultiValue(panel, role === "alias-input" ? "alias" : "tags", target);
                } else if (ev.key === "Escape") {
                    ev.preventDefault();
                    if (st.saving) return;
                    const key = role === "alias-input" ? "alias" : "tags";
                    if (String(target.value || "").trim() !== "") {
                        this.addMultiValue(panel, key, target);
                    } else {
                        if (role === "alias-input") st.aliasDraft = "";
                        else st.tagsDraft = "";
                        target.value = "";
                    }
                }
                return;
            }
            if (ev.key === "Enter") {
                if (role === "value-input") {
                    ev.preventDefault();
                    this.commitValueEdit(panel, target);
                } else if (role === "key-input") {
                    ev.preventDefault();
                    this.commitRename(panel, target);
                } else if (role === "add-key") {
                    ev.preventDefault();
                    const active = panel.querySelector(".sdp-suggest-item.is-active");
                    if (active) {
                        this.applySuggestion(panel, active.getAttribute("data-suggest-value") || "");
                        return;
                    }
                    const valueInput = panel.querySelector('[data-role="add-value"]');
                    if (valueInput && String(valueInput.value || "").trim() === "") {
                        valueInput.focus();
                    } else {
                        this.commitAdd(panel);
                    }
                } else if (role === "add-value") {
                    ev.preventDefault();
                    this.commitAdd(panel);
                }
            } else if (ev.key === "Escape") {
                if (role === "value-input" || role === "key-input") {
                    ev.preventDefault();
                    st.editing = null;
                    this.renderPanel(panel);
                    this.refreshIfPending(panel);
                } else if (role === "add-key") {
                    ev.preventDefault();
                    const list = panel.querySelector(".sdp-suggest-list");
                    const keyInput = panel.querySelector('[data-role="add-key"]');
                    const hasName = keyInput && String(keyInput.value || "").trim() !== "";
                    if (!hasName) {
                        if (list && !list.hidden) this.hideSuggestions(panel);
                        else this.cancelAdding(panel);
                    } else {
                        this.hideSuggestions(panel);
                        this.commitAdd(panel);
                    }
                } else if (role === "add-value") {
                    ev.preventDefault();
                    const keyInput = panel.querySelector('[data-role="add-key"]');
                    if (keyInput && String(keyInput.value || "").trim() !== "") this.commitAdd(panel);
                    else this.cancelAdding(panel);
                }
            }
        });

        panel.addEventListener("focusout", (ev) => {
            const target = ev.target;
            if (!(target instanceof HTMLInputElement)) return;
            const role = target.getAttribute("data-role");
            if (role === "add-key" || role === "add-value") {
                if (role === "add-key") this.hideSuggestions(panel);
                const st = panel.__sdpState;
                if (!st || !st.adding) return;
                setTimeout(() => {
                    if (panel.__sdpState !== st || !st.adding) return;
                    const keyInput = panel.querySelector('[data-role="add-key"]');
                    const valueInput = panel.querySelector('[data-role="add-value"]');
                    if (!keyInput || !valueInput) return;
                    const active = document.activeElement;
                    const activeRole = active instanceof HTMLInputElement ? active.getAttribute("data-role") : "";
                    const activeInside = active instanceof Node && panel.contains(active);
                    const hasName = String(keyInput.value || "").trim() !== "";
                    if (activeInside && activeRole === "add-key") return;
                    if (hasName && activeInside && activeRole === "add-value") return;
                    if (!hasName) {
                        this.cancelAdding(panel);
                        return;
                    }
                    this.commitAdd(panel);
                }, 0);
                return;
            }
            if (role === "alias-input" || role === "tags-input") {
                const st = panel.__sdpState;
                if (!st) return;
                const key = role === "alias-input" ? "alias" : "tags";
                if (String(target.value || "").trim() === "") return;
                setTimeout(() => {
                    if (panel.__sdpState !== st || st.sorting) return;
                    const input = panel.querySelector(`[data-role="${role}"]`);
                    if (!input || String(input.value || "").trim() === "") return;
                    this.addMultiValue(panel, key, input);
                }, 0);
                return;
            }
            if (role !== "value-input" && role !== "key-input") return;
            const st = panel.__sdpState;
            if (!st || !st.editing) return;
            const kind = st.editing.kind;
            const key = st.editing.key;
            const expectedRole = kind === "value" ? "value-input" : "key-input";
            if (role !== expectedRole || target.getAttribute("data-key") !== key) return;
            setTimeout(() => {
                if (panel.__sdpState !== st || !st.editing) return;
                if (st.editing.kind !== kind || st.editing.key !== key) return;
                if (!target.isConnected) return;
                if (kind === "value") this.commitValueEdit(panel, target);
                else this.commitRename(panel, target);
            }, 0);
        });

        panel.addEventListener("focusin", (ev) => {
            const target = ev.target;
            if (target instanceof HTMLInputElement && target.getAttribute("data-role") === "add-key") {
                this.showSuggestions(panel);
            }
        });

        panel.addEventListener("mousedown", (ev) => {
            const item = ev.target instanceof Element ? ev.target.closest(".sdp-suggest-item") : null;
            if (item && panel.contains(item)) ev.preventDefault();
        });

        panel.addEventListener("pointerdown", (ev) => {
            const handle = ev.target instanceof Element ? ev.target.closest(".sdp-drag-handle") : null;
            if (!handle || !panel.contains(handle)) return;
            this.startSort(panel, handle, ev);
        });

        panel.addEventListener("pointermove", (ev) => {
            const st = panel.__sdpState;
            if (!st || !st.sorting || ev.pointerId !== st.sorting.pointerId) return;
            ev.preventDefault();
            this.updateSortMarker(panel, ev.clientY);
        });

        panel.addEventListener("pointerup", (ev) => {
            const st = panel.__sdpState;
            if (!st || !st.sorting || ev.pointerId !== st.sorting.pointerId) return;
            ev.preventDefault();
            this.finishSort(panel, true);
        });

        panel.addEventListener("pointercancel", (ev) => {
            const st = panel.__sdpState;
            if (!st || !st.sorting || ev.pointerId !== st.sorting.pointerId) return;
            this.finishSort(panel, false);
        });
    }

    propertyLabel(key) {
        return Object.prototype.hasOwnProperty.call(BUILTIN_LABELS, key)
            ? BUILTIN_LABELS[key]
            : String(key || "").slice(PREFIX.length);
    }

    announceSort(panel, key, index, total) {
        const status = panel.querySelector('[data-role="sort-status"]');
        if (!status) return;
        status.textContent = `${this.t("movedProperty")}: ${this.propertyLabel(key)} — ${index + 1}/${total}`;
    }

    startSort(panel, handle, ev) {
        const st = panel && panel.__sdpState;
        if (!st || st.sorting || st.saving || st.editing || st.adding || this.isReadonly()) return;
        if (ev.button !== 0 || ev.isPrimary === false) return;
        const row = handle.closest(".sdp-row[data-key]");
        const list = row && row.parentElement;
        if (!row || !list || !list.classList.contains("sdp-list")) return;
        const rows = Array.from(list.querySelectorAll(":scope > .sdp-row[data-key]"));
        if (rows.length < 2) return;
        const key = row.getAttribute("data-key") || "";
        const from = rows.indexOf(row);
        const marker = document.createElement("div");
        marker.className = "sdp-drop-marker";
        marker.hidden = true;
        marker.setAttribute("aria-hidden", "true");
        list.appendChild(marker);
        list.classList.add("sdp-list--sorting");
        row.classList.add("sdp-row--dragging");
        panel.classList.add("sdp-panel--sorting");
        handle.setAttribute("aria-pressed", "true");
        const sorting = {
            key,
            row,
            list,
            handle,
            marker,
            pointerId: ev.pointerId,
            from,
            insertAt: from,
            canDrop: false,
        };
        st.sorting = sorting;
        if (typeof handle.setPointerCapture === "function") {
            const onLost = () => {
                const current = panel.__sdpState;
                if (current && current.sorting === sorting) this.finishSort(panel, false);
            };
            handle.addEventListener("lostpointercapture", onLost, { once: true });
            try {
                handle.setPointerCapture(ev.pointerId);
            } catch (err) {
                handle.removeEventListener("lostpointercapture", onLost);
            }
        }
        if (typeof handle.focus === "function") handle.focus({ preventScroll: true });
        this.updateSortMarker(panel, ev.clientY);
        ev.preventDefault();
    }

    updateSortMarker(panel, clientY) {
        const st = panel && panel.__sdpState;
        const sorting = st && st.sorting;
        if (!sorting) return;
        const rows = Array.from(sorting.list.querySelectorAll(":scope > .sdp-row[data-key]")).filter((row) => row !== sorting.row);
        let insertAt = rows.length;
        for (let index = 0; index < rows.length; index += 1) {
            const rect = rows[index].getBoundingClientRect();
            if (clientY < rect.top + rect.height / 2) {
                insertAt = index;
                break;
            }
        }
        sorting.insertAt = insertAt;
        sorting.canDrop = insertAt !== sorting.from;
        sorting.marker.hidden = !sorting.canDrop;
        if (!sorting.canDrop) return;
        const listRect = sorting.list.getBoundingClientRect();
        let y = 0;
        if (insertAt < rows.length) {
            y = rows[insertAt].getBoundingClientRect().top - listRect.top;
        } else if (rows.length) {
            y = rows[rows.length - 1].getBoundingClientRect().bottom - listRect.top;
        }
        sorting.marker.style.top = `${Math.round(y)}px`;
    }

    finishSort(panel, commit) {
        const st = panel && panel.__sdpState;
        const sorting = st && st.sorting;
        if (!sorting) return;
        const shouldMove = !!(commit && sorting.canDrop);
        const key = sorting.key;
        const insertAt = sorting.insertAt;
        sorting.marker.remove();
        sorting.list.classList.remove("sdp-list--sorting");
        sorting.row.classList.remove("sdp-row--dragging");
        panel.classList.remove("sdp-panel--sorting");
        sorting.handle.setAttribute("aria-pressed", "false");
        st.sorting = null;
        if (typeof sorting.handle.releasePointerCapture === "function") {
            try {
                sorting.handle.releasePointerCapture(sorting.pointerId);
            } catch (err) {
                // The pointer may already have been released by the browser.
            }
        }
        if (!shouldMove) {
            if (sorting.handle.isConnected) sorting.handle.focus({ preventScroll: true });
            this.refreshIfPending(panel);
            return;
        }
        const order = this.settleOrder(st).filter((item) => item !== key);
        order.splice(Math.min(insertAt, order.length), 0, key);
        st.order = order;
        this.writeOrder(st.docId, order);
        this.renderPanel(panel);
        const row = Array.from(panel.querySelectorAll(".sdp-row[data-key]")).find((item) => item.getAttribute("data-key") === key);
        const handle = row && row.querySelector(".sdp-drag-handle");
        if (handle) handle.focus({ preventScroll: true });
        this.announceSort(panel, key, order.indexOf(key), order.length);
        this.refreshIfPending(panel);
    }

    shiftProperty(panel, key, delta) {
        const st = panel && panel.__sdpState;
        if (!st || !key || st.sorting || st.saving || st.editing || st.adding || this.isReadonly()) return;
        const order = this.settleOrder(st).slice();
        const from = order.indexOf(key);
        const to = from + delta;
        if (from < 0 || to < 0 || to >= order.length) return;
        order.splice(from, 1);
        order.splice(to, 0, key);
        st.order = order;
        this.writeOrder(st.docId, order);
        this.renderPanel(panel);
        const row = Array.from(panel.querySelectorAll(".sdp-row[data-key]")).find((item) => item.getAttribute("data-key") === key);
        const handle = row && row.querySelector(".sdp-drag-handle");
        if (handle) handle.focus({ preventScroll: true });
        this.announceSort(panel, key, to, order.length);
    }

    toggleCollapsed(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        st.collapsed = !st.collapsed;
        try {
            localStorage.setItem(STORAGE_COLLAPSED, st.collapsed ? "1" : "0");
        } catch (err) {
            // ignore storage errors
        }
        this._panels.forEach((item) => {
            const s = item.__sdpState;
            if (!s || s === st) return;
            s.collapsed = st.collapsed;
            if (!s.editing && !s.adding) this.renderPanel(item);
        });
        this.renderPanel(panel);
    }

    startEdit(panel, kind, key) {
        if (this.isReadonly()) return;
        const st = panel && panel.__sdpState;
        if (!st || !key) return;
        if (st.editing && st.editing.kind === kind && st.editing.key === key) return;
        st.collapsed = false;
        st.editing = { kind, key };
        st.adding = false;
        st.focusSel = kind === "value" ? '[data-role="value-input"]' : '[data-role="key-input"]';
        this.renderPanel(panel);
    }

    startAdding(panel) {
        if (this.isReadonly()) return;
        const st = panel && panel.__sdpState;
        if (!st) return;
        if (st.adding) {
            const input = panel.querySelector('[data-role="add-key"]');
            if (input) input.focus();
            return;
        }
        st.editing = null;
        st.adding = true;
        st.collapsed = false;
        st.focusSel = '[data-role="add-key"]';
        this.renderPanel(panel);
    }

    cancelAdding(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        st.adding = false;
        this.renderPanel(panel);
        this.refreshIfPending(panel);
    }

    commitValueEdit(panel, input) {
        const st = panel && panel.__sdpState;
        if (!st || !st.editing || st.editing.kind !== "value") return;
        const key = st.editing.key;
        const value = String(input ? input.value : "").trim();
        const old = st.attrs[key] == null ? "" : String(st.attrs[key]);
        if (!value || value === old) {
            if (key === "name" || key === "memo" || key === "bookmark") {
                if (value !== old) this.setAttrs(panel, { [key]: "" });
                else {
                    st.editing = null;
                    this.renderPanel(panel);
                    this.refreshIfPending(panel);
                }
                return;
            }
            st.editing = null;
            this.renderPanel(panel);
            this.refreshIfPending(panel);
            if (!value) showMessage(this.t("emptyValue"), 3000, "info");
            return;
        }
        const payload = {};
        payload[key] = value;
        this.setAttrs(panel, payload);
    }

    parseAliases(value) {
        return String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
    }

    addMultiValue(panel, key, input) {
        const st = panel && panel.__sdpState;
        const items = this.parseAliases(input && input.value);
        if (!st || !items.length) return;
        const draftKey = key === "alias" ? "aliasDraft" : "tagsDraft";
        st[draftKey] = "";
        input.value = "";
        items.forEach((item) => st.pendingMulti.push({ key, item }));
        this.flushMultiQueue(panel);
    }

    flushMultiQueue(panel) {
        const st = panel && panel.__sdpState;
        if (!st || st.saving || !st.pendingMulti.length) return;
        let next;
        while ((next = st.pendingMulti.shift())) {
            if (!next || (next.key !== "alias" && next.key !== "tags")) continue;
            const items = this.parseAliases(st.attrs[next.key] || "");
            if (items.includes(next.item)) continue;
            items.push(next.item);
            const role = next.key === "alias" ? "alias-input" : "tags-input";
            st.focusSel = `[data-role="${role}"]`;
            this.setAttrs(panel, { [next.key]: items.join(", ") }).then((ok) => {
                if (!ok) {
                    this.restoreMultiQueue(panel, next);
                }
            });
            return;
        }
    }

    restoreMultiQueue(panel, failed) {
        const st = panel && panel.__sdpState;
        if (!st || !failed) return;
        const remaining = [failed, ...st.pendingMulti];
        st.pendingMulti = [];
        ["alias", "tags"].forEach((key) => {
            const draftKey = key === "alias" ? "aliasDraft" : "tagsDraft";
            const draft = remaining.filter((entry) => entry.key === key).map((entry) => entry.item);
            if (draft.length) st[draftKey] = [st[draftKey], ...draft].filter(Boolean).join(", ");
        });
        st.focusSel = failed.key === "alias" ? '[data-role="alias-input"]' : '[data-role="tags-input"]';
        this.renderPanel(panel);
    }

    removeMultiValue(panel, key, index) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        const items = this.parseAliases(st.attrs[key] || "");
        if (!Number.isInteger(index) || index < 0 || index >= items.length) return;
        items.splice(index, 1);
        this.setAttrs(panel, { [key]: items.join(", ") });
    }

    commitRename(panel, input) {
        const st = panel && panel.__sdpState;
        if (!st || !st.editing || st.editing.kind !== "key") return;
        const oldKey = st.editing.key;
        const suffix = normalizeSuffix(input ? input.value : "");
        if (!suffix || !VALID_SUFFIX.test(suffix)) {
            st.editing = null;
            this.renderPanel(panel);
            this.refreshIfPending(panel);
            showMessage(this.t("invalidName"), 4000, "error");
            return;
        }
        const newKey = PREFIX + suffix;
        if (newKey === oldKey) {
            st.editing = null;
            this.renderPanel(panel);
            this.refreshIfPending(panel);
            return;
        }
        if (Object.prototype.hasOwnProperty.call(st.attrs, newKey)) {
            st.editing = null;
            this.renderPanel(panel);
            this.refreshIfPending(panel);
            showMessage(this.t("nameExists"), 4000, "error");
            return;
        }
        const value = st.attrs[oldKey] == null ? "" : String(st.attrs[oldKey]);
        if (!value) {
            st.editing = null;
            this.renderPanel(panel);
            this.refreshIfPending(panel);
            return;
        }
        const payload = {};
        payload[newKey] = value;
        payload[oldKey] = "";
        this.setAttrs(panel, payload, { renameFrom: oldKey, renameTo: newKey });
    }

    commitAdd(panel) {
        const st = panel && panel.__sdpState;
        if (!st || !st.adding) return;
        const keyInput = panel.querySelector('[data-role="add-key"]');
        const valueInput = panel.querySelector('[data-role="add-value"]');
        if (!keyInput || !valueInput) return;
        const name = String(keyInput.value || "").trim().toLowerCase();
        const value = String(valueInput.value || "").trim();
        if (BUILTIN_ATTRS.includes(name) || Object.values(BUILTIN_LABELS).includes(name)) {
            const key = Object.prototype.hasOwnProperty.call(BUILTIN_LABELS, name) ? name : Object.keys(BUILTIN_LABELS).find((item) => BUILTIN_LABELS[item] === name);
            if (key === "alias" || key === "tags") {
                if (!value) {
                    valueInput.focus();
                    showMessage(this.t("emptyValue"), 3000, "info");
                    return;
                }
                st.adding = false;
                this.addMultiValue(panel, key, { value });
                return;
            }
            if (!value) {
                valueInput.focus();
                showMessage(this.t("emptyValue"), 3000, "info");
                return;
            }
            this.setAttrs(panel, { [key]: value });
            return;
        }
        const suffix = normalizeSuffix(name);
        if (!suffix || !VALID_SUFFIX.test(suffix)) {
            showMessage(this.t("invalidName"), 4000, "error");
            keyInput.focus();
            return;
        }
        if (!value) {
            valueInput.focus();
            showMessage(this.t("emptyValue"), 3000, "info");
            return;
        }
        const key = PREFIX + suffix;
        const existed = Object.prototype.hasOwnProperty.call(st.attrs, key);
        const payload = {};
        payload[key] = value;
        this.setAttrs(panel, payload).then((ok) => {
            if (ok && existed) showMessage(this.t("updatedExisting"), 3000, "info");
        });
    }

    deleteAttr(panel, key) {
        if (this.isReadonly()) return;
        const st = panel && panel.__sdpState;
        if (!st || !key || !Object.prototype.hasOwnProperty.call(st.attrs, key)) return;
        const payload = {};
        payload[key] = "";
        this.setAttrs(panel, payload);
    }

    async setAttrs(panel, payload, options) {
        const st = panel && panel.__sdpState;
        if (!st || st.saving || st.sorting) return false;
        st.saving = true;
        const previous = Object.assign({}, st.attrs);
        const previousOrder = this.settleOrder(st).slice();
        Object.keys(payload).forEach((key) => {
            const value = payload[key];
            if (value === "" || value == null) delete st.attrs[key];
            else st.attrs[key] = String(value);
        });
        st.order = this.orderAfterChange(previousOrder, previous, st.attrs, options);
        st.editing = null;
        st.adding = false;
        this.renderPanel(panel);
        try {
            const res = await fetchSyncPost("/api/attr/setBlockAttrs", { id: st.docId, attrs: payload });
            if (!res || res.code !== 0) throw new Error((res && res.msg) || this.t("saveFailed"));
            this.writeOrder(st.docId, st.order);
            st.saving = false;
            if (st.aliasDraft || st.tagsDraft) {
                st.focusSel = st.aliasDraft ? '[data-role="alias-input"]' : '[data-role="tags-input"]';
                this.renderPanel(panel);
            }
            if (st.pendingMulti.length) this.flushMultiQueue(panel);
            else this.refreshIfPending(panel);
            return true;
        } catch (err) {
            st.saving = false;
            if (panel.__sdpState === st) {
                st.attrs = previous;
                st.order = previousOrder;
                this.renderPanel(panel);
            }
            showMessage(`${this.t("pluginName")}: ${(err && err.message) || this.t("saveFailed")}`, 6000, "error");
            this.refreshIfPending(panel);
            return false;
        }
    }
}

module.exports = DocPropertiesPlugin;
