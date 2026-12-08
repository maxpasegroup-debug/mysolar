# UI components

Use HeroUI v2 from `@heroui/react` for new or updated interface controls, including buttons, menus, and language selectors.

## Dashboard color theme

Use the reference palette in `client/components/ui/dashboard-theme.css` for customer, business and platform dashboards. Use the same palette on desktop and mobile.

- Place white panels and the inset white navigation rail on the warm gray canvas (`--dashboard-canvas`, `#E6E3DE`).
- Use `--dashboard-tile` (`#F2F1ED`) for surfaces inside a panel.
- Use near-black (`--dashboard-ink`, `#111111`) for text, primary buttons and the selected navigation pill. Give black controls white labels and icons.
- Reserve yellow (`--dashboard-accent`, `#F4F45E`) for a featured metric, a useful callout or a small highlight. Pair it with dark text.
- Keep controls borderless and provide a visible keyboard focus outline. Use `--dashboard-muted` for secondary text.

The public marketplace and sign-in screens use their existing palette in `client/components/ui/customer-workspace.css`.
