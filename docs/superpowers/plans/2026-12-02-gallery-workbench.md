# Gallery Workbench Implementation Plan

**Goal:** Implement the approved five-view gallery workbench with explicit selection and download scope.
**Architecture:** Keep existing scanner, IndexedDB and worker contracts. Extract pure scope/status helpers into `workbench-core.js`; share controls in `workbench.js` with dependency-injected actions. Reorganize existing HTML rather than duplicating capability.
**Tech Stack:** Manifest V3, native HTML/CSS/JavaScript, Node test runner.

## Constraints and review focus
- Retain all existing functions, five views, Chinese/English, dark/compact modes.
- No dependency, worker-message or database migration. No commit or release.
- Hidden selections survive filters and must be counted and downloadable.
- Standard grid starts at two columns; narrow panels and enlarged text must remain usable.
- Async refreshes must preserve focused controls and view scroll positions.
- Preview traps focus and returns it to the initiating resource.
- Task failures, restricted pages and empty filters need actionable feedback.

## Tasks
- [x] Test pure scope resolution (including hidden selection), indeterminate selection and task status groups.
- [x] Add shared workbench controls: grid preference, download range/mode, selection recovery and active filter chips.
- [x] Restructure page/library tools, preview details, task/history organization and settings sections.
- [x] Apply unified responsive gallery styles and SVG icons; integrate focus/scroll restoration.
- [x] Run regressions and browser checks, update README/TODO/QA with evidence and remaining limitations.

## Verification and decisions
- Implemented inline in the existing checkout; no commit, push, or release.
- Pure behavioral tests first failed without the helper module, then passed after implementation.
- Real extension QA covers scanning, actual Worker file/ZIP requests, IndexedDB, hidden selection, focus, mixed-media preview, 1000-result UI batching and 60 layout combinations.
- Code review found size-slider reset and mutable-control focus-index bugs; both fixed and rechecked.
- Ruling: preserve existing streaming download behavior and show an explicit separate-save note when streams occur in the download scope.
- Ruling: resolve system theme to an effective light/dark value so the same semantic CSS applies when system appearance changes.
- Native side-panel container visual sign-off and logged-in website acceptance remain explicitly listed in QA.md; automated checks use isolated synthetic data.
