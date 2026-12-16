# Changelog

Notable changes, newest first. Loosely following
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

There are no version numbers. Anno is a static site that everyone loads fresh,
so there is only ever one version in use and nothing to pin. Dates are when the
change went to production.

## Unreleased

## 2026-12-16

### Added

- Recurring items. Set something to repeat yearly or monthly and it carries into
  every later year, as real copies written when the year is first opened, with
  nothing ticked and no calendar event carried over.
- Open sourced under MIT.
- A FAQ at `/faq`, readable without signing in.
- Automatic update: a tab that has been open since before a deploy saves what
  you typed and reloads itself onto the new build.
- The year picker offers the next two years, so you can plan a year that has no
  file yet.

### Changed

- New palette, and a dark theme that is not an afterthought. Every screen moved
  onto theme tokens.
- The sidebar collapses. The top bar is one centre line and carries only the
  year, the save state and refresh.
- Content fills the column instead of sitting in a fixed-width box.
- Calendar access is asked for the first time you use a calendar feature rather
  than at sign-in, so signing in needs only non-sensitive scopes.
- Dropdowns are drawn by the app rather than by the operating system.

### Fixed

- An item dated in another year was filed in the year you were looking at.
- The light theme was force-darkened by Chrome on a machine set to dark.
- Money and Sharing and Storage had no refresh on them.
