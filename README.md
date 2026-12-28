# Doc Properties

An Obsidian- and Affine-inspired custom properties panel for SiYuan Note. It appears directly below the document title and above the document body.

## Features

- View `custom-*` attributes and common built-in block attributes in a compact, collapsible panel.
- Edit values inline, rename keys, add properties, and remove properties.
- Drag the type icon at the left of a row to reorder properties. New properties are appended at the end, and each document's order is saved.
- Customise each property's display name and control type (auto, text, number, date), or hide properties you do not need. Settings apply to every document.
- Edit bookmarks, names, aliases, memos, and tags. Aliases and tags can be added or removed one item at a time.
- Infer a display type from the value: text, number, or date. Date values are edited with a native date picker, and `http(s)` links are shown in link style.
- Follow the active SiYuan light or dark theme.
- Stay in sync with SiYuan in both directions: adding or removing tags in SiYuan's title bar, or editing bookmark, name, alias, or memo, refreshes open panels immediately; panel edits write back to SiYuan.
- Keep the panel read-only in publish or read-only mode.

## Install

Install **Doc Properties** from SiYuan's Bazaar, or copy this repository's files into `<SiYuan workspace>/data/plugins/siyuan-doc-properties`. Enable it under **Settings → Marketplace → Plugins** (the exact menu label may vary by SiYuan version).

## Use

Open a document. Click a value to edit it; press Enter to save or Escape to cancel. Click a custom property name to rename it. Use **Add property** to create a property; the name suggestions include `bookmark`, `name`, `alias`, `memo`, and `tags`, which write to the matching SiYuan built-in attributes. For aliases and tags, type a value and press Enter, Escape, or move focus out of the input to add it, then click × beside an item to remove it. Hover a row to reveal its delete button. Drag the type icon at the left of a row to reorder it; after focusing the icon, you can also use Alt+↑/↓. New properties appear at the end; after filling one in, press Enter, Escape, or click outside the new-property inputs to confirm it. Click the panel heading to collapse or expand it.

Property names are stored with the `custom-` prefix. The suffix is normalized to lowercase letters, digits, and hyphens, and must begin with a letter. Values are stored as strings using SiYuan's block attribute API.

## Scope and limitations

- Built-in properties use SiYuan's `bookmark`, `name`, `alias`, `memo`, and `tags` keys. Internal tag metadata attributes are hidden; tags are read from and written through the `tags` attribute.
- Other built-in attributes such as `title`, `type`, and `updated` are intentionally omitted.
- Display types are inferred from the current value and are visual hints, not separate typed storage; the control type only chooses which input control edits the value.
- Empty values are not saved.
- The panel edits the current document's attributes; it does not provide a schema or workspace-wide property manager.

## Data safety

The plugin reads and writes properties locally through the SiYuan kernel. It contacts no third-party service and never uploads document content or property data. The only interfaces it uses are:

| Interface | Purpose |
| --- | --- |
| `POST /api/attr/getBlockAttrs` | Read the current document's properties |
| `POST /api/attr/setBlockAttrs` | Write edited, added, or deleted properties |
| Plugin events `loaded-protyle-static`, `loaded-protyle-dynamic`, `switch-protyle`, `destroy-protyle` | Mount or unmount the panel when a document opens, switches, or closes |
| `transactions` notifications inside the plugin `ws-main` event | Notice property changes made by SiYuan itself and refresh the panel |

Display rules and per-document property order live in the plugin data directory (`data/storage/petal/siyuan-doc-properties/`). They are never written into note content and are not synced with documents. Disabling the plugin stops all of the above.

## Compatibility

Requires SiYuan Note 3.8.0 or newer. The plugin uses SiYuan's `getBlockAttrs` and `setBlockAttrs` APIs.

## Changelog

Latest release [**1.1.2**](https://github.com/Anonym0usPlayer/siyuan-doc-properties/releases/tag/v1.1.2) (2026-12-28):

- With a Chinese IME, Enter while typing English only commits the candidate: the caret stays in the same input, the text is kept, and focus no longer jumps to the next field; alias and tag drafts are no longer submitted early.
- The Bazaar preview now crops to the properties panel alone (document title plus the panel), without sidebar, file tree, or document body.
- Both READMEs show the latest release notes inline, and the changelog links use absolute GitHub URLs so they open from the Bazaar detail page.

See [CHANGELOG.md](https://github.com/Anonym0usPlayer/siyuan-doc-properties/blob/main/CHANGELOG.md) for every release.

## License

MIT
