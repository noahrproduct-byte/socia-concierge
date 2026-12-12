# Video editing knowledge

SOCIA's knowledge system for its video editor, written one chapter at a time from Noah's curriculum
(`docs/plans/video-editing-curriculum/`). It records what a video editor is, how SOCIA's editor
actually works, and what has to be true for it to be good. It is documentation only: nothing in
this folder is loaded by the app, a prompt or a test.

## The five kinds of knowledge

Each chapter keeps five kinds of knowledge apart, because each has a different reader and a
different way of being checked.

| Kind | File | Reader | How it is checked |
| --- | --- | --- | --- |
| Engineering and architecture | `engineering.md` | Engineers changing the editor | Code review against it |
| Creative editing | `creative.md` | Anyone deciding what a cut should look and sound like | Watching the result |
| User experience principles | `ux-principles.md` | Anyone designing a screen or control | Browser checks with a beginner's eyes |
| Operational rules | `rules.md` | Later: SOCIA's production AI editor, loaded only when relevant | A loader can parse it; deterministic rules move into code |
| Validation and testing | `validation.md` | Engineers and QA | Tests and browser checks that pass or fail |

Each chapter also has three records of the work itself: `audit.md` (what the code does today, with
`path:line` references), `assessment.md` (the chapter's questions answered with SOCIA's own cases)
and `completion-report.md` (what was learned, verified and assumed, and what comes next).

## Why this shape

- One folder per chapter, so a chapter can be read, reviewed and replaced on its own.
- One file per kind, so engineering docs can guide development without carrying creative taste,
  and creative taste can be read without the code.
- Rules live in their own file with ids and tags, so a later chapter can load only the rules for
  the task at hand ("text", "captions", "AI edit") into the production editor, instead of loading
  everything.
- Validation lives in its own file, so each requirement is something a test or a browser check can
  pass or fail.

## Why not CLAUDE.md or a prompt

`CLAUDE.md` is read at the start of every Claude Code session and covers the whole product; editor
knowledge would crowd it and go stale there. A single large system prompt costs tokens on every call
and cannot be tested. The brief asks for the opposite: structured files, rules that can be loaded
when relevant, and deterministic constraints enforced in application code. Detailed, current
engineering facts already live in `docs/editor/` (`ARCHITECTURE.md`, `BUGS.md`, `THEMES.md`,
`CAPTION_MOTION.md`); these chapters link to them rather than repeat them.

## Chapters

| Chapter | Topic | Status |
| --- | --- | --- |
| 01 | [Fundamentals](chapter-01-fundamentals/) | Written (2026-11-29) |
| 02 | Media management | Not started |
| 03 | Timeline architecture | Not started |
| 04 | Editing operations | Not started |
| 05 | Composition | Not started |
| 06 | Typography | Not started |
| 07 | Audio | Not started |
| 08 | Rendering | Not started |
| 09 | Creative editing | Not started |
| 10 | AI intelligence | Not started |

## Adding a chapter

1. Make `chapter-NN-<topic>/` with the same five files: `engineering.md`, `creative.md`,
   `ux-principles.md`, `rules.md`, `validation.md`.
2. Add `audit.md`, `assessment.md` and `completion-report.md` for the chapter's own audit and
   questions.
3. Number rules `R<chapter>.<nn>` (Chapter 2 starts at `R2.01`) and keep the format in
   `chapter-01-fundamentals/rules.md`, so one loader reads every chapter.
4. Mark every code claim Verified or Assumed, with `path:line` and the commit it was read at.
5. Update the table above.
