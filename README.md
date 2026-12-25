# Doc Properties

An Obsidian- and Affine-inspired custom properties panel for SiYuan Note. It appears directly below the document title and above the document body.

## Features

- View `custom-*` block attributes in a compact, collapsible panel.
- Edit values inline, rename keys, add properties, and remove properties.
- Infer a display type from the value: text, number, checkbox, URL, date, or list.
- Follow the active SiYuan light or dark theme.
- Refresh open panels when SiYuan broadcasts attribute updates.
- Keep the panel read-only in publish or read-only mode.

## Install

Install **Doc Properties** from SiYuan's Bazaar, or copy this repository's files into `<SiYuan workspace>/data/plugins/siyuan-doc-properties`. Enable it under **Settings → Marketplace → Plugins** (the exact menu label may vary by SiYuan version).

## Use

Open a document with custom attributes. Click a value to edit it; press Enter to save or Escape to cancel. Click a property name to rename it. Use **Add property** to create a property, and hover a row to reveal its delete button. Click the panel heading to collapse or expand it.

Property names are stored with the `custom-` prefix. The suffix is normalized to lowercase letters, digits, and hyphens, and must begin with a letter. Values are stored as strings using SiYuan's block attribute API.

## Scope and limitations

- Only `custom-*` attributes are shown; built-in attributes such as `title`, `type`, and `updated` are intentionally omitted.
- Display types are inferred from the current value and are visual hints, not separate typed storage.
- Empty values are not saved.
- The panel edits the current document's attributes; it does not provide a schema or workspace-wide property manager.

## Compatibility

Requires SiYuan Note 3.8.0 or newer. The plugin uses SiYuan's `getBlockAttrs` and `setBlockAttrs` APIs.

## License

MIT
