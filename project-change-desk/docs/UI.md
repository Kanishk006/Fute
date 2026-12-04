# UI: design system, components and responsive behaviour

The interface uses **plain CSS with design tokens** and a small set of **reusable React components**.
It uses no CSS framework and no UI library. The aim is a calm, readable B2B interface: neutral
surfaces, one accent colour, clear status labels and consistent spacing.

## Stylesheets (`client/src/styles/`)

| File | Contains |
| --- | --- |
| `tokens.css` | **Every** design value as a CSS variable: colours (brand, neutrals, success/warning/danger/pending), font sizes, weights, spacing scale (4px base), radii, shadows, focus ring, motion timing, layout sizes, z-index layers |
| `base.css` | Reset, typography, links, the single focus-visible style, `.sr-only`, skip link, text helpers, reduced-motion rules |
| `components.css` | Buttons, form fields, badges and status, panels, page header and breadcrumbs, tables (with stacking), loading, empty and error states, alerts, dialog, toasts, menu, segmented control, avatar, stat tiles |
| `layout.css` | App shell (sidebar + content), mobile top bar and drawer, public layout, page grids |
| `features.css` | Page compositions: project rows, dashboard activity, upload drop zone, comparison form, change card, review queue, approved feed, notifications, team, login, landing |
| `global.css` | Imports the five files above in order |

Components only use tokens (`var(--…)`), so changing a colour or spacing step in `tokens.css`
updates the whole app.

## Reusable components (`client/src/components/ui/`)

| Component | Use |
| --- | --- |
| `Icon` | 40 inline SVG line icons. They are decorative (`aria-hidden`) and always paired with text or an `aria-label`. No emoji |
| `Button`, `ButtonLink` | Variants: primary, secondary, success, danger, danger-solid, ghost. Sizes md and sm, icon-only, full width. `loading` shows a spinner **and disables the button**, which prevents double submission |
| `Badge`, `StatusBadge`, `RoleBadge`, `DepartmentList` | Every status (pending, approved, rejected, verified, unverified, completed, failed, running, inferred, stated) has a colour, an **icon and a text label**, so status is never shown by colour alone |
| `Field` | Label, hint and error around any input. It wires up `id`, `aria-describedby`, `aria-invalid` and `aria-required` |
| `Dialog`, `ConfirmDialog` | Native `<dialog>` with `showModal()`. Focus stays inside, the page behind is inert, Esc and the backdrop close it (except while saving), focus returns to the opener, and title and description are labelled |
| `PageHeader`, `Breadcrumbs` | Consistent page title, description, meta line and actions |
| `LoadingState`, `EmptyState`, `ErrorState` (with Retry), `Alert`, `Spinner` | The same states on every page |
| `Menu` | Accessible dropdown (the account menu): arrow keys, Home/End, Esc returns focus, closes when you click outside |
| `Segmented` | Filter toggle (All / Unread) using `aria-pressed` |
| Toasts (`context/ToastProvider.jsx`, `useToast()`) | Non-blocking confirmations, bottom-right, announced through `aria-live`, auto-dismissed. They never cover page controls |

Shared hooks: `useAsync` (loading, ready, error and reload for any API call) and `useNavCounts`
(unread and pending badges, refreshed when the page changes or after an action).

## Layout and navigation

- **Desktop (≥ 1024px):** a fixed left sidebar holds the brand, the organisation card, navigation
  with icons and count badges, and an account menu (name, role, department, sign out). The current
  page is highlighted with a tint, an accent bar and `aria-current="page"`.
- **Below 1024px:** a sticky top bar shows the brand, a notification bell with the unread count, and
  a menu button.
  - The menu button opens the sidebar as a **drawer**: focus moves into it, the page behind becomes
    `inert`, and Esc, the close button or the backdrop close it, returning focus to the menu button.
  - Choosing a page closes it.
- **Navigation follows the role:** Dashboard, Projects, Reviews (pending count for reviewers),
  Approved changes, Notifications (unread count), and **Team for admins only**. The server enforces
  every permission anyway.
- A **"Skip to content"** link appears on the first Tab.

## Responsive behaviour by page

| Page | Desktop | Tablet (768px) | Phone (390px / 320px) |
| --- | --- | --- | --- |
| Dashboard | 4 stat tiles, two activity panels side by side, project list | Stat tiles 2 × 2, panels stacked | Stat tiles in one column at 320px, panels stacked |
| Projects | Rows with icon, description, approved-version badge, last updated | Same | Meta moves under the title; descriptions truncate with an ellipsis |
| Project detail | Version table plus comparison on the left, upload and help on the right | Single column, upload first | Version table becomes labelled stacked rows; version selectors 2 × 1 with a full-width Compare button |
| Comparison / change cards | Before → after side by side; evidence in two columns; impact in a 2-column list | Same | Before and after stack with a downward arrow; evidence and impact in one column; long quotes wrap and scroll inside a limited height |
| Reviews | Change details plus a separate "Your decision" column | Actions move below the details as two large buttons | Same, with 44px touch targets |
| Approved changes | Table | Table | Labelled stacked rows |
| Notifications | Dot + icon + content + "Mark as read" | Same | Icon hidden; action below the text with a large touch target |
| Team | Table with a department selector and Save | Same | Stacked rows; full-width selector |
| Login | Product summary on the left, sign-in card on the right | Single column | Single column, highlights hidden |
| Dialogs | 520px (860px for document text) | Fits the screen width minus a margin | Full-width footer buttons, scrolling body, never taller than the screen |

## Accessibility

- Semantic landmarks (`header`, `nav`, `main`, `aside`), real headings, `<table>` with captions and
  scoped headers, and `<dl>` for impact details.
- Visible focus ring on every interactive element (`:focus-visible`); the keyboard reaches
  everything; dialog and menu focus management as described above.
- Labels on every form control (visible or screen-reader-only). Errors are linked to their field
  and announced.
- Status is never shown by colour alone (icon + text). Unread notifications show a dot **and** a
  "New" badge.
- Text colours meet at least 4.5:1 contrast on their backgrounds. Muted text is `#5f6b7c` on white
  (about 5.2:1).
- `prefers-reduced-motion` turns off transitions and animations.

## Browser verification

Checked with headless Chrome against the production build and throwaway data, at **1440, 1280,
1024, 768, 390 and 320 px**:
- no horizontal overflow;
- no console errors;
- dialog, drawer and keyboard behaviour;
- approve and reject through the UI;
- department assignment, mark-all-read, login validation, and cross-organisation isolation.

See the final report of Step 7 for the exact results.
