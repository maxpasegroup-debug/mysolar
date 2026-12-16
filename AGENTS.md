# UI components

Use only HeroUI v2 components from `@heroui/react` for new or updated interface controls across MY SOLAR, including forms, inputs, buttons, menus and selectors. Use Lucide icons from `lucide-react` for interface icons.

Give inputs a single smooth focus ring with visible keyboard focus and respect reduced motion. Put password requirements in muted helper text below the input and show validation errors inline. Keep placeholders free of password rules.

## Dashboard color theme

Use the reference palette in `client/components/ui/dashboard-theme.css` for customer, business and platform dashboards. Use the same palette on desktop and mobile.

- Use the cool gray canvas (`--dashboard-canvas`, `#EDF0ED`) with frosted white panels, headers, navigation rails and overlays. Use the shared glass surface and blur tokens.
- Use `--dashboard-tile` (`#F0F3EF`) for inset surfaces and `--dashboard-ink` (`#141B16`) for text.
- Use forest green (`--dashboard-action`, `#123D1C`) with white text for primary actions.
- Use lime (`--dashboard-accent`, `#B3ED70`) with dark text for selected navigation, featured metrics and highlights.
- Keep controls borderless and provide a visible keyboard focus outline. Use `--dashboard-muted` for secondary text.

The public marketplace and sign-in screens use their existing palette in `client/components/ui/customer-workspace.css`.
