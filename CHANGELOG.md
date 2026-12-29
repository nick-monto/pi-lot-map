# Changelog

What changed in each version of lot-map, newest first. To get a new version, see [Updating](README.md#updating).

## Unreleased

- A pi extension and an omp plugin: the same board drawn above the editor, in cells and the terminal's own theme. Ten stations with counts and fault marks, a dot on every call still flying, a centre with the context percentage, the core name and the model, a tally, and the newest rows. `/lot-map` opens or closes it and takes `on`, `off`, `map`, `feed`, `auto` or `web`; neither view opens by itself.
- pi and omp tools are classified on the same stations: `read`/`write`/`edit`/`grep`/`find`/`lsp` on Files, `bash` by its command as before, web and browser tools, `task`/`wait` on Agents, and `retain`/`recall`/`reflect`/`memory_edit` on Memory.
- omp subagents are read from the task frames: a row on Agents, their own tool calls leaving from that station, and the row closing when the agent ends. A bash call sent to the background keeps its row open until the job reports back, and a tool waiting on approval lights Hooks. `subagentNames` keeps two subagents' calls out of one folded row, as it does in Claude Code.
- `contextCost` in pi and omp: a row says about how many tokens the context grew by with its call's answer, and the browser window adds each station's sum. The figure is the engine's own context meter, so it holds whatever the provider: the tokens a response was sent over when the endpoint reports them, and the engine's estimate when it does not. One turn's growth is on the calls that turn was sent with, shared by up to three and marked `~`.
- `/lot-map web` serves the pane's own SVG drawing to a browser window from `127.0.0.1`, under a random token path; a Chromium or Edge app window opens when one is installed, and nothing opens a window until asked. `webPort` and `browser` settings. The window is named after the session: `<name> [<session id>]`, the folder's name in place of the session name when it has none, and the tail of the id so two windows in one project are told apart; the name is read when the window loads, so a rename shows on the next `/lot-map web`.
- Settings for the port live in `lot-map.json` under the host's agent folder; the Claude mod's options and files are unchanged.

## 0.16.4 (2026-12-29)

The map's flicker in iTerm2, and what was left of the outside audit of 0.16.1: four findings and the rest of a fifth. None put content into a label. One could have held a tool call back, had Claude Code itself stopped answering the mod. Three things you may notice are marked **Changed**.

- **Changed**, and fixed: with `terminalView: picture` in iTerm2 the map went blank again and again while it moved. From 2.1.352 on Claude Code may send pictures to iTerm2 3.7.9 and later another way than before, each frame in the place of the one on show, and iTerm2 3.7.10 shows nothing there while a frame loads. The next frame now loads out of sight, below the edge of the map, and then the two change places. In an iTerm2 3.7.10 window on Claude Code 2.1.352 the map had gone blank 30 times in 15 seconds, and did not once in 17 with the fix. A frame takes two drawings of the pane for it, so in iTerm2 a `frameRate` above 5 now gives about 5; at 15 it gave about 9. Other terminals are drawn as before. Reported by castigator, whose map was blank most of the time, far longer than was seen here; why is not known, and whether the fix holds there is not known yet. Not looked at: a Claude Code newer than 2.1.352, and iTerm2 over ssh or in tmux. (#189, #197)
- Fixed: a tool call waited for the map. The mod put a call on the map before it let the call run, and for that it asked Claude Code and waited for the answer. Had the answer never come, every call would have begun 10 to 20 seconds late, against [principle 4](PRINCIPLES.md#4-a-fault-on-the-map-never-reaches-the-work). It takes a fault in Claude Code itself: the auditor made one in the test kit, and nothing a call carries brings it about. Now no event waits for the map. What it puts there goes into a queue and the event goes on at once; if an answer never comes, the map alone stands still for a while. A tool begins 0.63 to 0.70 ms after its call, where it was 0.99 to 1.11, and its answer comes back after 1.86 to 2.00 ms, where it was 1.53 to 1.70. (#196)
- Fixed: a task's notification pasted into a message, out of a log for one, could close the row of that task while it still ran. The mod remembered such a paste only until the next message was sent, and a message sent while Claude works waits for its turn. It now remembers the newest 16, by the task's id and status and none of their text. (#196)
- **Changed**, and fixed: more commands that reach the network, shown on Shell before, are on Network. Package managers: `gem`, `bundle`, `composer`, `dotnet`, `pod`, `flutter`, `dart`, `apk`, `dnf`, `yum`, `pacman`, `rustup` and `nvm` where they install or update, `cargo add` and `go mod tidy`. Git: `lfs pull`, `submodule add`, `remote prune`, `remote show origin`, `archive --remote`. Programs such as `socat`, `rclone`, `gsutil`, `glab`, `vercel`, `wrangler` and `ansible-playbook`. A database client, `psql` or `redis-cli` for one, when the line names a host or an address. And a command behind `flock`, `setsid`, `strace`, `busybox`, `parallel`, `su -c`, `coproc`, `poetry run`, `pipenv run`, `bundle exec` or `uv run`: `poetry run curl https://x.io` is Network and `poetry run pytest` is Shell. (#196)
- **Changed**: the model last used in a folder is remembered for the 200 folders used last. There was a value for every folder, without an end, and the mod went through all of them at each start. Now it is one list. At the start of a session the values of earlier versions are moved into it, the newest first while there is room, and removed; a folder that found none starts as a new one does. [PRIVACY.md](PRIVACY.md) says what the list holds, and it is nothing the mod did not keep before. (#196)
- Inside: `node scripts/check-surface.mjs` could be got round, against what PRINCIPLES.md said of it. The auditor found three ways to reach the network that it let pass: `fetch.call(…)`, a `.js` file in `hooks/`, and a file outside `hooks/` brought in by an import. The mod does none of this, and the check is there for pull requests. It now reads the mod's own files by the rules in `scripts/outside.mjs`, which are first tried on thirty ways round them at every run. Code that hides what it does on purpose is still for whoever reads the pull request. A test takes `test` from `tests/kit`, which lets the map's work end before the test looks; [CONTRIBUTING.md](CONTRIBUTING.md) says so. (#196)
- With this each of the audit's thirteen findings is closed, but for three things. In PowerShell `Get-Content (make x)` and `Get-ChildItem | ForEach-Object { make $_ }` are still Files. A compaction that a hook or another mod stops is still shown as done. And `docker run`, `docker build` and `uv run x.py` stay Shell on purpose: they mostly run what is here already. Told to fetch, as with `--pull always` or `--with`, they are Network.

## 0.16.3 (2026-12-23)

Seven more of the thirteen findings of the outside audit of 0.16.1, an eighth in part, and the faults found beside them. None put content into a label or changed a call: the map and the list said less than what happened, or said it wrong. Two things you may notice are marked **Changed**.

- Fixed: a call that Claude waits for lost its row once 80 newer ones had come, as a long subagent makes them. The list could then say `Nothing is running.` while the call ran, and if the call failed, no mark came on its station. A running row now stays until its call ends, up to 40 of them beside the 80 newest rows; before, only a background task's row did. (#192)
- Fixed: after a turn that long, the answer's row had no length, and neither had the answer to a turn that a background task's notification began. The length now comes from Claude Code. (#192)
- Fixed: with `contextCost`, a call whose row had gone gave its share of the step to the calls beside it, or the share was lost. A step is now divided by the calls it answered. (#192)
- **Changed**, and fixed: what failed was shown as done. A model request that failed, one the model refused and a compaction that failed now leave their mark on Model. A turn that ended so says `turn failed` or `the model refused` in place of `answer ready`, in all nine languages, and a background subagent that ended so is marked on Agents. What you interrupt yourself is not counted, as before. A compaction that a hook or another mod stops is still shown as done. (#192)
- Fixed: commands that reach the network and were shown on Files or Shell. In a line handed to `bash -c`, `eval` or `env -S` as a word of several parts, which an apostrophe inside it makes: `bash -c 'grep '\''a b'\'' f; curl https://x.io'`. After a `#` or a `<<` inside `${…}` or the index of an array: `cat ${X/ #/}; curl https://x.io`. Behind a redirection to `/dev/tcp/…` or `/dev/udp/…`, where bash opens the connection itself. And under the other names of commands that were on Network already: `npm show`, `npm info`, `npm up`, `pnpm up`, `uv pip sync`, and `docker-compose pull` and `podman pull` for `docker pull`. (#193)
- **Changed**, and fixed: a command run for the words of another, in `$(…)`, in backticks or in `<(…)`, counts for Files too. `cat $(make)` was Files and is now Shell; `cat $(ls)` stays Files. A line with `$(git rev-parse --show-toplevel)` or `$(date)` among its files is therefore on Shell. (#193)
- Not closed: in PowerShell only `$(…)` is read so, and `Get-Content (make x)` and `Get-ChildItem | ForEach-Object { make $_ }` are still Files. Of the audit, four findings are left that it calls low, and the rarer commands that reach the network; `docker run`, `docker build` and `uv run` stay Shell, though each may fetch what it needs.

## 0.16.2 (2026-12-23)

The first finding closed of an outside audit of 0.16.1. It is a vulnerability by [SECURITY.md](SECURITY.md), a label that held content, so it comes alone and first; the rest of the audit follows.

- **Changed**, and fixed: a piece of a login or a password in a web address could be shown as its host, if it held both an `@` and one of `/`, `?`, `#` or a backslash, written as they are and not encoded. An address with an `@` past its first `/` can be read two ways, and now shows its scheme alone unless what stands before that `/` can only be a host: a name with a dot and with no `:` and no `@`, or an IPv6 address. So `https://example.com/users/@name` shows `example.com` as before, while `https://localhost/users/@name` and `https://user:word@example.com/users/@name` showed their host and now show `https`. One case is left, since nothing tells it from a host: a login with a dot in it and a `/` after the dot. Found by an outside auditor. (#190)

## 0.16.1 (2026-12-20)

- Fixed: in a terminal, under the braille map or the picture (`terminalView`), the list could be taller than the pane had room for. The map takes its height from the pane, and the list under it was drawn whole, up to 16 rows, which under the braille map fits only from 39 rows of pane. The list now folds to the rows left under the map, and a call still running keeps the last row, as it does at 16. With no map the list keeps its 16 rows. Reported by mattt720, with the arithmetic. What he saw in Windows Terminal, the top of the map out of sight, was not reproduced: in kitty on macOS, on Claude Code 2.1.330 and 2.1.340, the pane shows its top and cuts the older rows. The picture view was looked at in tests only. (#184, #185)
- PRINCIPLES.md: from Claude Code 2.1.339 on, Claude Code runs the mod's code several times slower than 2.1.337 and earlier did, and the mod's own code is the same. On one machine a frame of the terminal picture took 11.7 ms on 2.1.337 and 78.0 ms on 2.1.339, and in a session in kitty the picture cost about four times the processor time; the braille map's frame stays under a millisecond. Why is not known. With `terminalView: picture` on a slow machine the map may move less evenly than before; `frameRate` under 5 lowers what it costs. The budgets of two timing tests went up with it, a frame's from 100 ms to 400 ms and a line of brackets' from 20 ms to 60 ms. (#187)

## 0.16.0 (2026-12-07)

- New option `frameRate`: the most frames a second the terminal picture (`terminalView: picture`) is painted at while the map moves, a whole number from 1 to 30. The default is 5, the pace the picture had, and with it nothing changes. Under 5 the picture is painted less often. Above 5 the mod no longer holds what it sends under 450 KB a second, since that alone would keep the picture at five: a terminal may then stop showing the picture until the map stands still, as kitty 0.50 did on macOS, and the frames take more of a processor core. If the map goes away while it moves, lower the number. Not looked at in a real terminal at any rate above 5, and no terminal has been measured on Linux or Windows. The braille map and the desktop app keep their own pace. See [In a terminal](README.md#in-a-terminal). Asked for by whiteraven81. (#180, #181)

## 0.15.3 (2026-12-06)

What 0.15.1 left open from the outside audit of 0.15.0. Each of the three is closed or answered here, and one thing you may notice is marked **Changed**.

- **Changed**: the name of the model last used in a folder is kept under a mark made from the folder's path, sixteen hex digits, and no longer under the path itself, which usually holds your account name. At the start of a session the mod moves what an earlier version kept to these marks and removes the keys with paths, for every folder at once. For this it makes two engine calls it did not make before, both on its own store: it lists the store's keys and removes one. `scripts/surface.txt` lists them, and [PRIVACY.md](PRIVACY.md) says what the mark is: not a secret, since someone who guesses a path can make its mark and compare. (#176)
- Fixed: two rows made at the same moment could, by chance, get the same id. An id now carries a count. (#176)
- Not a fault, by measurement: in a terminal, a drawing that comes too soon gives the frame of the drawing before it, which the audit read as a step back in the animation. Measured on Claude Code 2.1.330 in a pseudo-terminal answering as kitty: given that frame the engine sends nothing and the frame on show stays; given the loop's own last frame, as the audit proposed, it sends that frame a second time, against the budget that keeps the picture on show in kitty. The code stands, with the measurement in a comment. Not measured: a real kitty window, and iTerm2's own inline images. (#176)
- Inside: `hooks/classify.ts`, 1,212 lines, is three files. `hooks/shell.ts` reads a shell line, `hooks/label.ts` holds the small tools a label is made with, and `hooks/classify.ts` keeps `classify`. No line of code changed. The test file `hooks/lot-map.test.tsx` is not split. (#177)

## 0.15.2 (2026-12-05)

- Brazilian Portuguese labels: `language` takes `pt-BR`. `pt` stays European Portuguese, as it was. Suggested and written by pedrokalel. (#172, #173)

## 0.15.1 (2026-12-05)

What an outside audit of 0.15.0 found: fifteen findings. Eleven are closed here and two in part; what is left is named at the end. The first entry is a vulnerability by [SECURITY.md](SECURITY.md): a label that held content. Four things you may notice are marked **Changed**.

- **Changed**, and fixed: a web address could show a piece of its path or its query as its host. `https://example.com:/users/@hunter2` was labelled `hunter2`, `https://user:p?a=1@host.example/?email=alice@secret.internal` was `secret.internal`, and so was `mailto:alice@secret.internal`. An address of the shape `name:word/…@…` can be read two ways, as a host with a port and an `@` in its path or as a login and a password with a `/` in it, and now shows its scheme alone; `https://user:pa/ss@host.com/x` showed `host.com` and now shows `https`. An address with no host at all (`mailto:`, `data:`, `javascript:`, `about:`) shows its scheme. (#167)
- Fixed: a command named like a word every object carries was not read as a command. `toString ls` was Files, and a line of seven `toString` and a `curl` left no row at all: reading it failed, and the failure was caught where the row is made. The same names as a colour in `colors` wrote a key of their own. The reader of the mod's own drawing, for the terminal picture, had the same fault for a tag of such a name; the mod draws no such tag. (#168)
- Fixed: commands that reach the network and were shown on Shell: behind a shell's `-c` in a group of flags or after `-o` (`bash -ce`, `bash -o pipefail -c`, `sh -c --`), in `env -S` with quotes inside its word, with the text written onto the flag (`cmd /c"…"`, `pwsh -Command:'…'`), with a command's own flags before its subcommand (`apt-get -y install`, `npm --prefix app install`, `terraform -chdir=prod apply`), behind `python3 -u -m pip` and `python3 -mpip`, and behind xargs' long flags. (#169)
- **Changed**, and fixed: three faults in reading a here-document. A shift in `$(( ))` that ran over lines was taken for a mark, and a `curl` on the lines after it was not seen. With the lines before a here-document filling what is read to the last character, its text was not looked at and the line could land on Files. And the text of a bare mark was held to its end, whatever its length: it is now held up to 8,000 characters, and a longer one is shown at Shell, where a `curl` far into it put the line on Network before. (#169)
- Fixed: with `keepClosed`, the line that says the map is off for the session was shown also when the list could not be written; a session's id that is no id could be written into the list; and a surface that joined right after a close could open the map again before the close was kept. (#169)
- **Changed**: a monitor with no description is named as a shell command is, by its command's name if that is known or the word `shell`, as this page's neighbours [README](README.md#what-it-shows-and-what-it-keeps) and [PRIVACY.md](PRIVACY.md) already said. It was labelled `Monitor`. (#169)
- **Changed**: a prompt that says nothing of where it comes from is read as a message: a task's notification pasted into it closes no task. (#169)
- Fixed: with `contextWindow: compaction`, a reading of the window that failed is asked again at the next step; it left the ring on the model's own window until the model changed or the context was compacted. (#169)
- Fixed: on a PowerShell line a command named in `commandStations`, `memoryCommands` or `memorySubcommands` is found in any case; a time or a count that is no number no longer reads `NaN h NaN min` or `NaNM`; the model's name is kept between sessions cleaned, as it is drawn. (#169)
- Inside: `node scripts/check-surface.mjs` reads folders under `hooks/`, passes over comments, and refuses a file of the mod that imports anything but the mod's own files and the engine's types. `CONTRIBUTING.md` lists every file. (#169)
- Not closed: while an animation runs, a drawing that comes too soon may show the frame before the last one for a moment in a terminal; the folder's path stands in the key the last model is kept under, as [PRIVACY.md](PRIVACY.md) says; `hooks/classify.ts` is one long file.

## 0.15.0 (2026-12-01)

- New option `keepClosed`: with `true`, a pane you close by hand stays closed for that session, also when you come back to it, in a new window and after a restart, until you type `/lot-map`. With it on, `/lot-map` alone turns the map off where it is on show and on anywhere else, `/lot-map on` and `/lot-map off` say which, and closing the pane shows a line that says how to get the map back. For this the mod hooks the close of its own pane, makes four engine calls it did not make before (the session's id, the list of panes, a close and a toast) and keeps, between sessions, the ids of the 200 newest sessions the map was turned off in, and nothing else of them; [PRIVACY.md](PRIVACY.md) names what it asks for and keeps, and `scripts/surface.txt` lists the hook and the calls. `false`, as before, stays the default, and with it none of this is reached. Suggested and contributed by coryjcombs. (#159, #160)
- Inside: `node scripts/check-surface.mjs` passes on a checkout with CRLF line endings, as Git's `core.autocrlf` makes on Windows; it failed there on an unchanged tree. Reported by coryjcombs. (#164)

## 0.14.2 (2026-11-28)

- Fixed: a background task that Claude stopped kept its row until the session ended: the list said it ran, its station stayed lit and the line of what runs now counted it. A task stopped with `TaskStop` sends no notification, and a notification was all that closed a row. The row now closes on the answer to the stop, as ended and not as a fault. From that answer the mod takes the task's id and nothing else; [PRIVACY.md](PRIVACY.md) names it. (#161)
## 0.14.1 (2026-11-22)

What an outside audit of 0.14.0 found: six findings, all closed here, with the lines found beside them. None put content into a label or changed a call: five showed a command that reaches the network on Files or Shell. One thing you may notice is marked **Changed**.

- **Changed**: a command that runs a package by its name is on Network: `npx`, `bunx`, `npm exec`, `bun x`, `uvx`, `uv tool run`, `go run` with a version, `deno run` with an address. Before, `npx` counted only with `-y` and the others were Shell. Such a command fetches the package when it is not there, and the line does not say whether it is, so `npx tsc` lights Network with `tsc` installed too. `npx --no-install`, `go run ./cmd` and `deno run a.ts` stay Shell. (#156)
- Fixed: in the text of a here-document with a bare mark, a bracket inside quotes ended the `$( )`, and what stood after it was not read: `$(printf ')'; curl https://x.io)` was Files. Nor was a `$( )` read past its first line when it ran over several. (#156)
- Fixed: `env -S 'curl x'` was Shell. The word handed to `-S` or `--split-string` is read as the command it runs. (#156)
- Fixed: a line handed over as a text to PowerShell or to cmd was not read: `iex 'irm https://x.io'`, `pwsh -Command "…"` and `cmd /c curl x` were Shell, from the PowerShell tool and from Bash. A line built while it runs, such as `iex $line`, is not known and stays Shell. (#156)
- Fixed: Claude Code fetching a plugin, a marketplace or itself was Shell: `claude plugin marketplace update`, `plugin install`, `plugin update`, `claude update`. (#156)
- Fixed: to tell a notification pasted from a log from a real one, the mod held the whole text of your last message in memory until the turn began. It was in no state and no store and left the session nowhere, but [PRIVACY.md](PRIVACY.md) did not name it. It now holds the task's id and status in its place, which the map keeps already. (#156)

## 0.14.0 (2026-11-22)

What two reviews of 0.13.2 found, one from outside and one of the project's own: fourteen findings, all closed here. The first entry is a vulnerability by [SECURITY.md](SECURITY.md): a label that held content. Two things you may notice are marked **Changed**.

- **Changed**, and fixed: with no description, a shell line's label could be a word of its content. `N=$(grep hunter2 notes.txt | wc -l)` was labelled `hunter2`; so was the text of a here-document whose mark is `END-MSG`, `"END MSG"` or `1`, and of a PowerShell here-string with an apostrophe in it. Each earlier fix closed the form that was reported, so the rule is another now: the label is the command's name only if it is a command the mod knows by name (`git`, `make`, `curl` and the like) or one you named in `memoryCommands` or `commandStations`, and the word `shell` for anything else. A program of your own or a script, run with no description, is therefore labelled `shell` and no longer by its name. A line with a description is not touched. (#149)
- Fixed: an address with one slash after `https:`, or none, showed a part of its path: `https:/example.com/users/@hunter2` was labelled `hunter2`. (#149)
- **Changed**: with `memoryCommands` set, a line that runs a memory command and another command that reaches the network goes to Network, as it already did for `commandStations`. `recall search x; curl https://x.io` was Memory. (#152)
- Fixed: commands that reach the network and were shown on Files or Shell. A `#` after an escaped space or right after a closed `$( )` was taken for a comment; backticks inside backticks were not followed; a here-document's mark that is not shaped like a name (`EOF-1`, `E"O"F`) hid every line after it; a comment after `;`, a line joined by a backslash and a shift in `$[ ]` or in a quoted `$(( ))` misled the search for marks; a function's body was not read; `env --unset` and the long flags of `sudo`, `timeout` and `nice` were not known to take a word; an assignment after `if`, `{`, `!` or `do` stood for the command. A line longer than the 8,000 characters read is no longer shown as Files. (#150)
- Fixed: a PowerShell script block was not read: `gci | % { irm https://x.io }` was Files. (#150)
- Fixed: a here-document in backticks hid the lines after it when the backticks closed on its own line; and the text of a here-document with a bare mark, `<<EOF` and not `<<'EOF'`, was not read for what the shell runs in it: `cat > .env <<EOF` with `TOKEN=$(curl …)` was Files. (#153)
- Fixed: the board grew without end when a tool that is not Claude Code's answered with a field named `backgroundTaskId`: each call left a row that nothing closes, and the word from that field was kept in the session's state. Only the tools that start background work are read for a task now, and the board keeps the newest forty tasks still going. (#151)
- Fixed: a line of nothing but brackets, 7,800 characters, took 60 ms to read on the machine it was measured on; under 5 ms now. (#151)
- Fixed: the terminal picture's budget of 450 KB a second held the loop's frames only. Each drawing of the pane sent a frame past it, so a burst of calls could make the picture go away in kitty again. A drawing that comes too soon keeps the frame on show, and the loop sends the new one when it may. (#153)

## 0.13.2 (2026-11-22)

Fixes only. The first two come from a second outside review, of 0.13.1.

- Fixed: the text of a commit message was read as commands, since 0.13.0. Claude Code writes a commit as `git commit -m "$(cat <<'EOF' … EOF)"`, and a here-document inside `"$( )"` or backticks was not taken for one: a message with `(curl timeout)`, with `` `wget` `` or with a line beginning with `curl` lit Network. No label held the message. (#146)
- Fixed: `>|` was cut as a pipe, so with no description `>|SECRET make` was labelled `SECRET`, the file's name, and not `make`. It is a redirection now. (#146)
- Fixed: a call still running left the map once forty more calls had begun, while its row still said it ran: a background task's station went to rest, and the core with it. Both maps and the terminal picture now keep every running call. (#144)
- Fixed: in kitty the terminal picture went away now and then while the map moved. It is how much is sent in a second that counts: above some 530 to 630 KB a second kitty 0.50 stops showing the picture, and the picture sent about 660. It is now 460 by 430 pixels, two thirds of the size it was and less sharp, in every terminal, and a frame waits long enough for no second to send more than 450 KB. [PRINCIPLES.md](PRINCIPLES.md) has the eight measurements. (#145, #110)
- [SECURITY.md](SECURITY.md) counts a tool call held back as a vulnerability: the mod names a call before the call runs. (#146)

## 0.13.1 (2026-11-21)

- Vietnamese labels: `language` takes `vi`. The terminal picture's fonts get the two letters its station names need, `ạ` and `ỹ`, and the braille map lets through the letters Vietnamese writes with. Contributed by dung997tb. (#141)

## 0.13.0 (2026-11-21)

All but the new option come from a security review of 0.12.1. The first is a vulnerability by [SECURITY.md](SECURITY.md): a label that held content.

- Fixed: when Claude wrote no description for a shell line, the label was the first word of its first command, and that word could be a value. In PowerShell `$token = "ghp_…"; Invoke-RestMethod …` was labelled `ghp_…`, and `$env:KEY="…"`, `$h = @{…}` and a JSON body did the same; in the shell `<<<"…" gh auth login` and `TOKEN[0]=… ./deploy.sh` did. A command now begins past the assignments and the redirections before it, in PowerShell what is kept in a variable is the command only when it is a bare name, and a label that is not shaped like a name is the word `shell`. A line with a description was never touched by this. (#135)
- Fixed: an address with a backslash was shown with the wrong host. `https://attacker.example\@github.com/x` read `github.com`, while a browser goes to `attacker.example`; the label is `attacker.example` now. (#135)
- Fixed: a short command line could hold its tool call for seconds. A `find` with one `-exec` inside another and no `\;` between them was read twice as long with each one more: nineteen deep, 250 characters, held the call for six seconds. Each `-exec` is read once now, and one line follows at most 256 commands run by other commands; a line with more is read no further and shown at Shell. Nineteen deep takes about a millisecond. (#136)
- Fixed: a `<<` inside quotes or a comment hid the lines after it, so `grep -n "std::cout << value" src/main.cpp` with `curl` on the next line was Files; it is Network. And a line of many `<<` cost the square of its length: 8,000 characters took half a second and 48,000 six; both take 8 ms. Here-documents are found in one pass now, outside quotes and comments. `bash -s 2>&1 <<EOF` is read as a shell with no script, so what it runs is seen. (#137)
- New option `commandStations`: put a shell command on a station of your choice, each as `command=station`, with the stations `serverStations` takes. A name counts as it does in `memoryCommands` and is found wherever a command is, behind `sudo`, in `bash -c`, in a container. The command stays where you put it whatever its own name says; another command on the line that reaches the network still takes the line to Network; Memory wins when a command is in both. None is set by default. Contributed by lizhuojunx86. (#103, #111)
- A label loses every character that takes no room and changes how the rest reads: the zero-width space, the soft hyphen, U+061C and the separators of lines and paragraphs went through before. The zero-width joiner and non-joiner stay, for emoji of several parts and the scripts written with them. A label is cut by whole characters, so no cut leaves half an emoji. The core's name and the model's name are cleaned the same way. (#138)
- Fixed: a message that began like a background task's notification, pasted from a log, was taken for one: it got no row, and the task named in it was closed. (#138)
- PRINCIPLES.md: the limit on followed commands and what a nested line and a line of here-document marks cost, beside the other costs of reading a line. (#136, #137)
- Inside: the test of principle 2 reads shell lines with no description; a test of principle 4 holds the time a nested line keeps its call; the test of a long line's cost takes the middle of five readings. (#135, #136, #138)

## 0.12.1 (2026-11-20)

- Fixed: a `case` was not read by its branches. The `|` of a pattern cut it in two, so `case x in a|b) ls;; *) cat f;; esac` got the label `b)` at the Shell station, and a command on the line of the `case` itself was not read at all. A pattern is now read to its bracket and is no command, and what each branch runs is: that line is `ls` at Files. A network command in a branch shows as Network, as before. (#132)
- Fixed: a line that begins with a word of the shell which only sets something went to Shell: `local x=1; ls`, `unset X; ls`, `pushd d; ls; popd`. `local`, `declare`, `typeset`, `readonly`, `unset`, `shopt`, `umask`, `pushd`, `popd` and `wait` now say nothing either way, as `export` and `cd` did, so these are Files. `source`, `.`, `eval`, `trap` and `alias` stay Shell's. (#130)
- The six on-off options are read one way: `true`, `false`, or either word as a string, as a settings file written by hand may hold it; anything else keeps the default. Before, `guardedHooks` took the string `'false'`, `openAtStart` did not, and `hookRecords`, `hookReasons`, `subagentNames` and `contextCost` took no string. Set through `claude plugin configure` nothing changes. (#130)
- README: the title is Lot Map for Claude Code, and it links a [page that plays the map in the browser](https://alexeyw.github.io/lot-map/) on the mod's own code. (#129)
- Inside: the check holds the seven stills of [docs/options.md](docs/options.md) against what the mod paints now, pixel by pixel, so a change to the drawing that leaves a picture behind fails; `background-transparent.png` is painted again for it, laid over its colour by the script and not by ffmpeg; the tests name `console`, and the validator's seven warnings are gone. (#130, #131)

## 0.12.0 (2026-11-19)

- New option `openAtStart`: with `false` the pane stays closed when a session starts and opens on `/lot-map` alone. The map is kept from the session's first call all the same, so it is whole when it is opened. `true`, as before, stays the default. Suggested by Thombutter. (#116, #117)
- The terminal picture is back in iTerm2, from iTerm2 3.7.8 on. iTerm2 3.7.7 kept every picture it was sent, so since 0.9.0 the mod drew none there; iTerm2 fixed that on its side. Measured in 3.7.8: 1466 frames in four and a half minutes left its memory between 327 and 351 MB. An earlier iTerm2, or one that does not give its version, keeps the rows and a line that says why. For this the mod reads `TERM_PROGRAM_VERSION` or `LC_TERMINAL_VERSION`, which PRIVACY.md names. Confirmed over a day of use by castigator. (#81, #118)
- A time of an hour or more reads in hours and minutes: `1 h 5 min` where it read `65 min 0 s`, and `24 h 0 min` for a task that ran a day. Under an hour nothing changes. (#121)
- Fixed: the list of a bash array was read as a command, so `arr=(a b c); ls` got the label `b` at the Shell station. The list is now read to its closing bracket and is no part of the command; a command run inside it, or kept in it to be run later, still shows as Network. (#124)
- A new page, [docs/options.md](docs/options.md), shows the options that change what you see with a picture of each value, and `motion` as two GIFs. `scripts/option-pictures.mjs` paints the map's pictures with the mod's own code. (#126)
- PRINCIPLES.md: what `contextWindow` set to `compaction` costs (15 ms at a session's first step with 34k tokens in the context; a long session is not measured), that with `guardedHooks` off the window is read again only on a change of model, and that the terminal picture's share of a processor core is the measuring machine's. (#122)
- Inside: the surface check lists what each engine call is given first, so a call that asks for more than it did changes `scripts/surface.txt` (the `breakdown` of `contextWindow` had not), it reads every file of `hooks/`, and it runs under `TERM=linux`; two more tests of the principles; `hooks/raster.ts` is three files, `scene.ts`, `raster.ts` and `png.ts`; three more tests have the time they take on a slow runner. (#119, #120, #123, #125)

## 0.11.0 (2026-11-19)

- New option `contextWindow`: with `compaction` the ring and its percentage measure the context against the auto-compact window, such as one set with `autoCompactWindow`, where it is smaller than the model's; at 450k tokens of a 1M model with compaction at 600k it reads 75%, not 45%. `model`, as before, stays the default. For this the mod asks Claude Code how the context divides up, at a session's first model step and again after a compaction or a change of model, and takes only the window's size from the answer; PRIVACY.md says so. Contributed by philarete173. (#97, #101)
- New option `logRows`: with `fill`, in the desktop app's docked pane the list under the map takes the rows the pane has left below the map. The oldest rows that do not fit are cut off at the bottom, above the calls still running. `16`, as before, stays the default; a terminal, the editor and the mobile app keep 16. Contributed by philarete173. (#98, #102)
- `contextCost`: each station's sum is on every drawing of the map, where it was on the desktop map alone: VS Code's map and the terminal picture show `9 · 180k`, the braille map writes it after the count, `Files 9 +180k`, and a terminal that shows the rows alone has it in its line of counts. The braille map draws the sums for every station or for none: where its grid has no room for them all, the names stay whole and the rows keep their figures. Contributed by Obsessi0n. (#80, #105)
- Fixed: the terminal picture was painted up to thirty times a second, and in kitty none of those frames reached the screen while the map moved; the picture came back only when everything stood still. It now gets a frame five times a second, and each is shown: measured in kitty 0.50 on macOS, of twenty shots of the window taken while a command ran, none showed a map at 33 ms a frame and all twenty did at 200 ms. That is about a tenth of a processor core where it was six tenths. Why the quicker frames are not shown is not known. (#109, #110)
- Fixed: a row's time could show a part as large as the next unit: `1 min 60 s`, `60.0 s`, `1000 ms`. A time is now rounded before its unit is chosen, so 119.5 seconds reads `2 min 0 s`; a time exactly on half a tenth rounds up, so 1150 ms reads `1.2 s`. Contributed by Shyam-Makwana. (#112)
- Fixed: a command that ends a subshell was read with the closing bracket on its name, so `(cd sub; ls)` lit Shell where `cd sub && ls` lights Files, and `(ls)` got the label `ls)`. Contributed by Shyam-Makwana. (#113)
- README: the options are in four groups, how it looks, what it shows, memory and servers, in a terminal only; the Install section says what to do about the notices on a Team or Enterprise login; two more examples of `claude plugin configure`, with every value written as a string. (#106)
- The pull request form asks whose code it is: that the author wrote the change, and where anything copied comes from and under which licence. (#104)
- Inside: the check runs a second time on the newest Claude Code, on every pull request and once a day, and blocks no merge; two tests that ran close to the test kit's five seconds have the time they take. (#107, #108)

## 0.10.0 (2026-11-18)

- New option `serverStations`: put an MCP server's tools on a station of your choice, each as `server=station`, with `files`, `shell`, `web`, `browser`, `agents`, `skills` or `you`. The row still reads `server: tool`. Memory keeps `memoryServers`, which wins if a server is in both. Contributed by arandevcode. (#55, #86)
- New option `paneBackground`: `transparent` takes the pane's grey away in a terminal, so the terminal shows behind the map and the rows alike, wallpaper and blur included; a colour as `#rrggbb` paints the pane in it. `theme`, Claude Code's own, stays the default. Contributed by Wesley-Gomes. (#87, #88)
- New option `guardedHooks`, on by default. On a Team or Enterprise login an organisation's guard keeps mods away from five events, and the transcript got notices like `lot-map: its classic.PreToolUse hook was skipped`. Turned off, the mod adds no hook on them. The map then loses the Hooks station, the records a hook adds, the row of a typed slash command and the mark of a compaction; a call a hook refused still gets its `✕`, as a failed call and not as a blocked one. Reported by arandevcode and kjbrick, tested on a Team login by whermeling. (#54, #89, #91)
- Fixed: in the desktop app a session can start before a surface is attached, and the transcript then got a `no-surface` line from the mod. The pane is opened at the start only where a surface is attached, and again when one joins. Described by kjbrick. (#54, #90)
- Fixed: a `|`, `;` or `&&` inside quotes parted a shell command in two, so `grep -E "ssh|curl" log.txt` lit Shell and `git commit -m "fix: retry; curl fallback"` lit Network. A line is now read in one pass that knows which quotes it is in. With it, a single `&` ends a command, a comment is no command, a backslash at a line's end joins two lines, and a command inside `$(…)` or backticks counts inside double quotes and not inside single ones. (#92)
- Shell commands land on the right station more often: a here-document handed to a shell (`bash <<EOF`) is read as that shell's script, and `docker exec`, `docker run` and the same two under `docker compose` are read by the command they run in the container. (#94)
- The ids of calls a hook refused, which the mod remembers until each call comes by, are held to the newest 64. (#93)
- README: the list of what the braille map leaves out has one more line, a subagent's call leaving from the Agents station; in braille every call flies from the centre. (#95)
- Inside: a test holds an inventory of everything the first drawing shows against the braille map, and the check holds the README's list to it; `hooks/register.tsx` keeps the hooks, and the board, the pane and the sums of `contextCost` have files of their own. (#95, #96)

## 0.9.0 (2026-11-16)

- Fixed: in iTerm2, `terminalView: picture` made iTerm2's memory grow without limit. iTerm2 keeps every picture it is sent until its tab is closed: measured in iTerm2 3.7.7, a moving map took about 2 MB a frame, 17 GB in five minutes. In iTerm2 the picture is now off and a line above the rows says so; `braille` gives the map there. kitty, Ghostty and other terminals keep the picture. For this the mod reads `TERM_PROGRAM` and `LC_TERMINAL`, which PRIVACY.md names. Reported by castigator. (#81, #82)
- New option `contextCost`, off by default: a call's row says about how many tokens the context grew by with its answer, after its time (`85 ms +42k`), and the desktop map adds each station's sum to its count (`9 · 180k`). An estimate, shown one step late: the growth also holds the model's own words and what hooks added. Two or three calls in one step share it evenly, marked `~`; more get no figure. Contributed by Obsessi0n. (#80, #83)
- A running row has a colour of its own, the theme's blue. It was in Claude's colour, which on a light theme stands next to the colour of a failed row, and a running call read as a failed one. The demo and the pictures in `docs/` show it. (#77)
- SECURITY.md and README: two sentences set right. Contributed by lunar-me. (#78, #79)

## 0.8.0 (2026-11-14)

- New terminal view, `terminalView: braille`: the map above the rows in braille dots and letters, for a terminal that shows no pictures, such as Windows Terminal. With `background` on `solid` it stands on its own ground and reads in any pane. `text` stays the default. Contributed by Obsessi0n. (#52, #68)
- New option `subagentNames`, off by default: a subagent's model step says which subagent it is, by the few words it was started with, up to 40 characters. With it on, the calls of two subagents never share a folded row. (#70, #71)
- Fixed: a call still running, such as a background task, was pushed out of the list by sixteen newer rows while its station still beat on the map. It stays as the last row until it ends. Such rows take half the list at most; with more still running, the last is marked `+22` for the rest. (#72)
- Shell commands land on the right station more often. A command inside `for … do`, `if … then`, `while`, `!` or `{ … }`, a line handed to `bash -c` or `eval`, and a command behind `watch` are read as the command itself. The text of a here-document is no longer read as commands, so a file written through one shows as Files. (#73)
- More commands are known to reach the network: `kubectl`, `aws`, `gcloud`, `az`, `nmap`, HTTPie, `pip3.12`, bare `yarn`, `bun i`, and subcommands of `svn`, `hg`, `terraform`, `helm`, `deno`, `openssl` and `git`. (#73)
- A command line is read up to its first 8,000 characters. Naming a call whose command is a 19,000-character script takes 0.4 ms where it took 15. (#73)
- More built-in tools that lit Shell land by what they are for: an MCP server's resources on Memory or Network by their server, code intelligence on Files, what agents hand to each other on Agents, designs and published plugins on Network. Each label is the tool's name. Contributed by anand-krishanu. (#66)
- PRINCIPLES.md: the terminal picture's frame has a cost test and its figures. A frame takes 19 to 20 ms with the map at work, which the page names as the one cost that is not small. (#74)
- README: its opening says what local means: the mod sends nothing anywhere, and it is handed each call whole and takes names from it. PRIVACY.md says what `subagentNames` adds. (#74, #71)

## 0.7.0 (2026-11-13)

- In VS Code the line of now has three buttons. **Zoom out** and **Zoom in** draw the map at one of six widths, and **Hide map** folds the pane to one line; what you chose is kept for the next session. The desktop app and the terminal are as they were. Contributed by 5m0k3. (#57, #59)
- The terminal picture follows the terminal: with `theme` on `auto` it is light on a light terminal that sets `COLORFGBG` (iTerm2, rxvt, Konsole), where it used to be dark on white. Where nothing says, it stays dark. Contributed by jwechsler. (#49)
- Fixed in a terminal: the line of now had no colour of its own and was black on Claude Code's dark pane under a light profile. It takes the theme's text colour. (#58)
- Built-in tools that lit Shell land by what they are for: the task list, plan mode and notifications on You, schedules and routines on Agents, the skill and plugin catalogue on Skills, an artifact's comments and data and Claude Projects on Network. Each label is the tool's name. Contributed by anand-krishanu. (#60)
- The browser reached from a cloud session linked to your computer lights Browser, where it lit Network. Contributed by anand-krishanu. (#50)
- README: the terminal picture needs Claude Code to draw in fullscreen, and how to turn that on; a section on the VS Code pane. (#58, #59)
- New page, [PRINCIPLES.md](PRINCIPLES.md): six things the mod holds to, the test or check behind each, and what was measured. (#61)
- PRIVACY.md and the README said a shell command's and a subagent's label may be the short description the model wrote; a monitor's is too, and they now say so. PRIVACY.md also has a paragraph on `COLORFGBG` and a line on the two values the VS Code pane keeps. (#61, #49, #59)
- Inside: the check on every pull request also holds the mod to the list of what it hooks and calls, `scripts/surface.txt`; the marketplace has a description; the bug form asks whether the reporter will send a fix. (#61, #62, #63)

## 0.6.0 (2026-11-12)

- The rows under the map are one line each. A row used to be one string and wrapped when its label was long, so the rows slid sideways and changed height while the work went on. Now the words are cut at the pane's edge and the time stands in a column at the right. (#46)
- A row with a long label has a `▸`: press it to read the row whole, and again to close it. One row is open at a time.
- What took no time, such as a message arriving, shows a dash in the time column, and the answer's row shows how long the whole turn took.
- The line of now says only what runs. In a terminal it also has the context percentage and the model at its right; beside the drawing it leaves them to the drawing. The model on that line was contributed by gandharvahardikar. (#41)
- New option `textSize`: `caption`, `footnote` or `body` for the rows under the map.
- New option `terminalView`: with `picture`, a terminal that shows pictures (iTerm2 3.5 and later, kitty, Ghostty) gets the map itself above the rows, painted by the mod from the same drawing as the desktop app's. Off by default. `cellShape` fits the picture to the terminal's cells. Contributed by buddyatkins. (#33)
- New option `motion`: with `reduced`, nothing on the map flies, spreads or spins; a call still lights its station and its spoke, and what changes only fades. (#40)
- The Russian line for when nothing runs is shorter: "Ожидание".
- The demo and the screenshots are made again with the new rows.
- README: the install in two steps, for when Claude Code answers that the plugin is not found in any marketplace; and what a search is called on the map. (#44, #39)
- Inside: `hooks/map.ts` is split into `setup`, `palette`, `classify`, `draw` and `feed`, and still hands the same names on; a check validates and tests every pull request and every push to `main` and `next`. (#45, #35, #43)

## 0.5.3 (2026-11-12)

- Portuguese labels: `language` takes `pt`. Contributed by Obsessi0n. (#31)
- A shell command behind `sudo`, `env`, `time`, `timeout`, `nohup`, `nice`, `xargs`, `command` or `exec` is read as the command it runs: `sudo curl` lights Network, where it used to light Shell.
- Fixed: `find … -exec curl` lit Files, the station for commands that work on files and nothing else. `find` with `-exec` is now read by the command it runs.
- More commands light Network: `git -C dir push`, `python -m pip install`, `uv`, `pipx`, `poetry`, `pnpm dlx`, `npx -y`, `docker compose pull`, `go get`, `apt install`.
- `rm` and `rmdir` light Files.
- Fixed: a typed slash command could drop the row of a background task still running, once more than 80 rows had passed since it began.
- Control characters are taken out of a typed slash command's name, as out of every other label.
- An MCP tool's name with doubled underscores reads with single spaces.

## 0.5.2 (2026-11-12)

- Fixed: for a web address with an IPv6 host and an `@` in its path or query, the label could show the text after the `@` instead of the host: `https://[::1]/x?tok=@secret` was drawn as `secret`. It now shows `[::1]`, and `[::1]:8080` keeps its port. Contributed by markedwardcampos. (#29)

## 0.5.1 (2026-11-11)

- The MP4 copy of the demo is back at `docs/demo.mp4`, where links from outside point; it was removed in 0.3.9. The README links to it again.

## 0.5.0 (2026-11-11)

- Back on the Hooks station: the rows for a hook that asked for permission and for a check that took a moment. They went in 0.4.0, when the hook that sees them was removed for a plugin catalogue's rules; that catalogue takes mods only from organizations it has verified, so the hook is back as it was in 0.3.9.
- The README and the privacy page say what that hook does: it reads what settings hooks decided and hands the decision on unchanged.

## 0.4.2 (2026-11-11)

- A privacy page, [PRIVACY.md](PRIVACY.md): what the mod is handed, what it keeps and what it does not do. `plugin.json` links to it. The map itself is unchanged.

## 0.4.1 (2026-11-11)

- More for a plugin catalogue's listing: a support link to this repository's issues, and keywords. The map itself is unchanged.

## 0.4.0 (2026-11-11)

- The mod no longer has a hook on permission checks. A settings hook's refusal is read from the error the refused call returns, so a refused call and the hook that stopped it still show, with the first line of the reason when `hookReasons` is on.
- Gone with that hook: the rows for a hook that asked for permission and for a check that took a moment.
- The README says what each of the mod's hooks does.

## 0.3.9 (2026-11-11)

- What a plugin catalogue shows about the mod: an icon, the author, and links to this repository. The map itself is unchanged.
- The MP4 copy of the demo is no longer in the repository; the GIF in the README shows the same session.

## 0.3.8 (2026-11-11)

- Italian labels: `language` takes `it`. Contributed by kesi26. (#20)

## 0.3.7 (2026-11-11)

- Background work stays on the map until it ends: a command sent to the background, a monitor, a background subagent or a workflow keeps its row open, and the row closes when the task reports back. A task that failed leaves a fault on its station. (#17)
- A background task's report is no longer drawn as a new message of yours.
- Monitor has its own label on the Shell station.

## 0.3.6 (2026-11-11)

- New option `colors`: colours of your own, by name, as `name=#rrggbb`. (#15)

## 0.3.5 (2026-11-11)

- The route is softer on a light surface, and each leg fades by itself: it stays for 40 seconds and fades over 20. (#14)

## 0.3.4 (2026-11-11)

- The PowerShell tool is read the same way as Bash, with PowerShell's own command names. (#13)
- A quoted path with a space is read as one word, and a Windows program is read by its name: `CURL.EXE` is `curl`.

## 0.3.3 (2026-11-11)

- Windows paths with backslashes are read: the label of a file, the memory folders and the names of commands. Contributed by davidkinsler. (#11)

## 0.3.2 (2026-11-11)

- New option `background`: with `transparent` the map leaves its ground out and the surface shows through. (#10)

## 0.3.1 (2026-11-11)

- Fixed: a password in a web address could reach a label when the address was written in an unusual way. An address that can be read two ways now shows only its scheme. (#6)
- A hook's refusal shows the name of the tool it stopped; its first line shows only with the new option `hookReasons`.
- The word after a memory command shows only if it is listed in the new option `memorySubcommands`.
- A name in `memoryCommands` counts when it is the command itself or begins with it and `-`, `_` or `.`.
- More commands light Network: `rsync`, `nc`, `sftp`, `npm install`, `docker pull` and the like, also inside `$(…)`.
- Control characters are taken out of every label.

## 0.3.0 (2026-11-10)

- New option `layout`: `you-bottom` turns the ring so that you are at the bottom and the network at the top.

## 0.2.0 (2026-11-10)

- The route: a thin line joins the last stations in order.
- Spokes wear in with use, and two clock hands grow around a station while a call runs.
- Memory has a colour of its own; what a hook brought unasked is drawn and counted apart.
- A ring around the centre shows how full the context window is.
- A change of model rings at the centre and gets a row of its own.
- Subagents circle the Agents station.
- Calls that start together fly side by side; a fault leaves a dot until the next message; finished calls at one station fold into one row.
- A light palette and the option `theme`; with `auto` the map follows a light or a dark surface by itself.

## 0.1.0 (2026-11-09)

- The first version: a pane beside the chat with ten stations that light up as memory, files, shell, the network, the model, agents, skills and hooks are used.
- Labels in English, Russian, Spanish, French and German.
