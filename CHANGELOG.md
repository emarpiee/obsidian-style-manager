# Changelog

New versions go on top. Entries up to 0.5.0 were rebuilt from the commit history.

## 0.6.0 — Fonts in presets, and themes left alone (2026-12-16)

### Highlights

- **Fonts in presets:** presets save your interface, text and monospace fonts. (#37)
- **Light and dark with your system:** Obsidian can follow your system while it is open. (#33)
- **Themes look right again:** only the settings you change are sent to the page. This fixes invisible text in Blue Topaz and Underwater's light variant. (#36, #38)

### Known limitation

- On Linux, Obsidian may miss a light/dark switch made while it is open. Seen on KDE Plasma, also without Style Manager.

## 0.5.4 — Fonts shown as active (2026-12-16)

- **Fixed:** the *Create preset* dialog showed Fonts as inactive, although they always apply

## 0.5.3 — Defaults are no longer sent (2026-12-16)

- **Changed:** a theme or snippet's default value is no longer added to the page, only values you change. Snippets that relied on it must set the value in their own CSS
- **Fixed:** default values could replace a theme's own values and the fonts you chose (#36, #38)

## 0.5.2 — System mode saved correctly (2026-12-15)

- **Fixed:** "Adapt to system mode" was saved as a blank value, which stopped Obsidian from following the system while open (#33)
- **Fixed:** pushing Isolate Mode settings to shared turned system mode into light mode

## 0.5.1 — Fonts in presets, and readable text in Blue Topaz (2026-12-15)

- **Added:** presets save the interface, text and monospace fonts (#37)
- **Added:** the theme follows your system's light and dark mode while Obsidian is open (#33)
- **Fixed:** transparent placeholder colors made text invisible in Blue Topaz (#36, #38)
- **Fixed:** defaults no longer override theme variants, such as Underwater's light one (#36)
- **Fixed:** body classes set by Obsidian itself, such as `native-scrollbars`, are no longer removed (#36)

### For developers

- Security updates for the development packages, a test setup with the first tests, and stricter checks before a release.

## 0.5.0 (2026-09-07)

- **Added:** Toggle for setting names vs IDs in preset diff modal
- **Added:** Adapt to system appearance mode support

## 0.4.2 (2026-08-13)

- **Added:** Visual diff summary with expandable key-value change list to save-to-preset flow
- **Changed:** Add background color to color picker formats

## 0.4.1 (2026-08-06)

- **Fixed:** Prevent reset button from wrapping off-screen in style headings

## 0.4.0 (2026-08-05)

- **Added:** Prompt user to keep or discard orphaned keys when creating a preset
- **Added:** Save to existing preset button to merge settings into an existing preset
- **Added:** Open Style Manager panel in left sidebar and change tab icon to paintbrush
- **Added:** Implement bulk selection select status & prevent unnecessary re-render on toggle
- **Added:** Search results and active statistics bar below search rows in snippets and themes tabs
- **Added:** Support @keys queries in apply preset and toggle snippet suggestion modals
- **Added:** Settings for tab badge visibility and panel open location
- **Fixed:** Resolve NotAllowedError and cross-window style inconsistencies when opening settings in a new window

## 0.3.2 (2026-07-30)

- **Added:** Toggle Snippet command palette command
- **Added:** Show search button in tab view for read-only editors
- **Fixed:** Correct YAML error line numbers to absolute CSS file position
- **Fixed:** Jump to id: line in @settings block instead of CSS variable
- **Changed:** Wider scope for style manager wrapper bottom padding
- **Changed:** Update color picker default size

## 0.3.1 (2026-07-24)

- **Added:** Preserve expanded heading state during Styles tab re-renders
- **Fixed:** Add hash-based LRU parse cache to prevent CSS string retention
- **Fixed:** Release settings tab reference on hide() to prevent DOM retention
- **Fixed:** Scope document keydown listeners to component lifecycle
- **Fixed:** Replace ColorPicker with SafeColorPicker to remove window listeners on destroy
- **Fixed:** Destroy component trees before DOM clear; persist scroll across re-renders
- **Fixed:** Preserve HeadingField children array across collapse/expand cycles
- **Fixed:** Thorough cleanup in onUnload — observers, zombie leaves, color picker div

## 0.3.0 (2026-07-22)

- **Added:** Persist error cache across themes and add jump-to-line navigation
- **Added:** Individual notifications for applied presets
- **Added:** 'Save & apply' button to paste JSON import
- **Added:** Command palette command to open Import Preset modal
- **Added:** Enrich CommandApplyPreset suggest items with badges and date subtitle
- **Added:** Show star icon for favorite presets in suggest modal
- **Fixed:** Defer scroll restore with double-RAF to prevent drift from color picker reflows
- **Fixed:** Resolve duplicate errors and improve log modal
- **Fixed:** Ensure singleton instances for utility views
- **Changed:** Fix colors in css editor text selection
- **Changed:** Fix obsidianmd/prefer-window-timers lint warning in CSSEditor
- **Changed:** Adjust max-width breakpoint for preset items to 700px

## 0.2.3 (2026-07-18)

- **Added:** Use '#' to bypass variable generation uniformly and update fallbacks
- **Added:** Enable swipe in editor by removing swipe prevention patch
- **Fixed:** Resolve strict type checking errors and missing DOM typings
- **Fixed:** Validate and gracefully handle missing color formats in css parser
- **Fixed:** Remove color picker wrapper div on plugin unload
- **Changed:** Update css class specificity for codemirror search panel
- **Changed:** Update mobile editor layout and spacing

## 0.2.2 (2026-07-13)

- Maintenance only.

## 0.2.1 (2026-07-13)

- Maintenance only.

## 0.2.0 (2026-07-13)

- **Added:** Prevent swipe events when CSS editor is open
- **Added:** Plugin information and links to preferences tab
- **Fixed:** Ensure vault config methods are bound to vault instance
- **Fixed:** Adjust color picker reset button dimensions
- **Fixed:** Scope CodeMirror search styles and add plugin info styles
- **Fixed:** Sanitize logo HTML and improve typing in PreferencesTab
- **Changed:** Document debugger in FreezeObsidianTool
- **Changed:** Update colorpicker import path and clean up text decorations
- **Changed:** Remove !important and improve specificity in main.css
- **Changed:** Reformat codebase and refine type safety
- **Changed:** Fix formatting and improve phone layout

## 0.1.13 (2026-07-11)

- Maintenance only.

## 0.1.12 (2026-07-11)

- Maintenance only.

## 0.1.11 (2026-07-11)

- **Added:** Warning for Style Manager and Style Settings plugin conflict
- **Added:** Improve CSS editor UI and add dirty tracking
- **Added:** Prompt before discarding unsaved changes
- **Added:** Filtering and display for style settings support
- **Fixed:** Reorder buttons in confirm modal
- **Changed:** Update padding to padding-inline for editor footer
- **Changed:** Update CSS editor styles and mobile layouts

## 0.1.10 (2026-07-06)

- **Added:** Css-settings-manager class for compatibility

## 0.1.9 (2026-07-05)

- **Fixed:** Make settings field detection more lenient to support different indentations
- **Fixed:** Handle missing default values in variable number fields

## 0.1.8 (2026-07-03)

- **Changed:** Update z-index values for consistent layering

## 0.1.7 (2026-07-03)

- **Fixed:** Avoid adding empty values to style variables
- **Fixed:** Stop falling back to 0 for missing or invalid numeric defaults
- **Fixed:** Avoid emitting style variables with undefined or null values
- **Fixed:** Stop falling back to empty string for missing or invalid text/select defaults
- **Fixed:** Add validation for class-select defaults

## 0.1.6 (2026-07-01)

- **Changed:** Format src/css/main.css

## 0.1.5 (2026-07-01)

- Maintenance only.

## 0.1.4 (2026-07-01)

- **Added:** Sync snippet toggle with settings changes
- **Fixed:** Distinguish between missing and invalid defaults in logs

## 0.1.3 (2026-07-01)

- **Fixed:** Fix yaml indentation in release workflow

## 0.1.2 (2026-07-01)

- Maintenance only.

## 0.1.1 (2026-07-01)

- **Fixed:** Ensure styles.css is generated during build

## 0.1.0 (2026-07-01)

- First release.
