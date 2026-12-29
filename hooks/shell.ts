// A shell line read for its name and its station: Bash and PowerShell, wrappers, here-documents and pipes.
// A name, never content. Nothing here touches the engine.
import type { StationId } from '../types'
import type { Classified } from './classify'
import { isMemoryPath, slashes } from './label'
import type { Setup } from './setup'

/** Commands that work on files and nothing else: they read, search, move or edit them in place. echo, cd and the like say nothing either way:
 * so do the shell's own words that set a variable, an option or the folder. `source`, `.`, `eval`, `trap` and `alias` run code of their own and stay Shell's. */
const FILE_WORDS = new Set(['cat', 'head', 'tail', 'sed', 'grep', 'rg', 'find', 'ls', 'wc', 'cp', 'mv', 'mkdir', 'touch', 'diff', 'cmp', 'sort', 'uniq', 'cut', 'tr', 'awk', 'tee', 'stat', 'file', 'du', 'tree', 'ln', 'basename', 'dirname', 'realpath', 'jq', 'rm', 'rmdir'])
const NEUTRAL_WORDS = new Set(['echo', 'printf', 'cd', 'export', 'true', 'false', ':', 'set', 'pwd', 'sleep', 'which', 'test', '[', '[[', 'read', 'local', 'declare', 'typeset', 'readonly', 'unset', 'shopt', 'umask', 'pushd', 'popd', 'wait'])
const NET_WORDS = new Set(['curl', 'wget', 'gh', 'ssh', 'scp', 'sftp', 'ftp', 'rsync', 'nc', 'ncat', 'telnet', 'ping', 'dig', 'nslookup', 'nmap', 'http', 'https', 'kubectl', 'aws', 'gcloud', 'az', 'uvx', 'socat', 'host', 'whois', 'traceroute', 'mtr', 'mosh', 'ssh-copy-id', 'ssh-keyscan', 'lftp', 'aria2c', 'yt-dlp', 'rclone', 'gsutil', 'glab', 'vercel', 'netlify', 'wrangler', 'flyctl', 'heroku', 'ansible', 'ansible-playbook', 'ansible-galaxy'])
/** Commands that reach the network only with some of their subcommands. */
// No prototype: a name looked up here comes from outside, and `toString` or `constructor` must find nothing.
const NET_SUBCOMMANDS: Record<string, ReadonlySet<string>> = Object.assign(Object.create(null), {
  git: new Set(['push', 'pull', 'fetch', 'clone', 'ls-remote', 'submodule update', 'submodule add', 'remote update', 'remote prune', 'lfs pull', 'lfs fetch', 'lfs push', 'lfs clone']),
  svn: new Set(['checkout', 'co', 'update', 'up', 'commit', 'ci', 'export']),
  hg: new Set(['clone', 'pull', 'push', 'incoming', 'outgoing']),
  // npm's own other names beside each, as `npm help` lists them, its misspellings aside.
  npm: new Set(['install', 'i', 'in', 'add', 'ci', 'ic', 'clean-install', 'install-clean', 'install-test', 'it', 'install-ci-test', 'clean-install-test', 'cit', 'sit', 'update', 'up', 'upgrade', 'u', 'publish', 'view', 'info', 'show', 'v', 'audit', 'exec', 'x']),
  pnpm: new Set(['install', 'i', 'add', 'update', 'up', 'upgrade', 'publish', 'dlx']),
  yarn: new Set(['install', 'add', 'upgrade', 'publish', 'dlx']),
  bun: new Set(['install', 'i', 'add', 'update', 'publish', 'x']),
  pip: new Set(['install', 'download']),
  pipx: new Set(['install', 'upgrade', 'upgrade-all', 'run']),
  uv: new Set(['add', 'sync', 'lock', 'publish', 'tool install', 'tool run']),
  poetry: new Set(['install', 'add', 'update', 'lock', 'publish']),
  docker: new Set(['pull', 'push', 'login', 'search', 'image pull', 'image push']),
  'docker compose': new Set(['pull', 'push']),
  brew: new Set(['install', 'update', 'upgrade', 'fetch']),
  cargo: new Set(['install', 'add', 'fetch', 'publish', 'update', 'search']),
  go: new Set(['get', 'install', 'mod download', 'mod tidy']),
  apt: new Set(['install', 'update', 'upgrade', 'full-upgrade', 'dist-upgrade']),
  'apt-get': new Set(['install', 'update', 'upgrade', 'dist-upgrade']),
  apk: new Set(['add', 'update', 'upgrade', 'fetch']),
  dnf: new Set(['install', 'update', 'upgrade', 'check-update', 'makecache', 'download']),
  yum: new Set(['install', 'update', 'upgrade', 'check-update', 'makecache']),
  deno: new Set(['install', 'add', 'cache']),
  gem: new Set(['install', 'update', 'fetch', 'push', 'search']),
  bundle: new Set(['install', 'update', 'add', 'outdated']),
  composer: new Set(['install', 'i', 'update', 'u', 'upgrade', 'require', 'r', 'create-project', 'outdated', 'global require', 'global update']),
  dotnet: new Set(['restore', 'tool install', 'tool update', 'tool restore', 'workload install', 'workload update', 'nuget push']),
  pod: new Set(['install', 'update', 'outdated', 'repo update', 'trunk push']),
  flutter: new Set(['pub get', 'pub upgrade', 'pub add', 'pub outdated', 'pub publish', 'upgrade', 'precache']),
  dart: new Set(['pub get', 'pub upgrade', 'pub add', 'pub outdated', 'pub publish']),
  rustup: new Set(['update', 'install', 'self update', 'toolchain install', 'target add', 'component add']),
  nvm: new Set(['install', 'ls-remote']),
  terraform: new Set(['init', 'plan', 'apply', 'destroy', 'import', 'refresh']),
  helm: new Set(['install', 'upgrade', 'pull', 'push', 'repo', 'search', 'dependency']),
  openssl: new Set(['s_client']),
  claude: new Set(['update', 'install', 'plugin install', 'plugin update', 'plugin marketplace add', 'plugin marketplace update']),
})
/** Clients of a database, which stands on this machine unless the line names a host or an address: `psql -h db`, `psql postgres://…`. */
const DATABASE_WORDS = new Set(['psql', 'pg_dump', 'pg_restore', 'mysql', 'mysqldump', 'mariadb', 'redis-cli', 'mongosh'])
/** Programs that Python runs as a module: `python -m pip install` is `pip install`. */
const PY_MODULES = new Set(['pip', 'uv', 'pipx', 'poetry'])

/**
 * Commands that run another command: the one that counts is the one they run. Each lists its flags that take a word
 * after them; `skip` is how many words of its own follow the flags, and with a flag in `asks` it runs nothing.
 */
// No prototype: a name looked up here comes from outside, and `toString` or `constructor` must find nothing.
const WRAPPERS: Record<string, { takes?: readonly string[]; skip?: number; asks?: readonly string[] }> = Object.assign(Object.create(null), {
  sudo: { takes: ['-u', '-g', '-p', '-h', '-C', '-D', '-R', '-T', '-U', '-r', '-t', '--user', '--group', '--prompt', '--host', '--close-from', '--chdir', '--chroot', '--command-timeout', '--other-user', '--role', '--type'] },
  doas: { takes: ['-u', '-C'] },
  env: { takes: ['-u', '-C', '--unset', '--chdir'] },
  time: {},
  timeout: { takes: ['-s', '-k', '--signal', '--kill-after'], skip: 1 },
  nohup: {},
  nice: { takes: ['-n', '--adjustment'] },
  ionice: { takes: ['-c', '-n'] },
  stdbuf: { takes: ['-i', '-o', '-e'] },
  caffeinate: { takes: ['-t', '-w'] },
  command: { asks: ['-v', '-V'] },
  exec: { takes: ['-a'] },
  xargs: { takes: ['-n', '-I', '-P', '-L', '-d', '-E', '-s', '-a', '-J', '-R', '--max-args', '--max-procs', '--max-lines', '--max-chars', '--delimiter', '--eof', '--arg-file', '--process-slot-var'] },
  watch: { takes: ['-n', '--interval'] },
  setsid: {},
  // Its own first word is the file it locks, or its number.
  flock: { takes: ['-w', '--timeout', '--wait', '-E', '--conflict-exit-code'], skip: 1 },
  strace: { takes: ['-e', '-o', '-p', '-s', '-u', '-E', '-a', '-O', '-S', '-P', '-b', '-I', '-X'] },
  busybox: {},
  parallel: { takes: ['-j', '--jobs', '-P', '--max-procs', '-n', '--max-args', '-N', '-L', '-l', '-I', '-a', '--arg-file', '-d', '--delimiter', '-C', '--colsep', '-S', '--sshlogin', '--delay', '--timeout', '--joblog', '--results', '--retries', '--tmpdir', '--load', '--nice', '--halt', '--tagstring', '--env', '--workdir', '--wd'] },
})
/**
 * Where the text stands that a command hands to a shell with a `-c` of its own: `su deploy -c 'curl x'`, and
 * `flock lock -c 'make'`, whose `-c` comes right after the file. In `flock lock python -c '…'` it is python's. Without
 * one, `su` opens a shell and runs nothing the line names. No such text: 0.
 */
function handedAt(words: string[], head: string): number {
  if (head === 'su' || head === 'runuser') return words.findIndex(word => word === '-c' || word === '--command') + 1
  if (head !== 'flock') return 0
  const file = words.length - pastFlags(words.slice(1), new Set(WRAPPERS.flock?.takes)).length
  return words[file + 1] === '-c' || words[file + 1] === '--command' ? file + 2 : 0
}
/** Commands with a subcommand that runs another command: `poetry run curl x`. The flags are the subcommand's own that take a word after them. */
// No prototype: a name looked up here comes from outside, and `toString` or `constructor` must find nothing.
const RUNS_ANOTHER: Record<string, { by: string; takes: ReadonlySet<string> }> = Object.assign(Object.create(null), {
  poetry: { by: 'run', takes: new Set() },
  pipenv: { by: 'run', takes: new Set() },
  bundle: { by: 'exec', takes: new Set(['--gemfile']) },
  uv: { by: 'run', takes: new Set(['--with', '--with-editable', '--with-requirements', '--python', '-p', '--extra', '--group', '--only-group', '--no-group', '--env-file', '--directory', '--project', '--package', '--index', '--default-index', '--index-url', '--extra-index-url', '--find-links', '-f', '--cache-dir', '--config-file']) },
})
/** A word that sets a variable before a command: `NAME=…`, `NAME+=…`, `NAME[i]=…`. Its value is no command and no name. */
const ASSIGNMENT = /^[A-Za-z_]\w*(?:\[[^\]]*\])?\+?=/
/** A word that sends input or output somewhere, as it may stand before a command: `2>/dev/null`, `<<<"text"`, `>out`, `&>log`. */
const REDIRECTION = /^(?:\d+|&)?(?:>>|>\||<<<|<<-|<<|<>|>&|<&|>|<)/
/**
 * Where a command begins among a piece's words: past the assignments and the redirections before it. What they
 * hold is content, a value or a text, and none of it may be taken for the command's name.
 */
function start(words: string[], from = 0): number {
  let i = from
  for (;;) {
    const word = words[i] ?? ''
    const sent = REDIRECTION.exec(word)
    if (ASSIGNMENT.test(word)) i++
    // `2> file` has its target in the next word, `2>file` in the same one.
    else if (sent !== null) i += word.length === sent[0].length ? 2 : 1
    else return Math.min(i, words.length)
  }
}
/** Flags of git, and of docker and podman, that take a word after them and come before the subcommand. */
const GIT_TAKES = new Set(['-C', '-c', '--git-dir', '--work-tree', '--namespace', '--exec-path', '--config-env'])
const DOCKER_TAKES = new Set(['-c', '--context', '--connection', '--url', '-H', '--host', '--config', '-l', '--log-level', '-f', '--file', '-p', '--project-name', '--profile', '--env-file', '--project-directory'])

/**
 * Flags of the other commands with network subcommands that take a word after them and come before the subcommand:
 * `npm --prefix app install`, `helm --kubeconfig k install`. A flag not listed here stands alone or carries its value
 * after `=`, as in `terraform -chdir=prod apply`.
 */
// No prototype, as in `NET_SUBCOMMANDS`.
const BEFORE_SUBCOMMAND: Record<string, ReadonlySet<string>> = Object.assign(Object.create(null), {
  npm: new Set(['--prefix', '-C', '--workspace', '-w', '--registry', '--userconfig', '--cache', '--loglevel']),
  pnpm: new Set(['-C', '--dir', '--filter', '-F', '--prefix', '--registry', '--store-dir', '--loglevel', '--reporter']),
  yarn: new Set(['--cwd', '--registry', '--cache-folder', '--modules-folder', '--use-yarnrc']),
  bun: new Set(['--cwd', '--config', '-c']),
  pip: new Set(['--cache-dir', '--python', '--log', '--proxy', '--cert', '--client-cert', '--trusted-host', '--index-url', '-i', '--extra-index-url', '--retries', '--timeout', '--exists-action']),
  uv: new Set(['--directory', '--project', '--config-file', '--cache-dir', '--python', '-p', '--color', '--allow-insecure-host']),
  poetry: new Set(['-C', '--directory', '-P', '--project']),
  cargo: new Set(['--config', '-C', '-Z', '--color']),
  go: new Set(['-C']),
  apt: new Set(['-o', '--option', '-c', '--config-file', '-t', '--target-release']),
  'apt-get': new Set(['-o', '--option', '-c', '--config-file', '-t', '--target-release']),
  helm: new Set(['--kubeconfig', '--kube-context', '-n', '--namespace', '--registry-config', '--repository-config', '--repository-cache', '--kube-apiserver', '--kube-token', '--kube-as-user', '--kube-ca-file', '--burst-limit', '--qps']),
  svn: new Set(['--username', '--password', '--config-dir', '--config-option']),
  hg: new Set(['-R', '--repository', '--cwd', '--config', '--encoding']),
})
const NO_FLAGS: ReadonlySet<string> = new Set()

/**
 * The module `python -m` runs, and the words after it: past python's own flags, `-u -m pip` and `-mpip` alike. With
 * `-c` python runs a text, and with a file's name a file: no module then.
 */
function pythonModule(words: string[]): [string, string[]] | undefined {
  for (let i = 0; i < words.length; i++) {
    const word = words[i] ?? ''
    if (!word.startsWith('-') || word.startsWith('--')) return undefined
    const m = /^-([A-Za-z]*?)m(.*)$/.exec(word)
    if (m !== null && !(m[1] ?? '').includes('c')) return m[2] !== '' ? [m[2] ?? '', words.slice(i + 1)] : [words[i + 1] ?? '', words.slice(i + 2)]
    if (word.includes('c')) return undefined
    // `-W` and `-X` have a word of their own after them.
    if (/^-[A-Za-z]*[WX]$/.test(word)) i++
  }
  return undefined
}

/**
 * The line a shell is handed with `-c`: the first word that is no flag, once a `-c` has stood before it. The `c` may
 * be anywhere in a group of flags (`-ce`, `-xc`), `-o` and `-O` have a word of their own after them, and `--` ends
 * the flags. With no `-c` the first such word is a script's name, and there is no line.
 */
function handedLine(words: string[]): string | undefined {
  let isLine = false
  for (let i = 1; i < words.length; i++) {
    const word = words[i] ?? ''
    if (word === '--') {
      if (!isLine) return undefined
    } else if (/^[-+][A-Za-z]+$/.test(word)) {
      if (word.startsWith('-') && word.includes('c')) isLine = true
      if (/[oO]/.test(word)) i++
    } else if (word === '--rcfile' || word === '--init-file') i++
    else if (!word.startsWith('-') && !word.startsWith('+')) return isLine ? textOf(word) : undefined
  }
  return undefined
}

/** The words after the flags: a flag in `takes` has a word of its own after it. */
const pastFlags = (words: string[], takes: { has(flag: string): boolean }): string[] => {
  let i = 0
  while (i < words.length && (words[i] ?? '').startsWith('-')) i += takes.has(words[i] ?? '') ? 2 : 1
  return words.slice(i)
}
/**
 * What `env -S 'curl x'` runs: `-S`, or `--split-string`, hands env one word to cut into a command and its words, and
 * that command is the one that counts. The word may stand after the flag or be written onto it. Without the flag: nothing.
 */
function splitString(words: string[], takes: readonly string[]): string[] | undefined {
  for (let i = 1; i < words.length && (words[i] ?? '').startsWith('-'); i++) {
    const word = words[i] ?? ''
    if (takes.includes(word)) {
      i++
      continue
    }
    const m = /^--split-string(?:=([^]*))?$/.exec(word) ?? /^-[A-Za-z0-9]*?S([^]*)$/.exec(word.startsWith('--') ? '' : word)
    if (m === null) continue
    const value = m[1] !== undefined && m[1] !== '' ? m[1] : (words[++i] ?? '')
    // Cut as a line is: what stands in quotes inside the word stays one word.
    return [...(textOf(value).match(WORDS) ?? []), ...words.slice(i + 1)]
  }
  return undefined
}

/**
 * `sudo curl` is curl, and so is the curl behind `env A=1`, `timeout 5` or `xargs`: the command run is the one that
 * counts. `name` reads a command's name from a word.
 */
function unwrapped(words: string[], name: (word?: string) => string): string[] {
  let rest = words
  for (let depth = 0; depth < 6; depth++) {
    const head = name(rest[0])
    const text = handedAt(rest, head)
    if (text > 0 && rest[text] !== undefined) return ['sh', '-c', ...rest.slice(text)]
    const wrapper = WRAPPERS[head]
    if (wrapper === undefined) break
    const handed = head === 'env' ? splitString(rest, wrapper.takes ?? []) : undefined
    if (handed !== undefined) {
      rest = handed.slice(start(handed))
      continue
    }
    if (wrapper.asks?.some(flag => rest[1] === flag) === true) break
    rest = pastFlags(rest.slice(1), new Set(wrapper.takes ?? []))
    rest = rest.slice(start(rest) + (wrapper.skip ?? 0))
    // `parallel 'curl {}' ::: a b`: a command written as one word is a line for a shell.
    if (head === 'parallel' && /^["'].*\s/.test(rest[0] ?? '')) return ['sh', '-c', ...rest]
  }
  return rest
}

/** Flags of `docker run` and `docker exec` that stand alone; any other flag without `=` has a word of its own after it. */
const DOCKER_ALONE = new Set(['-i', '-t', '-d', '-P', '-q', '-T', '--interactive', '--tty', '--detach', '--rm', '--init', '--privileged', '--publish-all', '--read-only', '--no-healthcheck', '--oom-kill-disable', '--quiet', '--no-deps', '--build', '--service-ports', '--use-aliases', '--no-TTY', '--remove-orphans', '--quiet-pull'])

/** podman takes docker's subcommands, and `docker-compose` is `docker compose` as it was called before. */
const asDocker = (words: string[], head: string): string[] => (head === 'podman' ? ['docker', ...words.slice(1)] : head === 'docker-compose' ? ['docker', 'compose', ...words.slice(1)] : words)

/** What `docker exec` or `docker run` runs in a container: the words after the container's or the image's name. */
function insideContainer(words: string[]): string[] {
  let i = 0
  while (i < words.length && (words[i] ?? '').startsWith('-')) {
    const flag = words[i] ?? ''
    i += DOCKER_ALONE.has(flag) || flag.includes('=') || /^-[itdqPT]{2,}$/.test(flag) ? 1 : 2
  }
  return words.slice(i + 1)
}

const RUNNERS = new Set(['python', 'python3', 'bash', 'sh', 'zsh', 'node'])
/** Shells that run a line handed to them with `-c`: the commands of that line are the ones that count. */
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh'])
/** Words of a shell construct that stand before a command: `do curl x` is curl. */
const BEFORE_A_COMMAND = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '!', '{', 'coproc'])
/** Words that open or close a construct and run nothing themselves: `for u in a b`, `done`, `fi`. */
const NO_COMMAND = new Set(['for', 'select', 'case', 'function', 'done', 'fi', 'esac', '}'])
/**
 * Programs known by name beside the ones above, for the label of a line the model wrote no description for. They
 * say nothing of the station: they are here only so that `make test` is labelled `make`.
 */
const COMMON_WORDS = new Set(['bunx', 'pwsh', 'powershell', 'make', 'cmake', 'ninja', 'gradle', 'gradlew', 'mvn', 'ant', 'bazel', 'npx', 'tsc', 'vite', 'jest', 'vitest', 'eslint', 'prettier', 'pytest', 'tox', 'ruff', 'mypy', 'black', 'rustc', 'gcc', 'clang', 'java', 'javac', 'kotlinc', 'swift', 'swiftc', 'xcodebuild', 'ruby', 'perl', 'php', 'lua', 'Rscript', 'claude', 'code', 'open', 'ps', 'kill', 'pkill', 'date', 'chmod', 'chown', 'tar', 'zip', 'unzip', 'gzip', 'gunzip', 'xz', 'sqlite3', 'ffmpeg', 'ffprobe', 'magick', 'pandoc', 'man', 'less', 'more', 'history', 'uname', 'whoami', 'id', 'hostname', 'df', 'free', 'top', 'lsof', 'launchctl', 'systemctl', 'journalctl', 'crontab', 'adb', 'emulator', 'xcrun', 'rake', 'tmux', 'screen', 'podman', 'su', 'runuser', 'pipenv', 'pacman', 'docker-compose', 'source', 'eval', 'trap', 'alias', 'type', 'hash', 'jobs', 'fg', 'bg', 'exit', 'return', 'shift', 'getopts', 'ulimit', 'seq', 'yes', 'xxd', 'od', 'base64', 'shasum', 'sha256sum', 'md5', 'md5sum', 'openssl', 'gpg', 'patch', 'column', 'paste', 'join', 'comm', 'fold', 'nl', 'rev', 'tac', 'split', 'expr', 'bc', 'envsubst', 'mktemp', 'pbcopy', 'pbpaste', 'osascript', 'defaults', 'say', 'node', 'deno', 'bun'])
/**
 * Every command the mod knows by name. With no description a line's label is one of these, one the person named in
 * the options, or the word `shell`: a word that got to the head of a command by a misreading of the line is then never
 * shown, whatever it is.
 */
const KNOWN_WORDS = new Set([...FILE_WORDS, ...NEUTRAL_WORDS, ...NET_WORDS, ...Object.keys(NET_SUBCOMMANDS), ...DATABASE_WORDS, ...Object.keys(WRAPPERS), ...RUNNERS, ...SHELLS, ...COMMON_WORDS])
/** How much of a command line is read. A longer one is a script written inline, and what counts stands at its start. */
const READ = 8000
/**
 * How many commands run by other commands are followed in one line: the one behind `find -exec`, inside `bash -c`,
 * in a container. A line that holds more is read no further and is Shell's, so that no line, however it is nested,
 * costs more than its length.
 */
const FOLLOWED = 256

/** A word without the one pair of quotes around it. Inside double quotes a backslash before `"`, `\\`, `$` or a backtick goes too. */
const unquoted = (word: string): string => {
  const q = word[0]
  if (q !== '"' && q !== "'") return word
  const inner = word.length > 1 && word.endsWith(q) ? word.slice(1, -1) : word.slice(1)
  return q === '"' ? inner.replace(/\\(["\\$`])/g, '$1') : inner
}

/** The parts a word of the shell is made of: an escaped character, `$'…'`, `"…"` or `$"…"`, and `'…'`. What stands between them is itself. */
const PARTS = /\\([\s\S])|\$'((?:[^'\\]|\\[\s\S])*)'?|\$?"((?:[^"\\]|\\[\s\S])*)"?|'([^']*)'?/g
/** What `\…` stands for inside `$'…'`: a character by its number, or a line's end, a tab or a return. After any other the character is itself. */
const NUMBERED = /\\(?:x([\dA-Fa-f]{1,2})|u([\dA-Fa-f]{1,4})|U([\dA-Fa-f]{1,8})|([0-7]{1,3})|([\s\S]))/g
const BY_LETTER: Record<string, string> = { n: '\n', t: '\t', r: '\r' }
/**
 * The text a word of bash or zsh stands for, all its parts together: `'grep '\''a b'\'' f'` is `grep 'a b' f`. A line
 * handed to a shell is such a word, and an apostrophe inside it is written so. PowerShell and cmd have other quotes.
 */
const textOf = (word: string): string =>
  word.replace(PARTS, (_, escaped?: string, numbered?: string, double?: string, single?: string) => {
    if (escaped !== undefined) return escaped === '\n' ? '' : escaped
    if (double !== undefined) return double.replace(/\\(["\\$`])/g, '$1')
    if (numbered === undefined) return single ?? ''
    return numbered.replace(NUMBERED, (_, hex?: string, short?: string, long?: string, octal?: string, letter = '') => {
      const code = octal !== undefined ? parseInt(octal, 8) : parseInt(hex ?? short ?? long ?? '', 16)
      return Number.isNaN(code) ? (BY_LETTER[letter] ?? letter) : code <= 0x10ffff ? String.fromCodePoint(code) : ''
    })
  })

/**
 * The mark that opens a here-document, read from its `<<`: `<<EOF`, `<<-EOF`, `<< 'EOF'`, `<<"EOF"`, `<<\EOF`. The
 * mark is any word of the shell, `EOF-1`, `E"O"F`, `"END MSG"`, `1`: quoted parts, escaped characters and anything
 * that ends no word. Its quotes and backslashes go: the text ends at the line that is the word without them.
 */
const HERE_MARK = /<<(-?)[ \t]*((?:"[^"\n]*"|'[^'\n]*'|\\[^\n]|[^\s;&|<>()"'\\`])+)/y
const markOf = (written: string): string => written.replace(/'([^']*)'|"([^"]*)"|\\(.)/g, '$1$2$3')

/** How long a `${…}` is read for its closing brace: a longer one is read as if it were none. */
const EXPANSION = 1000
/**
 * Where a `${…}` ends: the place of its closing brace, asked with the place after its `${`; -1 if it closes nowhere
 * near. A brace in quotes, after a backslash or in a command of its own, `$( )` or backticks, closes nothing.
 */
function braceEnd(text: string, from: number): number {
  const near = text.slice(from, from + EXPANSION)
  let open = 1
  for (let i = 0; i < near.length; i++) {
    const c = near[i]
    if (c === '\\') i++
    else if (c === "'" || c === '"' || c === '`') {
      // A backslash keeps the quote after it, but not in `'…'`: only in `$'…'`.
      const keeps = c !== "'" || near[i - 1] === '$'
      for (i++; i < near.length && near[i] !== c; i++) if (keeps && near[i] === '\\') i++
    } else if (c === '$' && near[i + 1] === '(') i = closing(near, i + 2)
    else if (c === '$' && near[i + 1] === '{') {
      open++
      i++
    } else if (c === '}' && --open === 0) return from + i
  }
  return -1
}

/** The rest of an index and the `=` after it, read from inside its brackets. */
const INDEX_REST = /[^\]\n]{0,200}\]\+?=/y
/**
 * Whether a `<<` stands in the index of an array's element that is being set, `A[1 << 2]=5`: a shift, and no mark.
 * `before` is its command up to there. Only where a command may begin: in `cat A[1<<2]` the shell reads a mark.
 */
const inIndex = (before: string, line: string, at: number): boolean => {
  INDEX_REST.lastIndex = at
  if (!INDEX_REST.test(line)) return false
  const words = before.slice(0, Math.max(0, before.lastIndexOf('['))).replace(/\(/g, ' ').match(WORDS) ?? []
  return /^[A-Za-z_]\w*$/.test(words.pop() ?? '') && words.every(word => BEFORE_A_COMMAND.has(word) || ASSIGNMENT.test(word))
}

/**
 * A shell line without the text of its here-documents: what stands between `<<WORD` and the line that is `WORD` is
 * written somewhere, not run. One that never ends is text to the end. `<<<` is a here-string and `((a << b))` is
 * arithmetic: neither opens one. Nor does a `<<` inside quotes or in a comment: `grep "cout << value" f` opens
 * nothing, and the lines after it are read. A `$( )` or a pair of backticks inside double quotes is a command of its
 * own, with quotes of its own, and a `<<` there opens one: `git commit -m "$(cat <<'EOF' ... EOF)"` is how Claude
 * Code writes a commit's message, and that message is text.
 * One handed to a shell that was given no script (`bash <<EOF`, `sudo sh -s <<EOF`) is that shell's script: its
 * lines stay, as commands.
 * The line is gone through once: each of its lines outside a here-document character by character, as far as will be
 * read at all, and the command a mark stands in is looked at once however many marks it holds.
 */
/**
 * Where a `$( )` ends: the place of its closing bracket, asked with the place after its `$(`; the text's length if it
 * never closes. A bracket in quotes, in backticks or in a comment closes nothing, a `$( )` inside double quotes is read
 * the same way, and inside `case … esac` the bracket after a pattern is the pattern's.
 */
function closing(text: string, from: number, depth = 0): number {
  let open = 1
  let cases = 0
  // How many `${` stand open: a `#` inside one begins no comment.
  let braces = 0
  for (let i = from; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') i++
    else if (c === "'" || c === '`') {
      const keeps = c === '`' || text[i - 1] === '$'
      let end = i + 1
      while (end < text.length && text[end] !== c) end += keeps && text[end] === '\\' ? 2 : 1
      i = end
    } else if (c === '"') {
      for (i++; i < text.length && text[i] !== '"'; i++) {
        if (text[i] === '\\') i++
        else if (text[i] === '$' && text[i + 1] === '(' && depth < 16) i = closing(text, i + 2, depth + 1)
      }
    } else if (c === '$' && text[i + 1] === '{') {
      braces++
      i++
    } else if (c === '}' && braces > 0) braces--
    else if (c === '#' && braces === 0 && /[\s;|&(]/.test(text[i - 1] ?? ' ')) {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
    } else if (c === '(') open++
    else if (c === ')') {
      if (open === 1 && cases > 0) continue
      if (--open === 0) return i
    } else if ((c === 'c' || c === 'e') && /[\s;|&(]/.test(text[i - 1] ?? ' ')) {
      const word = /^(?:case|esac)(?![\w-])/.exec(text.slice(i, i + 5))?.[0]
      if (word === 'case') cases++
      else if (word === 'esac' && cases > 0) cases--
      if (word !== undefined) i += 3
    }
  }
  return text.length
}

/**
 * The commands a text runs when the shell expands it: what stands in each `$( )` and in each pair of backticks, the
 * outermost ones, over as many lines as they take. `$(( ))` is arithmetic and runs nothing, and a `\$(` or a `\`` is
 * the character. In the text itself a quote is a character; inside a `$( )` it is a quote.
 */
function expanded(text: string): string[] {
  const found: string[] = []
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '\\') i++
    else if (c === '`') {
      let end = i + 1
      while (end < text.length && text[end] !== '`') end += text[end] === '\\' ? 2 : 1
      found.push(text.slice(i + 1, end))
      i = end
    } else if (c === '$' && text[i + 1] === '(' && text[i + 2] !== '(') {
      const end = closing(text, i + 2)
      found.push(text.slice(i + 2, end))
      i = end
    }
  }
  return found
}

function withoutHereDocuments(command: string, cut?: { short: boolean }): string {
  if (!command.includes('<<')) return command
  const kept: string[] = []
  // `isBare`: the mark was written with no quote and no backslash, so the shell expands the text.
  const waiting: { word: string; tabs: boolean; isRun: boolean; isBare: boolean; text: string[]; held: number }[] = []
  // The text of a here-document with a bare mark is expanded: what stands in `$( )` and in backticks runs, and is kept
  // as lines of its own, once the text has ended. It is held from its first line that could begin a command, and no
  // more of it than a line is read for: past that, and where no room is left to keep what it runs, what the text runs
  // is not known, and `cut` says so.
  const expand = (text: string[]): void => {
    if (text.length === 0) return
    for (const inner of expanded(text.join('\n'))) {
      if (size >= READ) {
        if (cut !== undefined) cut.short = true
        break
      }
      kept.push(inner)
      size += inner.length + 1
    }
  }
  // How many marks stood open when each pair of backticks began: a here-document opened inside a pair ends with it.
  const marksAt: number[] = []
  // What the lines before left open, the innermost last: a text in quotes may run over several lines, and inside
  // double quotes a `$(` or a backtick begins a command, closed by its `)` or by the next backtick.
  const opened: ('"' | "'" | '$' | ')' | '`')[] = []
  // How many `(` stand open in each `$( )`, its own aside, and whether it is arithmetic, `$(( ))`: a shift there is no mark.
  const nested: number[] = []
  const sums: boolean[] = []
  // How many `((` stand open outside quotes, over the lines: arithmetic may run on to the next line, and a shift there
  // is no mark either.
  let arithmetic = 0
  // How much is kept so far. Past what is read nothing counts, and nothing more is looked at.
  let size = 0
  // Whether the line before ended with a backslash: the two are one line, and a here-document's text begins after it.
  let joined = false
  for (const line of command.split('\n')) {
    const open = waiting[0]
    if (open !== undefined && !joined) {
      const text = (open.tabs ? line.replace(/^\t+/, '') : line).replace(/\r$/, '')
      if (text === open.word) expand(waiting.shift()?.text ?? [])
      else if (open.isRun) {
        kept.push(line)
        size += line.length + 1
      } else if (open.isBare && (open.text.length > 0 || line.includes('$(') || line.includes('`'))) {
        if (size < READ && open.held < READ) {
          open.text.push(line)
          open.held += line.length + 1
        } else if (cut !== undefined) cut.short = true
      }
      continue
    }
    if (size >= READ) {
      if (cut !== undefined) cut.short = true
      break
    }
    kept.push(line)
    joined = opened[opened.length - 1] !== "'" && /(?:^|[^\\])(?:\\\\)*\\$/.test(line)
    // Where the command a mark stands in begins, and whether that command is a shell with no script: asked once a command.
    let from = 0
    let isRun: boolean | undefined
    const room = Math.min(line.length, READ - size)
    for (let i = 0; i < room; i++) {
      const c = line[i]
      const quote = opened[opened.length - 1]
      if (quote === "'") {
        if (c === "'") opened.pop()
      } else if (c === '\\') i++
      else if (quote === '$') {
        if (c === "'") opened.pop()
      } else if (quote === '"') {
        if (c === '"') opened.pop()
        else if (c === '`' || (c === '$' && line[i + 1] === '(')) {
          // A command of its own begins: a mark in it is a mark, and the command it stands in begins here.
          opened.push(c === '`' ? '`' : ')')
          if (c === '`') marksAt.push(waiting.length)
          if (c === '$') {
            nested.push(0)
            sums.push(line[i + 2] === '(')
            i++
          }
          from = i + 1
          isRun = undefined
        }
      } else if (c === '"' || c === "'") opened.push(c)
      else if (c === '$' && line[i + 1] === "'") {
        opened.push('$')
        i++
      } else if (c === '$' && line[i + 1] === '{') {
        // What stands in `${…}` begins no comment and no here-document: `${X/ #/}`, `${A[1<<2]}`.
        i = Math.max(i + 1, braceEnd(line, i + 2))
      } else if (c === '#' && (i === 0 || /[\s;|&(]/.test(line[i - 1] ?? ''))) break
      else if (c === '`') {
        // Backticks hold a command inside double quotes and outside them. The shell reads a here-document of that
        // command only up to the closing backtick: one opened in a pair that closes on its line has no text, and the
        // lines after it run.
        if (quote === '`') {
          opened.pop()
          waiting.length = Math.min(waiting.length, marksAt.pop() ?? 0)
        } else {
          opened.push('`')
          marksAt.push(waiting.length)
          from = i + 1
          isRun = undefined
        }
      }
      else if (quote === undefined && c === '(' && line[i + 1] === '(') {
        arithmetic++
        i++
      } else if (quote === undefined && arithmetic > 0 && c === ')' && line[i + 1] === ')') {
        arithmetic--
        i++
      }
      else if (quote === ')' && c === '(') nested[nested.length - 1] = (nested[nested.length - 1] ?? 0) + 1
      else if (quote === ')' && c === ')') {
        if ((nested[nested.length - 1] ?? 0) > 0) nested[nested.length - 1] = (nested[nested.length - 1] ?? 0) - 1
        else {
          opened.pop()
          nested.pop()
          sums.pop()
        }
      } else if (c === ';' || (c === '|' && line[i - 1] !== '>') || (c === '&' && line[i + 1] !== '>' && !/[<>]/.test(line[i - 1] ?? ''))) {
        from = i + 1
        isRun = undefined
      } else if (c === '<' && line[i + 1] === '<') {
        // `<<<` is a here-string: its text stands on the line.
        if (line[i + 2] === '<') {
          i += 2
          continue
        }
        HERE_MARK.lastIndex = i
        const m = HERE_MARK.exec(line)
        const before = line.slice(from, i)
        // A shift inside `(( ))` or the old `$[ ]` is arithmetic.
        if (m === null || arithmetic > 0 || (quote === ')' && sums[sums.length - 1] === true) || before.lastIndexOf('((') > before.lastIndexOf('))') || before.lastIndexOf('$[') > before.lastIndexOf(']') || inIndex(before, line, i)) {
          i++
          continue
        }
        if (isRun === undefined) {
          const feeds = unwrapped(segments(before).pop() ?? [], base)
          // Where its output goes says nothing of what it runs: `bash -s 2>&1 <<EOF` and `sh 2> log <<EOF` are shells with no script.
          const given = feeds.slice(1).filter((w, n, all) => {
            const sent = REDIRECTION.exec(w)
            const target = REDIRECTION.exec(all[n - 1] ?? '')
            return sent === null && !(target !== null && target[0].length === (all[n - 1] ?? '').length)
          })
          isRun = SHELLS.has(base(feeds[0])) && given.every(w => w.startsWith('-') && !/^-[a-z]*c$/.test(w))
        }
        waiting.push({ word: markOf(m[2] ?? ''), tabs: m[1] === '-', isRun, isBare: !/["'\\]/.test(m[2] ?? ''), text: [], held: 0 })
        i = HERE_MARK.lastIndex - 1
      }
    }
    size += line.length + 1
  }
  // A text that never ended is text to the end, and what it runs is run all the same.
  for (const open of waiting) expand(open.text)
  return kept.join('\n')
}

// PowerShell's own names for the same three kinds of command, in lower case: PowerShell does not tell cases apart.
const PS_FILE_WORDS = new Set(['get-content', 'gc', 'type', 'set-content', 'add-content', 'out-file', 'get-childitem', 'gci', 'dir', 'get-item', 'gi', 'select-string', 'sls', 'copy-item', 'cpi', 'copy', 'move-item', 'mi', 'move', 'rename-item', 'rni', 'ren', 'new-item', 'ni', 'md', 'test-path', 'resolve-path', 'get-filehash'])
const PS_NEUTRAL_WORDS = new Set(['write-host', 'write-output', 'set-location', 'sl', 'get-location', 'gl', 'start-sleep', 'select-object', 'select', 'where-object', 'where', '?', 'foreach-object', 'foreach', '%', 'sort-object', 'measure-object', 'measure', 'format-table', 'ft', 'format-list', 'fl', 'out-string', 'out-null'])
const PS_NET_WORDS = new Set(['invoke-webrequest', 'iwr', 'invoke-restmethod', 'irm', 'test-connection', 'test-netconnection', 'resolve-dnsname', 'start-bitstransfer'])
/** PowerShell's commands known by name beside those, for the label of a line with no description; in lower case. */
const PS_COMMON_WORDS = new Set(['get-process', 'stop-process', 'start-process', 'get-date', 'get-command', 'get-help', 'get-member', 'get-service', 'get-variable', 'set-variable', 'remove-item', 'ri', 'del', 'rd', 'rmdir', 'clear-host', 'cls', 'convertto-json', 'convertfrom-json', 'convertto-csv', 'convertfrom-csv', 'import-csv', 'export-csv', 'import-module', 'join-path', 'split-path', 'compare-object', 'group-object', 'tee-object', 'new-object', 'write-error', 'write-warning', 'write-verbose', 'out-host', 'invoke-expression', 'iex', 'invoke-command', 'start-job', 'get-job', 'receive-job', 'wait-job', 'expand-archive', 'compress-archive', 'pwsh', 'powershell', 'cmd'])
const PS_KNOWN_WORDS = new Set([...PS_FILE_WORDS, ...PS_NEUTRAL_WORDS, ...PS_NET_WORDS, ...PS_COMMON_WORDS])

/**
 * A command being read: its text so far, the quote open in it, and what closes it when it stands inside another.
 * `array` marks the list of a bash array, `name=(a b c)`, with the brackets open inside it: its words are values,
 * not the command, so the list is read to its `)` and taken out of the command it stands in. A deep reading keeps
 * the list as a piece of its own, so that `cmd=(curl -s …); "${cmd[@]}"` is still found, and a command run inside it,
 * `$(…)`, is taken out as anywhere else.
 * `brace` is where the `${…}` being read ends, and which characters in it are its own text: none of them parts two
 * commands or two words, or begins a comment.
 * `isInner` says that it is run for the words of another command: in `$(…)`, in backticks, in `<(…)` or `>(…)`, and in
 * the brackets of such a one. A sum, `$((…))`, and the list of an array run nothing themselves.
 */
type Reading = { text: string; quote: '' | '"' | "'" | '$'; close: '' | ')' | '`' | '}'; isInner: boolean; array?: number; brace?: { end: number; own: RegExp } }

/** What parts commands or words, or begins a comment, outside `${…}` and never in it. */
const IN_BRACES = /[\s#;|&()<>]/
/** The same in a plain reading, when the braces hold a command: the commands in it are parted as they are in `$(…)` anywhere. */
const IN_BRACES_WITH_A_COMMAND = /[ \t#<>]/

/** What stands right before the `(` of an array: `name=` or `name+=` at a word's start. */
const BEFORE_AN_ARRAY = /(?:^|[\s;&|({])[A-Za-z_]\w*\+?=$/
/** How much of the text before a `(` is looked at for that name, so that a long line costs no more for its brackets. */
const ARRAY_NAME_ROOM = 120

/**
 * A shell line cut into its commands. `&&`, `||`, `;`, `|`, `&` and a line's end part two commands only outside
 * quotes: in `grep -E "a|b" f` the `|` is the pattern's. A backslash keeps the character after it (in PowerShell a
 * backtick does), and a comment runs to the end of its line and is no command.
 * `deep` also takes out each command run inside another, in `$(…)`, backticks or brackets, as a command of its own.
 * Double quotes do not stop those from running; single quotes do.
 * `ends`, when given, gets the mark that ended each piece, in step with them: a `case` is read by its `;;` and its `|`.
 * `inner` gets, in step too, whether each piece is run for the words of another command: see `Reading`.
 */
function pieces(line: string, deep: boolean, powershell: boolean, ends?: string[], inner?: boolean[]): string[] {
  const out: string[] = []
  const open: Reading[] = [{ text: '', quote: '', close: '', isInner: false }]
  const escape = powershell ? '`' : '\\'
  const cut = (reading: Reading, mark = ''): void => {
    out.push(reading.text)
    ends?.push(mark)
    inner?.push(reading.isInner)
    reading.text = ''
  }
  // Whether the character before was escaped or closed a command run inside another: the text then ends with a space
  // that the line does not have, and a `#` after it begins no comment.
  let glued = false
  for (let i = 0; i < line.length; i++) {
    const top = open[open.length - 1] as Reading
    const c = line[i] ?? ''
    const next = line[i + 1] ?? ''
    const wasGlued = glued
    glued = false
    if (top.quote === "'") {
      top.text += c
      if (c === "'") top.quote = ''
      continue
    }
    // Backticks inside backticks are written with a backslash: each one begins or ends a command of its own.
    if (deep && !powershell && c === '\\' && next === '`' && open.some(reading => reading.close === '`')) {
      cut(top)
      glued = true
      i++
      continue
    }
    // A backslash at a line's end joins the two lines.
    if (c === '\\' && next === '\n' && !powershell) {
      top.text += ' '
      i++
      continue
    }
    if (c === escape || (c === '\\' && top.quote === '$')) {
      top.text += c + next
      glued = true
      i++
      continue
    }
    const inside = deep && c === '$' && next === '(' ? ')' : deep && c === '`' && !powershell && top.close !== '`' ? '`' : ''
    const isSum = inside === ')' && line[i + 2] === '('
    if (top.quote !== '') {
      if ((top.quote === '$' && c === "'") || (top.quote === '"' && c === '"')) top.quote = ''
      if (top.quote === '"' && inside !== '') {
        open.push({ text: '', quote: '', close: inside, isInner: !isSum })
        if (inside === ')') i++
        top.text += ' '
      } else top.text += c
      continue
    }
    if (c === '"' || c === "'") {
      top.quote = c
      top.text += c
    } else if (c === '$' && next === "'" && !powershell) {
      top.quote = '$'
      top.text += "$'"
      i++
    } else if (c === '$' && next === '{' && !powershell) {
      // Asked once for the outermost: one inside it ends before it does.
      if (i > (top.brace?.end ?? -1)) {
        const end = braceEnd(line, i + 2)
        top.brace = end < 0 ? undefined : { end, own: !deep && /\$\(|`/.test(line.slice(i, end)) ? IN_BRACES_WITH_A_COMMAND : IN_BRACES }
      }
      top.text += '${'
      i++
    } else if (top.brace !== undefined && i < top.brace.end && inside === '' && top.brace.own.test(c)) top.text += '_'
    else if (c === '#' && !wasGlued && /^$|\s$/.test(top.text.slice(-1))) {
      while (i + 1 < line.length && line[i + 1] !== '\n') i++
    } else if (top.array !== undefined && c === '\n') top.text += ' '
    else if (top.array !== undefined && inside === '' && c === '(' && !deep) top.array++
    else if (top.array !== undefined && c === ')' && top.array > 0) top.array--
    else if (top.array !== undefined && c === ')') {
      // The list ends, and the command goes on after it.
      if (deep) cut(top)
      open.pop()
      ;(open[open.length - 1] as Reading).text += ' '
    } else if (top.array !== undefined && (c === ';' || c === '|' || c === '&')) {
      // No list holds one of these bare: this was no array. Its text goes back where it stood, and the mark is read again.
      open.pop()
      ;(open[open.length - 1] as Reading).text += `(${top.text}`
      i--
    } else if (c === '(' && inside === '' && !powershell && top.text.endsWith('=') && BEFORE_AN_ARRAY.test(top.text.slice(-ARRAY_NAME_ROOM)))
      open.push({ text: '', quote: '', close: ')', isInner: false, array: 0 })
    // `>|` writes over a file that `noclobber` guards: a redirection, and no pipe.
    else if (c === '\n' || c === ';' || (c === '|' && line[i - 1] !== '>')) cut(top, c)
    else if (c === '&' && (next === '&' || !powershell)) {
      // `2>&1` and `&>file` send output somewhere; they end no command.
      if (next !== '&' && (next === '>' || /[<>]/.test(line[i - 1] ?? ''))) top.text += c
      else cut(top, c)
    } else if (inside !== '' || (deep && (c === '(' || (powershell && c === '{')))) {
      // A PowerShell script block, `{ … }`, runs what it holds: `ForEach-Object { … }`, `& { … }`, `if (…) { … }`.
      const isInner = inside !== '' ? !isSum : top.isInner || (c === '(' && /[<>]/.test(line[i - 1] ?? ''))
      open.push({ text: '', quote: '', close: inside === '`' ? '`' : c === '{' ? '}' : ')', isInner })
      if (inside === ')') i++
      top.text += ' '
    } else if (deep && (c === ')' || (c === '`' && !powershell) || (c === '}' && powershell))) {
      cut(top)
      glued = true
      // A `)` that closes nothing is a `case` pattern's: what follows it is a command.
      if (top.close === c && open.length > 1) open.pop()
    } else top.text += c
  }
  // A list never closed was no array: its text stays with the command it stood in.
  for (let n = open.length - 1; n > 0; n--) {
    const reading = open[n] as Reading
    if (reading.array === undefined) continue
    ;(open[n - 1] as Reading).text += `(${reading.text}`
    open.splice(n, 1)
  }
  for (const reading of open) cut(reading)
  return out
}

/** A piece's words, cut at spaces outside quotes, so that "C:\Program Files\Git\cmd\git.exe" stays one word. */
const WORDS = /(?:\\[\s\S]|\$'(?:[^'\\]|\\[\s\S])*'?|[^\s"'\\]|"(?:[^"\\]|\\[\s\S])*"?|'[^']*'?)+/g
/** PowerShell's words: there a backslash is a path's and nothing more. */
const PS_WORDS = /(?:[^\s"']|"[^"]*"?|'[^']*'?)+/g

/**
 * A redirection to `/dev/tcp/host/port` or `/dev/udp/host/port`: there is no such file, the shell opens the connection
 * itself. Gone through part by part, so that the same words in quotes are a text, and after `<<<` too.
 */
const TO_A_HOST = /\\[\s\S]|<<<\s*|[<>][&|>]?[ \t]*["']?(\/dev\/(?:tcp|udp)\/)|\$'(?:[^'\\]|\\[\s\S])*'?|"(?:[^"\\]|\\[\s\S])*"?|'[^']*'?|[^\\<>$"']+|[\s\S]/g
/** Such a connection as a command of its own, in a deep reading: a word that no command can have for a name. */
const CONNECTION = '<>'
const connects = (part: string): boolean => {
  if (!/\/dev\/(?:tcp|udp)\//.test(part)) return false
  for (const found of part.matchAll(TO_A_HOST)) if (found[1] !== undefined) return true
  return false
}

/** Whether a word ends with a `)` that nothing in it opened, quoted text aside: `ls)` and `$(date))` do, `$(date)` and `"a)"` do not. */
const closesMore = (word: string): boolean => closedBy(word) > 0
/** How many `)` at a word's end close more than the word opened, quoted text aside: 1 for `ls)`, 2 for `x))`, 1 for `$(date))`, 0 for `$(date)`. */
const closedBy = (word: string): number => {
  if (!word.endsWith(')')) return 0
  const bare = word.replace(/\\[\s\S]|"(?:[^"\\]|\\[\s\S])*"?|'[^']*'?/g, '_')
  let last = 0
  while (last < bare.length && bare[bare.length - 1 - last] === ')') last++
  return Math.max(0, Math.min(last, bare.split(')').length - bare.split('(').length))
}

/**
 * The words of each command in a shell line, leading assignments taken off. Quotes stay: a quoted word is an argument.
 * `deep` adds each command run inside another: see `pieces`; and each connection the shell opens itself: see `connects`.
 * `inner`, when given, gets those of them that are run for the words of another command.
 */
function segments(command: string, deep = false, constructs = false, powershell = false, inner?: Set<string[]>): string[][] {
  // How many subshells stand open: the `(` before a command opens one, and a later command's `)` closes it.
  let subshells = 0
  // How many `case` stand open, and whether what comes next is a pattern: after `in`, and after each `;;`.
  let cases = 0
  let pattern = false
  // A `case` is followed in a plain reading only: a deep one cuts at every `)`, a pattern's too.
  const ends: string[] = []
  const follow = constructs && !deep
  const isInner: boolean[] = []
  const parts = pieces(command, deep, powershell, follow ? ends : undefined, isInner)
  /** The command of a piece that starts where a command may: `do curl x`, `if curl x`, `! curl x`, `(curl x` are what follows. `for u in a b` and `done` run nothing. `end` is the mark that ended the piece. */
  const commandOf = (words: string[], end: string): string[] => {
    // Where the command begins among the words, and its first word if a `(` was taken off it. The words are gone
    // through by their place and cut once at the end: a line of nothing but `(` or `!` costs its length, not its square.
    let at = 0
    let first: string | undefined
    for (;;) {
      const head = first ?? words[at] ?? ''
      // `if X=1 curl x`: the assignment stands after the word, and the command after the assignment.
      if (BEFORE_A_COMMAND.has(head)) [at, first] = [start(words, at + 1), undefined]
      // `function name { …` and `name() { …`: the body runs when the function is called, and it is read as the line's own.
      else if (head === 'function' && words.length - at > 2) [at, first] = [at + (words[at + 2] === '()' ? 3 : 2), undefined]
      else if (/^[A-Za-z_][\w.-]*\(\)$/.test(head) && words[at + 1] === '{') [at, first] = [at + 1, undefined]
      else if (/^[A-Za-z_][\w.-]*$/.test(head) && words[at + 1] === '()' && words[at + 2] === '{') [at, first] = [at + 2, undefined]
      else if (head.startsWith('(') && !head.startsWith('((')) {
        subshells++
        if (head.length > 1) first = head.slice(1)
        else [at, first] = [at + 1, undefined]
      } else break
    }
    let rest = first === undefined ? words.slice(at) : [first, ...words.slice(at + 1)]
    const head = rest[0] ?? ''
    if (follow && head === 'case') {
      // `case $x in a) ls`: what stands after `in` is the first pattern, and the command after its `)`.
      cases++
      pattern = true
      const at = rest.indexOf('in')
      return at < 0 ? [] : patternThen(rest.slice(at + 1), end)
    }
    if (follow && cases > 0 && head === 'esac') cases--
    // `(cd sub; ls)` ends with `ls`, not `ls)`. With no subshell open the `)` is a `case` pattern's and stays.
    rest = rest.flatMap(word => {
      // Counted once a word: how many `)` at its end close more than the word opened, and no more than stand open.
      const off = subshells > 0 ? Math.min(subshells, closedBy(word)) : 0
      subshells -= off
      const w = off > 0 ? word.slice(0, -off) : word
      return w === '' ? [] : [w]
    })
    // A deep reading cuts at a `case` pattern's bracket too, and loses whose the commands after it are: the `case` stays,
    // a command that is known to be neither about files nor on the network.
    return NO_COMMAND.has(rest[0] ?? '') && !(deep && rest[0] === 'case') ? [] : rest
  }
  /**
   * A piece that starts where a `case` pattern may: `a)`, `*)`, `(a)`, or one side of `a|b)`, which the `|` cut off.
   * The pattern is no command; what follows its `)` is. `end` is the mark that ended the piece.
   */
  const patternThen = (words: string[], end: string): string[] => {
    const rest = words[0] === 'in' ? words.slice(1) : words
    if (rest.length === 0) return []
    if (rest[0] === 'esac') {
      pattern = false
      return commandOf(rest, end)
    }
    const first = rest[0] ?? ''
    const own = first.startsWith('(') ? [first.slice(1), ...rest.slice(1)] : rest
    const close = own.findIndex(closesMore)
    // No `)` and a `|` after it: one of a pattern's choices, and the pattern goes on.
    if (close < 0 && end === '|') return []
    pattern = false
    // No `)` and no `|`: this is no pattern after all, and is read as the command it looks like.
    return commandOf(close < 0 ? rest : own.slice(close + 1), end)
  }
  const found = parts
    .map((part, n) => {
      const words = part.match(powershell ? PS_WORDS : WORDS) ?? []
      const i = start(words)
      if (!constructs) return words.slice(i)
      if (follow && cases > 0) {
        // `;;`, `;&` and `;;&` end a branch: an empty piece right after a `;`. The next thing is a pattern.
        if (words.length === 0 && n > 0 && ends[n - 1] === ';' && (ends[n] === ';' || ends[n] === '&')) pattern = true
        if (pattern) return patternThen(words.slice(i), ends[n] ?? '')
      }
      return commandOf(words.slice(i), ends[n] ?? '')
    })
    .filter((words, n) => {
      if (isInner[n] === true) inner?.add(words)
      return words.length > 0
    })
  if (deep && !powershell && parts.some(connects)) found.push([CONNECTION])
  return found
}

/**
 * A command's own name: no quotes and no folder before it. A Windows program loses `.exe`, `.cmd` or `.bat` and its
 * capitals with it, since Windows does not tell `CURL.EXE` from `curl`; any other name keeps its case.
 */
const base = (word = ''): string => {
  const name = slashes(word.replace(/["']/g, '')).split('/').pop() ?? word
  return /\.(?:exe|cmd|bat)$/i.test(name) ? name.replace(/\.(?:exe|cmd|bat)$/i, '').toLowerCase() : name
}

/** A script's name without its ending: `recall-sync.py` is `recall-sync`. */
const stem = (name: string): string => name.replace(/\.[a-z0-9]+$/i, '')

/** A name is the command itself or begins with it and a separator: `recall` names `recall-sync.py`, never `recallable`. */
const named = (name: string, command: string): boolean => {
  const s = stem(name)
  return s === command || (s.startsWith(command) && /^[-_.]/.test(s.slice(command.length)))
}

/** The name a memory command goes by: its own, or the word after it when the person listed that word as a subcommand. */
function memoryLabel(words: string[], setup: Setup, anyCase = false): string {
  const head = base(words[0])
  // PowerShell does not tell cases apart: `Recall` is the `recall` of `memoryCommands`, and `Search` its `search`.
  const isListed = anyCase ? setup.memoryCommands.some(c => c.toLowerCase() === head.toLowerCase()) : setup.memoryCommands.includes(head)
  if (!isListed) return stem(base(RUNNERS.has(head) && words[1] ? words[1] : words[0]))
  const sub = words[1] ?? ''
  if (setup.memorySubcommands.has(sub)) return sub
  return anyCase && setup.memorySubcommands.has(sub.toLowerCase()) ? sub.toLowerCase() : head
}

/** The line of a shell tool. `powershell` adds PowerShell's own command names and reads every name in lower case. */
export function classifyShell(command: string, description: string, setup: Setup, powershell = false): Classified {
  const name = (word?: string): string => (powershell ? base(word).toLowerCase() : base(word))
  /**
   * PowerShell's own piece of a line. It runs a quoted path with `&` and keeps results in `$name = ...`: neither is
   * the command. What is kept may be a command's result, `$r = Invoke-RestMethod …`, and then that is the command;
   * or a value, `$token = "…"`, `$h = @{…}`, `$env:KEY="…"`, and then the piece runs nothing and names nothing. A
   * piece that begins with a quoted word and no `&` is still read for what it may run, so that nothing hides behind
   * it, but that word is a text and gives no name: `texts` keeps such pieces.
   */
  const texts = new Set<string[]>()
  const own = (words: string[], ps = powershell): string[] => {
    if (!ps) return words
    let rest = words
    const first = rest[0] ?? ''
    // `(Get-Content f | Select-String x)`: the bracket groups, and the command stands right after it.
    const ungrouped = (): void => {
      const bare = (rest[0] ?? '').replace(/^\(+/, '')
      if (bare !== (rest[0] ?? '')) rest = bare === '' ? rest.slice(1) : [bare, ...rest.slice(1)]
    }
    if (first.startsWith('$')) {
      // `$name = value`, `$name=value`, `$name += value`: the value is what follows the `=`.
      const at = first.search(/[-+*/]?=/)
      if (at >= 0) {
        const value = first.slice(at).replace(/^[-+*/]?=/, '')
        rest = value === '' ? rest.slice(1) : [value, ...rest.slice(1)]
      } else if (/^[-+*/]?=$/.test(rest[1] ?? '')) rest = rest.slice(2)
      else if (/^[-+*/]?=/.test(rest[1] ?? '')) rest = [(rest[1] ?? '').replace(/^[-+*/]?=/, ''), ...rest.slice(2)]
      // A variable alone, or its method or member: no command.
      else return []
      ungrouped()
      // A command's name is a bare word. Anything else after the `=` is a value.
      if (rest[0] !== '&' && rest[0] !== '.' && !/^[A-Za-z][\w.:\\/-]*$/.test(rest[0] ?? '')) return []
    }
    ungrouped()
    if (rest[0] === '&' || rest[0] === '.') return rest.slice(1)
    if (/^[@{\[]/.test(rest[0] ?? '')) return []
    if (/^["']/.test(rest[0] ?? '')) texts.add(rest)
    return rest
  }
  /**
   * The label of a line the model wrote no description for: the first command's name if it is a command the mod knows
   * or one the person named in the options, and the word `shell` for anything else. The line is read by hand, and a
   * reading can go wrong: a word of a pattern, of a value or of a text may come to stand where a command would. Such a
   * word is in no list, so it is never shown.
   */
  const nameOnly = (word: string | undefined): string => {
    const found = base(word ?? '')
    if (!/^[\p{L}\p{N}_][\p{L}\p{N}_.+-]*$/u.test(found)) return 'shell'
    const isKnown =
      KNOWN_WORDS.has(found) ||
      (powershell && (PS_KNOWN_WORDS.has(found.toLowerCase()) || KNOWN_WORDS.has(found.toLowerCase()))) ||
      setup.memoryCommands.some(c => named(name(found), c)) ||
      [...setup.commandStations.keys()].some(c => named(name(found), c))
    return isKnown ? found : 'shell'
  }
  /**
   * The commands of one piece of a line: its own, each one that `find` is told to run with `-exec`, the one that
   * `docker exec` or `docker run` runs in a container, and in place of `bash -c "…"` or `eval "…"` the commands of
   * the line handed over. A script's name is not a line: `bash deploy.sh`
   * is read no further. Shells inside shells are followed three deep. No more than `FOLLOWED` commands are followed
   * in one line; `spent` says the line held more.
   */
  let followed = 0
  let spent = false
  // Commands read as PowerShell's on a line that is not: the ones handed to `pwsh -Command` from Bash.
  const inPowerShell = new Set<string[]>()
  // Commands run for the words of another one, `cat $(make)`, as the deep reading finds them, and what they run in turn.
  const inner = new Set<string[]>()
  const readFrom = (words: string[], got: string[][]): string[][] => {
    if (inner.has(words)) for (const command of got) inner.add(command)
    return got
  }
  const commands = (words: string[], deep = false, depth = 0, ps = powershell): string[][] => {
    const outer = unwrapped(words, name)
    const head = name(outer[0])
    if (ps) inPowerShell.add(outer)
    if (depth > 0 && ++followed > FOLLOWED) {
      spent = true
      return [outer]
    }
    if (!ps && depth < 3) {
      let line: string | undefined
      if (head === 'eval') line = outer.slice(1).map(textOf).join(' ')
      else if (SHELLS.has(head)) line = handedLine(outer)
      // The line handed over may hold here-documents of its own: their text is no command there either.
      if (line !== undefined) return segments(withoutHereDocuments(line).slice(0, READ), deep, true, false, inner).flatMap(words => readFrom(words, commands(words, deep, depth + 1)))
    }
    if (depth < 3) {
      // A line handed over as a text to PowerShell or to cmd: `iex 'irm x'`, `pwsh -Command "…"`, `cmd /c "…"`. Its
      // commands count beside the one that runs them. A line kept in a variable is not known, and nothing is read.
      const shell = head.toLowerCase().replace(/\.exe$/, '')
      const handed = (line: string, isPs: boolean): string[][] =>
        segments(line.slice(0, READ), deep, false, isPs, inner)
          .flatMap(words => readFrom(words, [own(words, isPs)]))
          .filter(words => words.length > 0)
          .flatMap(words => readFrom(words, commands(words, deep, depth + 1, isPs)))
      const isText = (word?: string): boolean => /^["']/.test(word ?? '')
      if (ps && (shell === 'invoke-expression' || shell === 'iex')) {
        const text = outer.slice(1).map(w => w.replace(/^-command:/i, '')).find(w => !w.startsWith('-'))
        if (isText(text)) return [outer, ...handed(unquoted(text ?? ''), true)]
      }
      // The text may be written onto the flag: `cmd /c"…"`, `pwsh -Command:'…'`.
      const onFlag = shell === 'pwsh' || shell === 'powershell' ? /^-(?:c|command|commandwithargs|cwa)(?::(.+))?$/is : shell === 'cmd' ? /^\/[ck](.+)?$/is : undefined
      const flag = onFlag === undefined ? -1 : outer.findIndex((w, i) => i > 0 && onFlag.test(w))
      const written = flag > 0 ? onFlag?.exec(outer[flag] ?? '')?.[1] : undefined
      if (flag > 0 && (written !== undefined || outer[flag + 1] !== undefined)) {
        const rest = written !== undefined ? [written, ...outer.slice(flag + 1)] : outer.slice(flag + 1)
        const isPs = shell !== 'cmd'
        return [outer, ...(isText(rest[0]) ? handed(unquoted(rest[0] ?? ''), isPs) : commands(own(rest, isPs), deep, depth + 1, isPs))]
      }
    }
    const all = [outer]
    if (head === 'find') {
      // Each `-exec` once, up to its `\;` or `+`. One with no end takes the rest of the words, the later `-exec`
      // among them, and those are read as part of it and not a second time from here.
      for (let i = 1; i < outer.length; i++) {
        if (!/^-(?:exec|execdir|ok|okdir)$/.test(outer[i] ?? '')) continue
        const tail = outer.slice(i + 1)
        const end = tail.findIndex(w => w === '\\;' || unquoted(w) === ';' || w === '+')
        all.push(...commands(end < 0 ? tail : tail.slice(0, end), deep, depth + 1))
        if (end < 0) break
        i += end + 1
      }
    }
    const docker = asDocker(outer, head)
    if (name(docker[0]) === 'docker' && depth < 3) {
      let rest = pastFlags(docker.slice(1), DOCKER_TAKES)
      if (rest[0] === 'compose') rest = pastFlags(rest.slice(1), DOCKER_TAKES)
      if (rest[0] === 'container') rest = rest.slice(1)
      if (rest[0] === 'exec' || rest[0] === 'run') all.push(...commands(insideContainer(rest.slice(1)), deep, depth + 1))
    }
    const runs = RUNS_ANOTHER[head]
    if (runs !== undefined && depth < 3) {
      const rest = pastFlags(outer.slice(1), BEFORE_SUBCOMMAND[head] ?? NO_FLAGS)
      if (rest[0] === runs.by) all.push(...commands(pastFlags(rest.slice(1), runs.takes), deep, depth + 1))
    }
    return all.filter(c => c.length > 0)
  }
  /** Whether a command reaches the network: by its name, or by its name and subcommand. */
  const isNet = (words: string[]): boolean => {
    const asked = asDocker(words, name(words[0]))
    let head = name(asked[0])
    let rest = asked.slice(1)
    if (head === CONNECTION) return true
    if (NET_WORDS.has(head) || ((powershell || inPowerShell.has(words)) && PS_NET_WORDS.has(head.toLowerCase()))) return true
    if (/^(?:python[\d.]*|py)$/.test(head)) {
      const module = pythonModule(rest)
      if (module !== undefined && PY_MODULES.has(module[0])) [head, rest] = module
    }
    // pip3 and pip3.12 are pip.
    if (/^pip[\d.]+$/.test(head)) head = 'pip'
    // The subcommand stands after the command's own flags: `apt-get -y install`, `npm --prefix app install`.
    const past = (): void => {
      if (head !== 'git' && head !== 'docker' && NET_SUBCOMMANDS[head] !== undefined) rest = pastFlags(rest, BEFORE_SUBCOMMAND[head] ?? NO_FLAGS)
    }
    past()
    if (head === 'uv' && rest[0] === 'pip') {
      head = 'pip'
      rest = rest.slice(1)
      past()
      if (rest[0] === 'sync') return true
    }
    // yarn and bundle with no subcommand install.
    if ((head === 'yarn' || head === 'bundle') && rest.length === 0) return true
    if (head === 'git') {
      rest = pastFlags(rest, GIT_TAKES)
      // Asked about one remote, git asks that remote, unless told not to; with none named it lists what it knows.
      if (rest[0] === 'remote' && rest[1] === 'show') return rest.slice(2).some(w => !w.startsWith('-')) && !rest.includes('-n')
      if (rest[0] === 'archive') return rest.some(w => /^--remote(?:=|$)/.test(w))
    }
    if (DATABASE_WORDS.has(head)) return rest.some(w => /^(?:-h|--host(?:=|$)|["']?[a-z][a-z+]*:\/\/)/.test(w))
    // Its flags are its subcommands: `-S x` installs and `-Syu` updates, while `-Ss`, `-Si` and the like read what is here.
    if (head === 'pacman') return rest.some(w => w === '--sync' || /^-S[a-z]*y|^-S[^silgcp]*$/.test(w))
    if (head === 'docker') {
      rest = pastFlags(rest, DOCKER_TAKES)
      if (rest[0] === 'compose') [head, rest] = ['docker compose', pastFlags(rest.slice(1), DOCKER_TAKES)]
      if (rest[0] === 'container') rest = rest.slice(1)
    }
    // A command that runs a package by its name fetches the package when it is not here, and the line does not say
    // whether it is: Network, unless the command is told not to fetch. `docker run` is not one of them: the image is
    // mostly one built here, and what counts is the command in the container. Nor is a build of the project here,
    // `docker build`, `cargo build` or `uv run x.py`, though it may fetch what is missing.
    if (head === 'npx' || head === 'bunx') return !rest.some(w => w === '--no-install' || w === '--no' || w === '--offline')
    // Told to fetch the image whatever is here: `docker run --pull always x`, `docker build --pull .`.
    if (head.startsWith('docker') && rest.some((w, i) => /^--pull=(?:always|true)$/.test(w) || (w === '--pull' && (rest[0] === 'build' || rest[i + 1] === 'always')))) return true
    if (head === 'uv' && rest[0] === 'run') return rest.some(w => /^--with(?:-requirements)?(?:=|$)/.test(w)) && !rest.includes('--offline')
    // `go run` with a version and `deno run` with an address fetch what they run; with a file that is here they do not.
    if (head === 'go' && rest[0] === 'run') return rest.slice(1).some(w => !/^[-./]/.test(w) && /.@[\w.-]+$/.test(w))
    if (head === 'deno' && rest[0] === 'run') return rest.slice(1).some(w => /^["']?(?:https?:|npm:|jsr:)/.test(w))
    const subs = NET_SUBCOMMANDS[head]
    return subs !== undefined && (subs.has(rest[0] ?? '') || subs.has(`${rest[0] ?? ''} ${rest[1] ?? ''}`) || subs.has(`${rest[0] ?? ''} ${rest[1] ?? ''} ${rest[2] ?? ''}`))
  }
  // What is read: the line without the text of its here-documents, and no more than its first part.
  const cut = { short: false }
  const whole = powershell ? command : withoutHereDocuments(command, cut)
  const read = whole.slice(0, READ)
  // More of the line than is read: what stands there is not known.
  const isCutShort = cut.short || whole.length > READ
  const lines = segments(read, false, !powershell, powershell).map(words => own(words)).filter(words => words.length > 0)
  const label = description.trim() || (lines[0] !== undefined && texts.has(lines[0]) ? 'shell' : nameOnly(lines[0]?.[0]))
  const run = lines.flatMap(words => commands(words))
  // The line read a second time, once and only when asked for, cut at every bracket: it has its own count of what it follows.
  let second: string[][] | undefined
  const everywhere = (): string[][] => {
    if (second !== undefined) return second
    followed = 0
    second = segments(read, true, !powershell, powershell, inner)
      .flatMap(words => readFrom(words, [own(words)]))
      .flatMap(words => readFrom(words, commands(words, true)))
    return second
  }
  // The search for the network. It can leave some commands out of the asking.
  const reaches = (left: (words: string[]) => boolean = () => false): boolean => everywhere().some(words => !left(words) && isNet(words))
  // A name the person wrote in an option, as `name` reads a command's: in lower case on a PowerShell line.
  const written = (command: string): string => (powershell ? command.toLowerCase() : command)
  const isMemory = (words: string[]): boolean => {
    const head = name(words[0])
    const script = RUNNERS.has(head) && words[1] ? name(words[1]) : ''
    return setup.memoryCommands.some(c => named(head, written(c)) || named(script, written(c)))
  }
  const remembered = run.find(isMemory)
  if (remembered !== undefined) {
    // A memory command keeps the line on Memory whatever its own name says. Another command on the line that reaches
    // the network takes the line to Network, as it does for a command of `commandStations`: `recall x; curl y` sends
    // something out, and Memory would say it did not.
    if (run.some(words => !isMemory(words) && isNet(words)) || reaches(isMemory)) return { station: 'web', label }
    return { station: 'memory', label: memoryLabel(remembered, setup, powershell) }
  }
  // The station the person put a command on, by the rule `memoryCommands` goes by: found wherever a command is, so
  // behind `sudo`, in a line handed to `bash -c` and in a container as well. Memory was asked first, so it wins.
  const placed = (words: string[]): StationId | undefined => {
    const head = name(words[0])
    const script = RUNNERS.has(head) && words[1] ? name(words[1]) : ''
    for (const [command, station] of setup.commandStations) {
      if (named(head, written(command)) || named(script, written(command))) return station
    }
    return undefined
  }
  const chosen = run.map(placed).find(station => station !== undefined)
  if (chosen !== undefined) {
    // The command stays where it was put, whatever its own name says, and the row keeps its label. Another command
    // on the line that reaches the network still takes the line to Network.
    const isPlaced = (words: string[]): boolean => placed(words) !== undefined
    const elsewhere = run.some(words => !isPlaced(words) && isNet(words)) || reaches(isPlaced)
    return { station: elsewhere ? 'web' : chosen, label }
  }
  if (run.some(isNet) || reaches()) return { station: 'web', label }
  const isNeutral = (head: string): boolean => NEUTRAL_WORDS.has(head) || (powershell && PS_NEUTRAL_WORDS.has(head))
  const isFile = (head: string): boolean => FILE_WORDS.has(head) || (powershell && PS_FILE_WORDS.has(head))
  const real = run.filter(words => !isNeutral(name(words[0])))
  // `cat $(make)` runs `make`: a command inside another's words counts as one beside it does.
  const hidden = everywhere().filter(words => inner.has(words) && !isNeutral(name(words[0])))
  // A line with more behind it than was followed is not known to be about files alone.
  if (!spent && !isCutShort && real.length > 0 && [...real, ...hidden].every(words => isFile(name(words[0])) || placed(words) === 'files')) {
    return { station: isMemoryPath(read, setup) ? 'memory' : 'files', label }
  }
  return { station: 'shell', label }
}
