---
name: shh
description: Quiet down chatty code comments. Reviews the comments in uncommitted changes, a commit, a range of commits, a branch, specific files, or a whole codebase, then deletes the ones that add nothing and shortens the rest, without touching code. Use when the user types /shh, says "shh", "too many comments", "comment-heavy", "you're too chatty in the code", "trim/clean up/tighten the comments", or complains about the comment-to-code ratio. Not for shortening prose, emails, docs or chat replies, and not for adding comments.
argument-hint: "[commit | range | branch | path | all] [--dry-run]"
---

# shh

Less is more. Cut comments down to what a competent developer couldn't get from reading the code. Change comments only, never code.

## 1. Pick the scope

| Asked for | Review |
|---|---|
| nothing | Uncommitted changes, including untracked files; if there are none, the last commit |
| a commit, range or branch | Comments those commits added or changed (a branch is compared with its merge base) |
| a path | Every comment in it |
| `all` / the whole codebase | Every comment in tracked source files |

- For commits, use the diff to find the comments, but edit the files as they are now. Skip any that have since gone. Older comments nearby are out of scope, even bad ones, unless the change made them wrong.
- Skip vendored, generated, minified and lock files, and database migrations that have already run.
- For more than about 30 files, first list the noisiest files with rough comment counts and ask where to start. Then work in batches by folder, so each diff stays reviewable.
- Without git, there is no undo. Say so and get a yes before editing.

## 2. Judge each comment

Ask: **if this vanished, would a future reader make a mistake or lose time?** If not, delete it. If so, keep only the part that prevents that.

Before deleting, check that the code beside the comment makes both the *what* and the *why* clear on its own. A good name (a test title included) usually covers only the what. If a comment is vague but the code still raises a question, such as why this rule exists or why loop 200 times, rewrite it to answer that, but only if the code or git history shows the answer. Never make up a reason: otherwise leave the comment and report it.

**Delete**
- Restating the code or the name (`// loop through users`, `/// Gets the name.` on `GetName`)
- Narrating the change: "now uses X instead of Y", "added for the new flow", "per your request". That belongs in the commit message.
- Step-by-step commentary, decorative banners, and section labels on short stretches of code
- The same explanation repeated in several places: keep it once per file, where it matters most. An explanation in another file doesn't count: the reader won't know to look there.

**Shorten**
- A paragraph with one useful fact becomes that fact, usually on one line
- Drop hedging, preamble, rejected alternatives and history, unless it stops someone re-trying a fix that fails

**Keep**
- Why, when it isn't obvious: workarounds, business rules, ordering or timing constraints, units, security notes, links and ticket numbers
- Anything a tool reads: lint, type and compiler directives, region markers, shebangs, encoding lines, conditional comments, template or build markers, SQL hints
- Comments that do real work in their language: PHP docblock annotations and WordPress plugin or theme headers, Go `//go:` directives and the C code above `import "C"`, Rust doc examples (they run as tests), Ruby magic comments
- Python docstrings that something reads at run time (CLI help, API docs, doctest). Judge the rest like doc comments, but never delete one that is a function's or class's only body: that breaks the file.
- Doc comments the project needs: check for doc generation or a lint rule (`GenerateDocumentationFile`, `.editorconfig`, ESLint or TypeDoc config). If nothing needs them, judge them like any other comment.
- License and copyright headers
- TODO, FIXME and HACK notes (tighten the wording, keep the owner and ticket)

**Report, don't fix** (this wins over Delete)
- Commented-out code: someone may be keeping it on purpose
- A comment that contradicts the code: either one could be the bug
- A vague comment whose reason you couldn't find

If you can't tell whether a comment matters, keep it. A spare comment costs a line; a lost warning can cost an afternoon.

```js
// Before
// We need to wait for the modal to finish its closing animation before we
// restore focus. Previously we restored focus immediately, but that caused
// Safari to scroll the page to the top. The animation takes 300ms.
setTimeout(restoreFocus, 300);

// After
// Wait out the 300ms close animation; focusing sooner makes Safari jump to the top.
setTimeout(restoreFocus, 300);
```

## 3. Edit

Edit the working tree directly; the diff is the review. If a file already has uncommitted changes, copy it to a temp folder first so your edits can be told apart.

With `--dry-run`, or if the user only asked for a review, change nothing: show before/after pairs for rewrites and a plain list of deletions.

Don't rename, reformat or fix code along the way, and preserve each file's encoding and line endings. Never commit unless asked.

## 4. Check

Read the diff of your own edits. Every changed line should be a comment or docstring, a trailing comment on otherwise identical code, or a blank line the removed comment left behind. Revert anything else.

## 5. Report

Keep it short, naturally:
- In-scope lines containing a comment, before → after, and files touched
- Anything from "Report, don't fix", with file and line
- Any cut the user might want back

For the rest of the session, hold new code to the same standard.
