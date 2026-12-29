# Privacy

lot-map is a mod for Claude Code, and an extension for pi and omp, that draws a map of the work in a pane beside the chat or above the editor. It runs inside those hosts on your computer. There is no lot-map service and no account: nothing the mod sees leaves your machine through it, and the one thing it serves, the drawing, goes to your own browser on `127.0.0.1`.

This page describes version 0.16.4. It changes only together with the code, and the [changelog](CHANGELOG.md) says when it did.

## What the mod is handed

Claude Code passes a mod that follows tool calls the whole input of every call: command lines, file paths, web addresses, the text written to files, the prompts of subagents. It also passes the text that your settings hooks add to a session or a message. Any of that can hold personal data, such as a name in a path or an address in a file.

The mod does not look for personal data and has no use for it. It takes a name for the row it draws and drops the rest:

- a file: the last two parts of its path;
- a web address: the host alone, without a login, password, path or query;
- a shell command or a monitor: the short description Claude wrote for it. With no description, the command's name if it is a command the mod knows by name (`git`, `make`, `curl` and the like) or one you named in `memoryCommands` or `commandStations`, and the word `shell` for any other. Never the command line;
- a search: the tool's name for `Grep` and `Glob`, the words `web search` for a web search and `loading tools` for a tool search, in the map's language, never the pattern or the query;
- a memory call: the tool's name and a record number or short identifier, never the text or the query;
- a subagent: the short description it was started with; with `subagentNames` on, its first 40 characters on that subagent's model steps as well;
- those descriptions are written by the model, and the mod shows them as written, up to 120 characters: it does not check what they say;
- a background task's report: that it ended and whether it failed; from the answer to a stop of one, the task's id alone;
- a model request, a compaction or a turn: that it failed, was refused or was interrupted, never the words of the error or of the answer;
- a hook's refusal: the name of the tool it stopped, and its first line only if you turn `hookReasons` on;
- context a hook added: that it was added, and record numbers only if you turn `hookRecords` on.

The mod asks for five things by itself, all environment variables, and only for the map in a terminal. `COLORFGBG`, with `terminalView` set to `picture` or `braille` and `theme` on `auto`: it holds the terminal's colour numbers, by which the map above the rows is painted light or dark. `TERM_PROGRAM` and `LC_TERMINAL`, with `terminalView` set to `picture`: they name the terminal program. In iTerm2, also one of `TERM_PROGRAM_VERSION` and `LC_TERMINAL_VERSION`: iTerm2's version, since before 3.7.8 the picture stays off, and from then on its frames load out of sight. The mod keeps the two answers for the session, light or dark and whether this is iTerm2 and one that shows the picture, and nothing else from them, and reads no other variable.

With `contextWindow` set to `compaction`, it also asks Claude Code how the context divides up, at a session's first model step and again after a compaction or a change of model. The answer names the memory files, MCP tools and skills in the context; the mod takes from it only the size of the auto-compact window, a number, and holds it in its own memory for the session, not in Claude Code's state.

With `keepClosed` on, it also asks Claude Code for the session's id, when a session starts, when a surface joins and when the map is turned off or on; and, when you type `/lot-map` with no word after it, for the list of its own open panes, to tell whether the map is on show. The id is kept only for a session you turn the map off in, as said below; of the list nothing is kept, and it names no pane of another plugin. It is also told when its pane is closed and by whom: you, the mod itself or an unload.

## What it keeps

- **During a session:** the rows of the map, which of them you opened to read whole, the counters under the stations and the last model step, in Claude Code's state for the session. With `contextCost` on, also a number of tokens on a row and a sum per station: how much the context grew, taken from the same figure as the ring's percentage. They are gone when the session ends.
- **Between sessions:** the name of the model last used in each folder, so that the map can show a change of model. It is one list in Claude Code's own store for the plugin, on your computer: a mark made from the folder's path beside the model's name, for the 200 folders used last, in the order they were used. The mark is sixteen hex digits, from which the path cannot be read back, though someone who guesses a path can make its mark and compare. Versions up to 0.16.3 stored a value of its own for each folder, without an end, and versions up to 0.15.2 stored it under the path itself, which usually contains your account name. At the start of a session the mod lists the keys of its own store, moves those values into the list, the newest first while there is room, and removes their keys, for every folder at once.
- **Between sessions, with `keepClosed` on:** the ids of the sessions you turned the map off in, by closing the pane or with `/lot-map off`, so that it stays closed when you come back. A session's id is the name Claude Code gives its transcript; nothing else of the session is kept. The list holds the 200 newest, in the same store, and a session turned on again leaves it.
- **Between sessions, from the VS Code pane:** how far you zoomed the map out and whether you hid it, a number and a yes or no, the same for every folder. They are in the same store and say nothing of what the map showed.
- **Your options** (language, colours, memory servers and the rest) are kept by Claude Code in your settings, as for any plugin.

To remove what it keeps, uninstall the plugin.

## In pi and omp

The same board is drawn above the editor by pi and omp. They hand the extension what Claude Code hands the mod, and it takes names from it by the same rules above, dropping the rest.

It writes no file. Its options come from `lot-map.json` in the host's agent folder, `~/.pi/agent` or `~/.omp/agent`, or from the path in `LOT_MAP_CONFIG`; you write that file, and the extension reads it at a session's start and on `/reload`. Apart from that file and the browser it starts for `/lot-map web`, the extension reads no files and runs no processes.

`/lot-map web` starts a server while a window asks it for frames: on `127.0.0.1`, at `webPort` or else a port the system picks, under a random path so another page cannot guess the address. It answers `GET` and `HEAD` only, refuses a request sent to any other name than this machine, and serves the page and the drawing, both made from rows already in memory; the page carries its own script and asks that server for the next frame, nothing else. To open it, the extension starts a browser already on the machine: an app window of Chromium or Edge when one is installed, the default browser otherwise, or the one named in the `browser` option. The server stops when the session ends.

## What the Claude mod does not do

- It makes no network requests and has no telemetry, analytics or crash reports.
- It reads no files and runs no processes.
- It calls no model and adds nothing to the conversation.
- With `terminalView` set to `picture`, in a terminal that shows pictures it paints the map's picture itself, from the same rows, and hands it to Claude Code to draw in the pane. The picture holds nothing the map does not show.
- With `terminalView` set to `braille`, it draws the map as cells of text, from the same rows. The cells hold the stations' names and counts, the name in the centre, the model's name and the context percentage, and no label of any row.
- It changes no tool call, result, prompt or context. It sees what your settings hooks decide about a call, hands that decision on as it was, and decides nothing about permissions itself.

The code that takes names from a call is `classify` in [`hooks/classify.ts`](hooks/classify.ts), which reads a shell line with [`hooks/shell.ts`](hooks/shell.ts) and cuts and cleans a label with [`hooks/label.ts`](hooks/label.ts); the hooks are in [`hooks/register.tsx`](hooks/register.tsx).

## Where the code comes from

Installed from this repository, the mod follows its `main` branch, so an update brings whatever is there. Read the diff before updating if that matters to you. Claude Code, the model and any catalogue you installed the mod from have their own terms, and this page does not speak for them.

## Questions

Open an issue: <https://github.com/alexeyw/lot-map/issues>.
