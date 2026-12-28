# Doc Properties

An Obsidian- and Affine-inspired custom properties panel for SiYuan Note. It appears directly below the document title and above the document body.

## Features

- View `custom-*` attributes and common built-in block attributes in a compact, collapsible panel.
- Edit values inline, rename keys, add properties, and remove properties.
- Drag the type icon at the left of a row to reorder properties. New properties are appended at the end, and each document's order is saved.
- Edit bookmarks, names, aliases, memos, and tags. Aliases and tags can be added or removed one item at a time.
- Infer a display type from the value: text, number, checkbox, URL, date, or list.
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
- Display types are inferred from the current value and are visual hints, not separate typed storage.
- Empty values are not saved.
- The panel edits the current document's attributes; it does not provide a schema or workspace-wide property manager.

## Compatibility

Requires SiYuan Note 3.8.0 or newer. The plugin uses SiYuan's `getBlockAttrs` and `setBlockAttrs` APIs.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release notes.

## License

MIT
