# Contributing

Thanks for wanting to help. lot-map is small and kept by one person in his own time, so a few rules keep it easy to review.

## Before you write code

- **A bug or a small fix:** open a pull request straight away.
- **Anything larger** (a new option, a new station, a new way to draw the map, more than about 200 lines): open an issue first and say what you have in mind. Two people have already built the same feature in parallel; an issue saves that.
- **A change to how the map looks:** attach a picture. How the map looks is the maintainer's call, and a picture is what he decides from. The pictures of [docs/options.md](docs/options.md) are painted by the mod's own code, and the check fails when one is behind the drawing: run `node scripts/option-pictures.mjs` (it needs ffmpeg) and commit what it changed.
- **A security problem:** not in an issue. See [SECURITY.md](SECURITY.md).

## What the mod must stay

These are not style. A change that breaks one of them will not be merged. [PRINCIPLES.md](PRINCIPLES.md) says the same at length, with the test or check that holds each one and what it measured.

- **It watches and changes nothing.** Every hook passes the event on as it came and returns what came back as it was: no input, result, prompt, context or permission decision is touched.
- **A label holds a name, never content.** No command line, query, file text, path beyond its last two parts, or address beyond its host. The list is in the [README](README.md#what-it-shows-and-what-it-keeps) and in [PRIVACY.md](PRIVACY.md); if your change makes the mod read or keep something new, say so in the pull request.
- **No network, no files, no processes.** The mod uses the engine's calls and nothing else.
- **A fault on the map never reaches the work.** Engine calls go through `quietly`, and what an event puts on the board goes through `later`, which the event does not wait for; a broken or a slow board must not stop a tool call or a turn.
- **What a user has today stays as it is.** A new option's default keeps the present behaviour.
- **The map stays calm.** Ten stations, one line of now, one line per row. New information goes into one of those or into an option, not into a new element.

## Running it

You need Claude Code. The tests are known to pass on 2.1.321, the version CI uses.

```bash
claude plugin validate .
```

```bash
claude plugin test .
```

```bash
node scripts/check-surface.mjs
```

None of them needs an account. The third holds the mod to the list of what it hooks and calls, [`scripts/surface.txt`](scripts/surface.txt); if your change adds an engine call or reads something new, it fails until you run it with `--write`, and the changed list is part of your pull request. It also refuses, whatever the list says, what [`scripts/outside.mjs`](scripts/outside.mjs) names: a `fetch` or an `eval`, an import from outside `hooks/` and `types/`, the engine under any name but `$`, a file Claude Code would load beside the mod. To see your change live, point Claude Code at your checkout:

```bash
claude --plugin-dir .
```

It takes the place of an installed lot-map for that session and starts with the default options. Afterwards you may find the engine's types in `.claude-plugin/types/` and a `tsconfig.json` beside them, for your editor; both are ignored by git.

The pi and omp extension has tests of its own, under Bun:

```bash
bun test pi
```

They end in `.spec.ts` on purpose: `claude plugin test` runs every `.test.ts` and `.test.tsx` in the folder, and allows a test to import only its sibling files and `claude-code`, while these import `bun:test`.

CI runs all three, and the pi tests, on every pull request. On your first one a maintainer has to approve the run, so it may wait a little. A second job, `latest`, runs them on the newest Claude Code: if it fails and `plugin` passes, the newer engine does something the tests did not expect, which is worth a line in your pull request and does not block it.

## A pull request

- **Open it against `next`, not `main`.** Installs follow `main`, so it changes only at a release; `next` collects what the next release will hold. Branch from `next` too.
- **One thing per pull request.** A fix and a feature are two.
- **A test for what you changed.** Tests here state behaviour in their names (`a password never reaches a label…`); add yours the same way, and for a bug, one that fails without the fix. Take `test` from `../tests/kit` and the rest from `claude-code/testing`: no event waits for the map, and that `test` lets the map's work end before your test looks at it.
- **Say what you checked and what you did not:** the commands, the Claude Code version, the system, and whether you saw it in the desktop app or a terminal.
- **Leave the version, `CHANGELOG.md` and the version line of `PRIVACY.md` alone.** They are written at release, and the changelog credits you by your GitHub login.
- **Code written with an AI assistant is welcome**; most of this repository is. You answer for it all the same: read the diff and run the tests before you send it.

## A new language

Like [#20](https://github.com/alexeyw/lot-map/pull/20) and [#31](https://github.com/alexeyw/lot-map/pull/31):

1. one more table in `hooks/text.ts`, with every key the English one has;
2. one more value of `language` in `.claude-plugin/plugin.json`;
3. the `language` row of the README's options;
4. the two language tests in `hooks/lot-map.test.tsx`: the `LANGUAGES` list and the pane's row.

Please translate a language you speak.

## Where things are

| File | What is in it |
| --- | --- |
| `hooks/classify.ts` | what a call is called and where it lands (`classify`) |
| `hooks/shell.ts` | a shell line read for its name and its station: Bash and PowerShell, wrappers, here-documents, pipes (`classifyShell`) |
| `hooks/label.ts` | the small tools of a label: `cut`, `clean`, an address's host, and how a time, a count of tokens and a model's name are written |
| `hooks/setup.ts` | the stations and the options made ready to use |
| `hooks/palette.ts` | the colours |
| `hooks/draw.ts` | the drawing (`drawMap`) |
| `hooks/feed.ts` | the rows under the map |
| `hooks/map.ts` | hands `classify`, `setup`, `palette`, `draw` and `feed` on under their old address |
| `hooks/register.tsx` | the hooks: what the mod listens to |
| `hooks/board.ts` | the board the map is drawn from, and every write to it |
| `hooks/models.ts` | the last model of each folder, kept between sessions |
| `hooks/pane.tsx` | the pane, drawn from the board |
| `hooks/cost.ts` | the sums of `contextCost` |
| `hooks/text.ts` | the words, one table per language |
| `hooks/closed.ts` | `keepClosed`: the sessions the map is turned off in |
| `hooks/terminal.tsx` | the map above the rows in a terminal (`terminalView`), and the loop of frames that keeps it moving |
| `hooks/scene.ts` | the drawing read back: its shapes, and where each animation stands at a moment |
| `hooks/raster.ts` | that drawing painted to pixels |
| `hooks/png.ts` | a painted frame packed as a PNG |
| `hooks/font.ts` | the letters of the picture, made by `scripts/font.mjs`; not edited by hand |
| `hooks/braille.ts` | the braille map, for a terminal that shows no pictures |
| `hooks/lot-map.test.tsx` | the tests |
| `hooks/principles.test.tsx` | what [PRINCIPLES.md](PRINCIPLES.md) promises, held by tests |
| `hooks/context.test.tsx` | the tests of `contextCost` and of the context ring |
| `hooks/terminal.test.tsx`, `hooks/braille.test.tsx` | the tests of the two terminal maps |
| `tests/kit.ts` | the `test` the tests use, which waits for the map's work |
| `scripts/check-surface.mjs`, `scripts/outside.mjs` | what the mod may hook, call and name |
| `types/index.d.ts` | the board's shape |
| `.claude-plugin/plugin.json` | the manifest and the options |

## Licence

By contributing you agree that your work is published under the repository's [licence](LICENSE). The pull request form asks you to confirm that the change is yours to give, and to name the source and the licence of anything in it that you copied or adapted.
