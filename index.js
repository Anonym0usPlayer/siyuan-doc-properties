const siyuan = require("siyuan");
const { Plugin, fetchSyncPost, showMessage } = siyuan;

const PREFIX = "custom-";
const STORAGE_COLLAPSED = "siyuan-doc-properties:collapsed";
const VALID_SUFFIX = /^[a-z][a-z0-9-]*$/;
const BUILTIN_ATTRS = ["bookmark", "name", "alias", "memo", "tags"];
const BUILTIN_LABELS = { bookmark: "bookmark", name: "name", alias: "aliases", memo: "remark", tags: "tags" };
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
        addAlias: "输入别名后按 Enter 添加",
        addTag: "输入标签后按 Enter 添加",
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
        addAlias: "Type an alias and press Enter to add",
        addTag: "Type a tag and press Enter to add",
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

    onload() {
        this._panels = new Set();
        this._docTimers = new Map();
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
            editing: null,
            adding: false,
            saving: false,
            aliasDraft: "",
            tagsDraft: "",
            pendingMulti: [],
            focusSel: null,
            rev: 0,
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
        if (st.editing || st.adding || st.saving) return;
        const rev = ++st.rev;
        try {
            const attrs = await this.fetchAttrs(st.docId);
            if (panel.__sdpState !== st || st.rev !== rev) return;
            st.attrs = attrs;
            st.loaded = true;
            if (st.editing || st.adding) return;
            this.renderPanel(panel);
        } catch (err) {
            console.error("[siyuan-doc-properties] load attrs failed:", err);
        }
    }

    onWs(ev) {
        const detail = ev && ev.detail;
        if (!detail || detail.cmd !== "transactions" || !Array.isArray(detail.data)) return;
        detail.data.forEach((tx) => {
            const ops = (tx && tx.doOperations) || [];
            ops.forEach((op) => {
                if (op && op.action === "updateAttrs" && op.id) this.scheduleRefreshDoc(op.id);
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
                if (st && st.docId === docId && !st.editing && !st.adding) this.refresh(panel);
            });
        }, 120);
        this._docTimers.set(docId, timer);
    }

    renderPanel(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        this.syncMargins(panel);
        const readonly = this.isReadonly();
        const keys = Object.keys(st.attrs).sort((a, b) => a.localeCompare(b));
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
            ${bodyHtml}`;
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
            const placeholder = key === "alias" ? this.t("addAlias") : this.t("addTag");
            const draft = key === "alias" ? st.aliasDraft : st.tagsDraft;
            valueCell = `<div class="sdp-alias-values">${chips}${readonly ? "" : `<input class="sdp-input sdp-input--alias" data-role="${role}" type="text" value="${esc(draft || "")}" placeholder="${esc(placeholder)}" spellcheck="false" autocomplete="off">`}</div>`;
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
            <span class="sdp-type" title="${esc(typeTitle)}">${icon(typeIcon)}</span>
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
            <span class="sdp-actions sdp-actions--visible">
                <button class="sdp-icon-btn sdp-icon-btn--primary" type="button" data-action="add-commit" title="${esc(this.t("save"))}">${icon("iconCheck")}</button>
                <button class="sdp-icon-btn" type="button" data-action="add-cancel" title="${esc(this.t("cancel"))}">${icon("iconClose")}</button>
            </span>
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
                case "add-commit":
                    ev.preventDefault();
                    this.commitAdd(panel);
                    break;
                case "add-cancel":
                    ev.preventDefault();
                    this.cancelAdding(panel);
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
            if (!(target instanceof HTMLInputElement)) {
                if ((ev.key === "Enter" || ev.key === " ") && target instanceof Element && target.closest('[data-action="toggle"]')) {
                    ev.preventDefault();
                    this.toggleCollapsed(panel);
                }
                return;
            }
            const role = target.getAttribute("data-role");
            const st = panel.__sdpState;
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
                    if (role === "alias-input") st.aliasDraft = "";
                    else st.tagsDraft = "";
                    target.value = "";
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
                } else if (role === "add-key") {
                    ev.preventDefault();
                    const list = panel.querySelector(".sdp-suggest-list");
                    if (list && !list.hidden) this.hideSuggestions(panel);
                    else this.cancelAdding(panel);
                } else if (role === "add-value") {
                    ev.preventDefault();
                    this.cancelAdding(panel);
                }
            }
        });

        panel.addEventListener("focusout", (ev) => {
            const target = ev.target;
            if (!(target instanceof HTMLInputElement)) return;
            const role = target.getAttribute("data-role");
            if (role === "add-key") {
                this.hideSuggestions(panel);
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
                }
                return;
            }
            st.editing = null;
            this.renderPanel(panel);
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
            showMessage(this.t("invalidName"), 4000, "error");
            return;
        }
        const newKey = PREFIX + suffix;
        if (newKey === oldKey) {
            st.editing = null;
            this.renderPanel(panel);
            return;
        }
        if (Object.prototype.hasOwnProperty.call(st.attrs, newKey)) {
            st.editing = null;
            this.renderPanel(panel);
            showMessage(this.t("nameExists"), 4000, "error");
            return;
        }
        const value = st.attrs[oldKey] == null ? "" : String(st.attrs[oldKey]);
        if (!value) {
            st.editing = null;
            this.renderPanel(panel);
            return;
        }
        const payload = {};
        payload[newKey] = value;
        payload[oldKey] = "";
        this.setAttrs(panel, payload);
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

    async setAttrs(panel, payload) {
        const st = panel && panel.__sdpState;
        if (!st || st.saving) return false;
        st.saving = true;
        const previous = Object.assign({}, st.attrs);
        Object.keys(payload).forEach((key) => {
            const value = payload[key];
            if (value === "" || value == null) delete st.attrs[key];
            else st.attrs[key] = String(value);
        });
        st.editing = null;
        st.adding = false;
        this.renderPanel(panel);
        try {
            const res = await fetchSyncPost("/api/attr/setBlockAttrs", { id: st.docId, attrs: payload });
            if (!res || res.code !== 0) throw new Error((res && res.msg) || this.t("saveFailed"));
            st.saving = false;
            if (st.aliasDraft || st.tagsDraft) {
                st.focusSel = st.aliasDraft ? '[data-role="alias-input"]' : '[data-role="tags-input"]';
                this.renderPanel(panel);
            }
            if (st.pendingMulti.length) this.flushMultiQueue(panel);
            return true;
        } catch (err) {
            st.saving = false;
            if (panel.__sdpState === st) {
                st.attrs = previous;
                this.renderPanel(panel);
            }
            showMessage(`${this.t("pluginName")}: ${(err && err.message) || this.t("saveFailed")}`, 6000, "error");
            return false;
        }
    }
}

module.exports = DocPropertiesPlugin;
