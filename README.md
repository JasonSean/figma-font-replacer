# Font Replacer — Batch Font Replacement for Figma

English · [简体中文](README.zh-CN.md) · [Open in Figma Community](https://www.figma.com/community/plugin/1700877148740439700) · [Download ZIP](https://github.com/JasonSean/figma-font-replacer/releases/latest/download/Font-Replacer-v1.2.7.zip)

**Replace fonts across your Figma designs in just a few clicks.**

Choose a font family, preview every matching text range, and check how each weight will translate to the new family. In a mixed-font label, you can change the body text while keeping a product name in its original typeface.

## From scan to report

| Choose fonts | Review weights | Confirm changes | Check results |
|:---:|:---:|:---:|:---:|
| [![Source and target fonts](docs/screenshots/en-setup.png)](docs/screenshots/en-setup.png) | [![Weight mapping](docs/screenshots/en-preview.png)](docs/screenshots/en-preview.png) | [![Confirmation dialog](docs/screenshots/en-confirm.png)](docs/screenshots/en-confirm.png) | [![Replacement report](docs/screenshots/en-report.png)](docs/screenshots/en-report.png) |

Select any screenshot to see it at full resolution (2520 × 3840). The offline preview uses sample data.

1. Open [Font Replacer in Figma](https://www.figma.com/community/plugin/1700877148740439700). Choose **EN** in the header for English. The plugin remembers your choice.
2. Start with the current page, select specific frames or layers, or scan the entire file. Hidden layers are included by default.
3. Choose both font families and click **Scan fonts**. To find out which fonts are in use, scan first and choose a source from the inventory. You can enter a missing font by its exact family name. The target must be available in Figma.
4. Check the preview. The plugin matches weights such as Regular, Medium and Bold where possible. Choose a target style for unmatched weights and review approximations before confirming.
5. Click **Confirm replacement**, review the counts, then **Replace fonts**. Inspect flagged layers on the canvas or export a CSV or JSON report.

## What changes

Font Replacer edits matching ranges in place. It preserves text, layer structure, font size, line height, letter spacing, color and alignment. Variable font matching transfers only the weight axis. Check line breaks and fixed-size text boxes after replacing fonts, as glyph widths can change.

Local text style updates are optional and off by default. Editing a shared style or main component can affect other pages. Cancelling leaves completed edits in place. Use Figma’s Undo to revert them.

The plugin runs locally with network access disabled in the manifest.

## Install from a release

Extract the plugin ZIP from [Releases](https://github.com/JasonSean/figma-font-replacer/releases). In Figma Desktop, open a design and choose **Plugins → Development → Import plugin from manifest…**. Select the extracted `manifest.json` and keep `dist/` beside it. Open `Font-Replacer-preview.html` in a browser to try the workflow offline.

## Development

Use Node.js 22+ and npm. The UI tests and screenshot script use Google Chrome. The packaging script requires `zip`.

```sh
npm ci
npm test
npm run build
npm run test:ui
node scripts/screenshots.mjs
npm run package
```

Run `npm run dev` for a browser demo. Edit translations in `src/i18n/locales/`. The build checks keys and placeholders, then writes `dist/code.js` and `dist/ui.html`. Import the root manifest after building.

[MIT License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md)
