# Refactoring report

## Analysis
~75k lines of TypeScript. Largest files (lines): nest-boost.tsx 4776, nest-boost/engine.ts 3281,
segment-dialog.tsx 1425, nest-boost-1d.tsx 1395, server/calc/dxf.ts 1244.
This pass covers one safe, verifiable slice, not the whole codebase.

## Plan and structure
Before: features/nesting/nest-boost/nest-boost.tsx (helpers + sub-components + main component)

After:
    features/nesting/nest-boost/
      nest-boost.tsx      main NestBoost component
      nest-helpers.ts     pure helpers
      import-types.ts     DXF import types
      manual-form.ts      "add part by dimensions" form model
      components/         sheet-canvas, sheet-sources-panel, unplaced-strip, ghost-part,
                          part-thumbs, fullscreen-controls, number-inputs, import-row,
                          shape-icons, result-section, field

Risk control: declarations moved by script and compared syntax-tree to syntax-tree (45 of 45
identical, comments and `export` aside). Two misplaced doc comments were moved to their declarations.

## Duplication removed (copies were identical)
- isUnique (5 services) -> server/services/prisma-errors.ts
- errorOf (3) -> features/takeoff/error-of.ts
- Field with label (3) -> components/shared/labeled-field.tsx
- Panel (2) -> components/shared/icon-panel.tsx
- localStamp (2) -> features/takeoff/local-stamp.ts
- selectCls (2) -> features/takeoff/nesting-import-styles.ts
- tons, Th, Td (2 each) -> features/material-usage/format.ts, table-cells.tsx

Unused imports removed along the way.

## Validation (before -> after)
| Check      | Before                 | After                  |
|------------|------------------------|------------------------|
| TypeScript | pass                   | pass                   |
| Lint       | 71 errors, 33 warnings | 71 errors, 29 warnings |
| Tests      | 1252 pass, 4 fail      | 1252 pass, 4 fail (same tests) |
| Build      | pass (next build)      | pass (next build)      |

Notes: the build was run as `next build`, without `prisma migrate deploy` (no database).
Prisma Client was generated with --no-engine (engine download blocked).
The UI was not exercised in a browser.

## Remaining technical debt
- The NestBoost component itself is still about 3,250 lines. Next: move import, manual-part,
  full-screen and autosave state into hooks. This needs interactive testing.
- Other large files: nest-boost/engine.ts, segment-dialog.tsx, nest-boost-1d.tsx, calc/dxf.ts.
- 4 failing tests: 3 in nest-1d-import.service.test.ts, 1 in nest-import.test.ts
  (800 vs 800.0000000000001).
- Lint errors are mostly `no-explicit-any` and `set-state-in-effect`.
- Duplicated types between server/services/nesting.service.ts and features/nesting/types.ts;
  more near-identical Field/selectCls variants.
- DELETE-THESE.txt lists files that are still present; confirm whether they are obsolete.

## Files created / modified

Created:
- src/components/shared/icon-panel.tsx
- src/components/shared/labeled-field.tsx
- src/features/material-usage/format.ts
- src/features/material-usage/table-cells.tsx
- src/features/nesting/nest-boost/components/field.tsx
- src/features/nesting/nest-boost/components/fullscreen-controls.tsx
- src/features/nesting/nest-boost/components/ghost-part.tsx
- src/features/nesting/nest-boost/components/import-row.tsx
- src/features/nesting/nest-boost/components/number-inputs.tsx
- src/features/nesting/nest-boost/components/part-thumbs.tsx
- src/features/nesting/nest-boost/components/result-section.tsx
- src/features/nesting/nest-boost/components/shape-icons.tsx
- src/features/nesting/nest-boost/components/sheet-canvas.tsx
- src/features/nesting/nest-boost/components/sheet-sources-panel.tsx
- src/features/nesting/nest-boost/components/unplaced-strip.tsx
- src/features/nesting/nest-boost/import-types.ts
- src/features/nesting/nest-boost/manual-form.ts
- src/features/nesting/nest-boost/nest-helpers.ts
- src/features/takeoff/error-of.ts
- src/features/takeoff/local-stamp.ts
- src/features/takeoff/nesting-import-styles.ts
- src/server/services/prisma-errors.ts

Modified:
- src/components/ui/dropdown-menu.tsx
- src/features/dashboard/dashboard-view.tsx
- src/features/material-usage/material-requirements-view.tsx
- src/features/material-usage/material-usage-view.tsx
- src/features/material-usage/print-material-usage.tsx
- src/features/nesting/nest-boost/nest-boost.tsx
- src/features/nesting/report/report-2d.ts
- src/features/planning/material-dialogs.tsx
- src/features/project-documents/doc-dialogs.tsx
- src/features/quotations/quotation-dialogs.tsx
- src/features/reports/project-report-view.tsx
- src/features/start/start-view.tsx
- src/features/takeoff/boq-panel.tsx
- src/features/takeoff/group-selected-dialog.tsx
- src/features/takeoff/groupings-panel.tsx
- src/features/takeoff/nesting-import-1d-dialog.tsx
- src/features/takeoff/nesting-import-dialog.tsx
- src/features/takeoff/project-context.tsx
- src/server/services/part-group.service.ts
- src/server/services/part-grouping.service.ts
- src/server/services/production.service.ts
- src/server/services/purchasing.service.ts
- src/server/services/suppliers.service.ts

---

# Phase 2: Priority 1 (NestBoost)

nest-boost.tsx: 3341 -> 2511 lines (originally 4776).

    features/nesting/nest-boost/
      nest-boost.tsx
      hooks/
        use-nest-import.ts         DXF and nest DXF read / review / add
        use-part-list-import.ts    Part List import: on request, queued, automatic
        use-manual-part.ts         "Add part by dimensions"
        use-nest-fullscreen.ts     full screen and active sheet
        ensure-history-entry.ts    "start a history entry" (was repeated 3 times)
      components/
        import-review-dialog.tsx, nest-thickness-dialog.tsx, manual-part-dialog.tsx
      import-preview.ts            pure: preview, review edits, unclosed warning
      part-list-plates.ts          Part List plates -> nest rows
      manual-form.ts               form -> shape conversion added

Also: the row highlight inside confirmImport duplicated flashRows; it now calls it.

No use-nest-autosave.ts: scheduling, dirty tracking and errors already live in
../use-nesting-autosave.tsx (shared with 1D). What is left in the component is capture/restore,
which writes about 15 pieces of component state; a hook would only receive all those setters.

## Validation
- TypeScript pass; no import cycles; tests 1252 pass / 4 fail (same as baseline); next build pass.
- Lint: 71/29 -> 70/29 (errors/warnings).
- Temporary jsdom test (not shipped): two scenarios gave identical DOM, toasts, requests and
  autosave payloads before and after. It ran before the final lint fix (hook argument rename,
  two stable refs added to an effect's dependencies) and import formatting.
  It used mocked server, project context and canvas.

## Manual browser testing
Canvas drawing, dragging / box selection, real DXF files and drag-and-drop, full-screen sizing
and scrolling, autosave with two users (conflict and lock).

## Noticed, not changed
use-nesting-autosave.save() does not wait for a save already in flight. A save slower than the
debounce could be followed by one with an old baseVersion and reported as a conflict.
Found by reading the code; not reproduced.

## Remaining
nest-boost.tsx still holds hand nesting (selection / held part), optimisation runs, saved nests,
autosave capture/restore and the parts table. Priorities 2 and 3 are not started.
