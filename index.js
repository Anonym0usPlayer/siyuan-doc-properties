const siyuan = require("siyuan");
const { Plugin, fetchSyncPost, showMessage } = siyuan;

const PREFIX = "custom-";
const STORAGE_COLLAPSED = "siyuan-doc-properties:collapsed";
const STORAGE_ORDER_CACHE = "siyuan-doc-properties:order";
const STORAGE_ORDER = "property-order.json";
const STORAGE_RULES = "property-rules.json";
const RENDER_CHOICES = ["auto", "text", "number", "date"];
const VALID_SUFFIX = /^[a-z][a-z0-9-]*$/;
const BUILTIN_ATTRS = ["bookmark", "name", "alias", "memo", "tags"];
const BUILTIN_LABELS = { bookmark: "bookmark", name: "name", alias: "alias", memo: "memo", tags: "tags" };
const BUILTIN_SUGGESTIONS = Object.values(BUILTIN_LABELS);

const TYPE_ICONS = {
    text: "iconAlignLeft",
    number: "iconNumber",
    date: "iconCalendar",
};

const LINK_VALUE = /^https?:\/\/\S+$/i;

const BUILTIN_ICONS = {
    bookmark: "iconBookmark",
    name: "iconFile",
    alias: "iconFileText",
    memo: "iconInfo",
    tags: "iconTag",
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
        type_date: "日期",
        builtinAttr: "内置属性",
        rules: "显示设置",
        rulesTitle: "属性显示设置",
        rulesHint: "隐藏不需要的属性，或自定义显示名与控件类型。设置对所有文档生效。",
        ruleLabel: "显示名",
        ruleRender: "控件",
        ruleHidden: "隐藏该属性",
        renderAuto: "自动",
        rulesReset: "恢复默认",
        rulesSaved: "显示设置已保存",
        rulesEmpty: "当前文档还没有属性",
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
        type_date: "Date",
        builtinAttr: "Built-in",
        rules: "Display settings",
        rulesTitle: "Property display settings",
        rulesHint: "Hide properties you do not need, or customise the display name and control type. Settings apply to every document.",
        ruleLabel: "Display name",
        ruleRender: "Control",
        ruleHidden: "Hide this property",
        renderAuto: "Auto",
        rulesReset: "Reset",
        rulesSaved: "Display settings saved",
        rulesEmpty: "This document has no properties yet",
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
    if (/^-?\d+(\.\d+)?$/.test(v)) return "number";
    if (/^\d{4}-\d{2}-\d{2}([ T]\d{2}:\d{2}(:\d{2})?)?$/.test(v)) return "date";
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

    normalizeRules(raw) {
        const out = {};
        if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
        Object.keys(raw).forEach((key) => {
            const rule = raw[key];
            if (!rule || typeof rule !== "object" || Array.isArray(rule)) return;
            const clean = {};
            if (rule.hidden === true) clean.hidden = true;
            const label = typeof rule.label === "string" ? rule.label.trim() : "";
            if (label) clean.label = label;
            if (RENDER_CHOICES.includes(rule.render) && rule.render !== "auto") clean.render = rule.render;
            if (Object.keys(clean).length) out[key] = clean;
        });
        return out;
    }

    readRule(key) {
        const rule = (this._rules || {})[key];
        return rule && typeof rule === "object" ? rule : {};
    }

    isHiddenKey(key) {
        return this.readRule(key).hidden === true;
    }

    defaultLabel(key) {
        if (BUILTIN_ATTRS.includes(key)) return BUILTIN_LABELS[key] || key;
        return key.startsWith(PREFIX) ? key.slice(PREFIX.length) : key;
    }

    resolvedType(key, value) {
        const rule = this.readRule(key);
        if (rule.render) return rule.render;
        return BUILTIN_ATTRS.includes(key) ? "text" : detectType(value);
    }

    writeRules(rules) {
        this._rules = this.normalizeRules(rules);
        if (typeof this.saveData === "function") {
            try {
                const pending = this.saveData(STORAGE_RULES, this._rules);
                if (pending && typeof pending.catch === "function") pending.catch(() => {});
            } catch (err) {
                console.error("[siyuan-doc-properties] save property rules failed:", err);
            }
        }
        this._panels.forEach((panel) => {
            if (panel && panel.isConnected) this.renderPanel(panel);
        });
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
        this._rules = {};
        if (typeof this.loadData === "function") {
            try {
                const savedRules = await this.loadData(STORAGE_RULES);
                this._rules = this.normalizeRules(savedRules);
            } catch (err) {
                console.error("[siyuan-doc-properties] load property rules failed:", err);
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

    openRules(panel) {
        const st = panel && panel.__sdpState;
        const keys = st && st.loaded ? this.settleOrder(st) : [];
        if (!keys.length) {
            showMessage(this.t("rulesEmpty"), 3000, "info");
            return;
        }
        const Dialog = siyuan.Dialog;
        if (typeof Dialog !== "function") return;
        const renderOptions = (current) => RENDER_CHOICES.map((choice) => {
            const name = choice === "auto" ? this.t("renderAuto") : this.t("type_" + choice);
            return `<option value="${choice}"${choice === current ? " selected" : ""}>${esc(name)}</option>`;
        }).join("");
        const rows = keys.map((key) => {
            const rule = this.readRule(key);
            return `<div class="sdp-rule-row" data-key="${esc(key)}">
                <input class="sdp-rule-hidden" type="checkbox"${rule.hidden ? " checked" : ""} title="${esc(this.t("ruleHidden"))}" aria-label="${esc(this.t("ruleHidden"))}">
                <span class="sdp-rule-key" title="${esc(key)}">${esc(this.defaultLabel(key))}</span>
                <input class="b3-text-field sdp-rule-label" type="text" value="${esc(rule.label || "")}" placeholder="${esc(this.defaultLabel(key))}">
                <select class="b3-select sdp-rule-render">${renderOptions(rule.render || "auto")}</select>
            </div>`;
        }).join("");
        const dialog = new Dialog({
            title: this.t("rulesTitle"),
            width: "620px",
            content: `<div class="b3-dialog__content sdp-rules">
                <div class="sdp-rules-hint">${esc(this.t("rulesHint"))}</div>
                <div class="sdp-rules-grid">
                    <span class="sdp-rules-head">${esc(this.t("ruleHidden"))}</span>
                    <span class="sdp-rules-head">${esc(this.t("addNamePlaceholder"))}</span>
                    <span class="sdp-rules-head">${esc(this.t("ruleLabel"))}</span>
                    <span class="sdp-rules-head">${esc(this.t("ruleRender"))}</span>
                    ${rows}
                </div>
                <div class="sdp-rules-actions">
                    <button class="b3-button b3-button--outline" type="button" data-role="rules-reset">${esc(this.t("rulesReset"))}</button>
                    <span class="fn__flex-1"></span>
                    <button class="b3-button b3-button--cancel" type="button" data-role="rules-cancel">${esc(this.t("cancel"))}</button>
                    <button class="b3-button b3-button--text" type="button" data-role="rules-save">${esc(this.t("save"))}</button>
                </div>
            </div>`,
        });
        const collect = () => {
            const next = {};
            dialog.element.querySelectorAll(".sdp-rule-row").forEach((row) => {
                const key = row.getAttribute("data-key") || "";
                if (!key) return;
                const hiddenBox = row.querySelector(".sdp-rule-hidden");
                const labelInput = row.querySelector(".sdp-rule-label");
                const renderSelect = row.querySelector(".sdp-rule-render");
                const label = labelInput ? String(labelInput.value || "").trim() : "";
                const render = renderSelect ? String(renderSelect.value || "auto") : "auto";
                const rule = {};
                if (hiddenBox && hiddenBox.checked) rule.hidden = true;
                if (label && label !== this.defaultLabel(key)) rule.label = label;
                if (render !== "auto") rule.render = render;
                if (Object.keys(rule).length) next[key] = rule;
            });
            return next;
        };
        dialog.element.addEventListener("click", (ev) => {
            const target = ev.target instanceof Element ? ev.target.closest("[data-role]") : null;
            if (!target) return;
            const role = target.getAttribute("data-role");
            if (role === "rules-save") {
                ev.preventDefault();
                this.writeRules(collect());
                showMessage(this.t("rulesSaved"), 2000, "info");
                dialog.destroy();
            } else if (role === "rules-reset") {
                ev.preventDefault();
                this.writeRules({});
                dialog.destroy();
            } else if (role === "rules-cancel") {
                ev.preventDefault();
                dialog.destroy();
            }
        });
    }

    renderPanel(panel) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        this.syncMargins(panel);
        const readonly = this.isReadonly();
        // Before the first refresh, attrs is empty; do not prune the order loaded
        // from plugin data until the document's actual attribute keys arrive.
        const keys = st.loaded ? this.settleOrder(st) : [];
        const visibleKeys = keys.filter((key) => !this.isHiddenKey(key));
        const collapsed = !!st.collapsed;
        let bodyHtml = "";
        if (!collapsed) {
            const rows = visibleKeys.map((key) => this.rowHtml(st, key, readonly)).join("");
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
                <span class="sdp-count">${visibleKeys.length}</span>
                ${readonly ? "" : `<button class="sdp-icon-btn sdp-rules-btn" type="button" data-action="rules" title="${esc(this.t("rules"))}" aria-label="${esc(this.t("rules"))}">${icon("iconSettings")}</button>`}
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
        const rule = this.readRule(key);
        const label = rule.label || this.defaultLabel(key);
        const raw = st.attrs[key];
        const value = raw == null ? "" : String(raw);
        const type = this.resolvedType(key, value);
        const typeIcon = builtin
            ? BUILTIN_ICONS[key] || TYPE_ICONS[type] || TYPE_ICONS.text
            : TYPE_ICONS[type] || TYPE_ICONS.text;
        const typeClass = builtin ? " sdp-type--builtin" : "";
        const typeTitle = builtin
            ? this.t("type_" + type) + " · " + this.t("builtinAttr")
            : this.t("type_" + type);
        const editKind = st.editing && st.editing.key === key ? st.editing.kind : null;
        const typeControl = readonly
            ? `<span class="sdp-type${typeClass}" title="${esc(typeTitle)}">${icon(typeIcon)}</span>`
            : `<button class="sdp-type sdp-drag-handle${typeClass}" type="button" data-sort-handle="true" title="${esc(typeTitle + " · " + this.t("dragHandle"))} (Alt+↑/↓)" aria-label="${esc(typeTitle + " — " + this.t("dragHandle"))}" aria-pressed="false">${icon(typeIcon)}</button>`;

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
            valueCell = this.valueEditorHtml(key, value, type);
        } else {
            const actionAttr = readonly ? "" : ` data-action="edit-value" data-key="${esc(key)}"`;
            const titleAttr = readonly ? "" : ` title="${esc(this.t("editValueTitle"))}"`;
            const cls = `sdp-value${LINK_VALUE.test(value) ? " sdp-value--link" : ""}${type === "date" ? " sdp-value--date" : ""}${readonly ? " sdp-value--static" : ""}`;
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

    valueEditorHtml(key, value, type) {
        const attrs = `data-role="value-input" data-key="${esc(key)}" spellcheck="false" autocomplete="off"`;
        if (type === "date") {
            const hasTime = /[ T]\d{2}:\d{2}/.test(value);
            const inputType = hasTime ? "datetime-local" : "date";
            const shown = hasTime ? String(value).replace(" ", "T").slice(0, 16) : String(value).slice(0, 10);
            return `<input class="sdp-input sdp-input--date" ${attrs} type="${inputType}" value="${esc(shown)}">`;
        }
        if (type === "number") {
            return `<input class="sdp-input" ${attrs} type="number" step="any" value="${esc(value)}">`;
        }
        return `<input class="sdp-input" ${attrs} type="text" value="${esc(value)}">`;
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
                case "rules":
                    ev.preventDefault();
                    ev.stopPropagation();
                    this.openRules(panel);
                    break;
                default:
                    break;
            }
            // 鼠标点击后主动释放焦点，避免行内的操作按钮因 :focus 残留而一直显示
            if (target instanceof HTMLElement && target.tagName === "BUTTON" && ev.detail > 0) {
                target.blur();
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
            // 输入法组合期间（isComposing 或 keyCode 229）的回车/Esc 属于候选词确认，交给输入法处理，
            // 否则中文输入法下输入英文再回车会被当成提交，直接跳到下一个输入框
            if (ev.isComposing || ev.keyCode === 229) return;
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
                if ((ev.key === "Enter" || ev.key === " ") && target instanceof Element && target.closest('[data-action="toggle"]') && !target.closest('[data-action="rules"]')) {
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
            // 取消 mousedown 的默认行为，避免鼠标点击后手柄获得焦点并画出焦点框
            ev.preventDefault();
            this.startSort(panel, handle, ev);
        });

        panel.addEventListener("pointermove", (ev) => {
            const st = panel.__sdpState;
            if (!st || !st.sorting || ev.pointerId !== st.sorting.pointerId) return;
            ev.preventDefault();
            st.sorting.lastY = ev.clientY;
            this.updateSortPosition(panel, ev.clientY);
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
        const rule = this.readRule(key);
        if (rule.label) return rule.label;
        return this.defaultLabel(key);
    }

    announceSort(panel, key, index, total) {
        const status = panel.querySelector('[data-role="sort-status"]');
        if (!status) return;
        status.textContent = `${this.t("movedProperty")}: ${this.propertyLabel(key)} — ${index + 1}/${total}`;
    }

    startSort(panel, handle, ev) {
        const st = panel && panel.__sdpState;
        if (!st) return;
        // 上一次拖拽若因指针在面板外释放而没收到 pointerup，这里先收尾，避免后续拖拽全部失效
        if (st.sorting) this.finishSort(panel, false);
        if (st.sorting || st.saving || st.editing || st.adding || this.isReadonly()) return;
        if (ev.button !== 0 || ev.isPrimary === false) return;
        const row = handle.closest(".sdp-row[data-key]");
        const list = row && row.parentElement;
        if (!row || !list || !list.classList.contains("sdp-list")) return;
        const rows = this.sortRows(list);
        if (rows.length < 2) return;
        const key = row.getAttribute("data-key") || "";
        const rect = row.getBoundingClientRect();
        list.classList.add("sdp-list--sorting");
        row.classList.add("sdp-row--dragging");
        panel.classList.add("sdp-panel--sorting");
        handle.setAttribute("aria-pressed", "true");
        const sorting = {
            key,
            row,
            list,
            handle,
            pointerId: ev.pointerId,
            startIndex: rows.indexOf(row),
            originalNext: this.nextSortRow(row),
            grabOffset: Math.max(0, ev.clientY - rect.top),
            moved: false,
            lastY: ev.clientY,
            hadKeyboardFocus: handle === document.activeElement && handle.matches(":focus-visible"),
        };
        sorting.onWindowMove = (e) => {
            const current = panel.__sdpState;
            if (!current || current.sorting !== sorting || e.pointerId !== sorting.pointerId) return;
            sorting.lastY = e.clientY;
            this.updateSortPosition(panel, e.clientY);
        };
        sorting.onWindowUp = (e) => {
            const current = panel.__sdpState;
            if (!current || current.sorting !== sorting || e.pointerId !== sorting.pointerId) return;
            this.finishSort(panel, true);
        };
        sorting.onWindowCancel = (e) => {
            const current = panel.__sdpState;
            if (!current || current.sorting !== sorting || e.pointerId !== sorting.pointerId) return;
            this.finishSort(panel, false);
        };
        sorting.onWindowKey = (e) => {
            const current = panel.__sdpState;
            if (!current || current.sorting !== sorting) return;
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            this.finishSort(panel, false);
        };
        window.addEventListener("pointermove", sorting.onWindowMove, true);
        window.addEventListener("pointerup", sorting.onWindowUp, true);
        window.addEventListener("pointercancel", sorting.onWindowCancel, true);
        window.addEventListener("keydown", sorting.onWindowKey, true);
        st.sorting = sorting;
        /*
         * 这里不用 setPointerCapture：拖拽过程中会把行本身在 DOM 里移动（insertBefore），
         * 节点被“移出再插入”会让浏览器立即释放指针捕获，触发 lostpointercapture，
         * 拖拽刚走一步就被当成取消——这正是从上往下拖没有反应的原因。
         * 改由 window 上的 capture 监听接管指针移动与松手。
         */
        ev.preventDefault();
    }

    sortRows(list) {
        if (!list) return [];
        return Array.from(list.querySelectorAll(":scope > .sdp-row[data-key]"));
    }

    nextSortRow(row) {
        let node = row ? row.nextElementSibling : null;
        while (node && !(node.classList && node.classList.contains("sdp-row") && node.hasAttribute("data-key"))) {
            node = node.nextElementSibling;
        }
        return node && node.parentElement === row.parentElement ? node : null;
    }

    /*
     * 拖拽时直接移动行的 DOM 位置（而不是只画一条插入线）：
     * 指针越过相邻行中线，就把被拖行插到那一行前后，两个方向的判定阈值因此完全对称，
     * 从上往下拖也只需要越过一行高度的一半即可换位。
     */
    updateSortPosition(panel, clientY) {
        const st = panel && panel.__sdpState;
        const sorting = st && st.sorting;
        if (!sorting || !sorting.row || !sorting.row.isConnected) return;
        const list = sorting.list;
        const row = sorting.row;
        const siblings = this.sortRows(list).filter((item) => item !== row);
        if (!siblings.length) return;
        let target = null;
        let before = false;
        for (const sibling of siblings) {
            const rect = sibling.getBoundingClientRect();
            if (clientY < rect.top + rect.height / 2) {
                target = sibling;
                before = true;
                break;
            }
            target = sibling;
            before = false;
        }
        if (!target) return;
        const reference = before ? target : this.nextSortRow(target);
        if (reference === row) return;
        if (!before && this.nextSortRow(row) === reference) return;
        list.insertBefore(row, reference);
    }

    finishSort(panel, commit) {
        const st = panel && panel.__sdpState;
        const sorting = st && st.sorting;
        if (!sorting) return;
        if (sorting.onWindowMove) window.removeEventListener("pointermove", sorting.onWindowMove, true);
        if (sorting.onWindowUp) window.removeEventListener("pointerup", sorting.onWindowUp, true);
        if (sorting.onWindowCancel) window.removeEventListener("pointercancel", sorting.onWindowCancel, true);
        if (sorting.onWindowKey) window.removeEventListener("keydown", sorting.onWindowKey, true);
        if (commit && sorting.lastY != null && sorting.row && sorting.row.isConnected) {
            // 用最终指针位置再算一次，避免高频拖动时 pointermove 被合并导致落点失真
            this.updateSortPosition(panel, sorting.lastY);
        }
        sorting.list.classList.remove("sdp-list--sorting");
        sorting.row.classList.remove("sdp-row--dragging");
        panel.classList.remove("sdp-panel--sorting");
        sorting.handle.setAttribute("aria-pressed", "false");
        st.sorting = null;
        if (typeof sorting.handle.releasePointerCapture === "function") {
            try {
                if (sorting.handle.hasPointerCapture && sorting.handle.hasPointerCapture(sorting.pointerId)) {
                    sorting.handle.releasePointerCapture(sorting.pointerId);
                }
            } catch (err) {
                // The pointer may already have been released by the browser.
            }
        }
        const rows = this.sortRows(sorting.list);
        const index = rows.indexOf(sorting.row);
        const shouldMove = !!commit && index > -1 && index !== sorting.startIndex;
        if (!shouldMove) {
            // 取消或落点未变：把行放回原位，避免留下半途的视觉顺序
            if (index > -1 && index !== sorting.startIndex && sorting.originalNext && sorting.originalNext.parentElement === sorting.list) {
                sorting.list.insertBefore(sorting.row, sorting.originalNext);
            }
            if (sorting.hadKeyboardFocus && sorting.handle.isConnected) {
                sorting.handle.focus({ preventScroll: true });
            } else if (sorting.handle.isConnected && sorting.handle === document.activeElement) {
                sorting.handle.blur();
            }
            this.refreshIfPending(panel);
            return;
        }
        const order = this.sortRows(sorting.list).map((item) => item.getAttribute("data-key")).filter((item) => item);
        st.order = order;
        this.writeOrder(st.docId, order);
        if (sorting.hadKeyboardFocus) {
            const handle = sorting.row.isConnected ? sorting.row.querySelector(".sdp-drag-handle") : null;
            if (handle) handle.focus({ preventScroll: true });
        }
        this.announceSort(panel, sorting.key, index, order.length);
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
        let value = String(input ? input.value : "").trim();
        if (input && input.type === "datetime-local") value = value.replace("T", " ");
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
            if (!value) {
                // 内置属性只有名字、没有值时不落库，直接收起这一行
                this.cancelAdding(panel);
                return;
            }
            if (key === "alias" || key === "tags") {
                st.adding = false;
                this.addMultiValue(panel, key, { value });
                return;
            }
            this.setAttrs(panel, { [key]: value });
            return;
        }
        if (!value) {
            // 只有属性名、没有值：不落库，直接收起这次添加（内置与自定义属性一致）
            this.cancelAdding(panel);
            return;
        }
        const suffix = normalizeSuffix(name);
        if (!suffix || !VALID_SUFFIX.test(suffix)) {
            showMessage(this.t("invalidName"), 4000, "error");
            keyInput.focus();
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
