// What the mod's own files may hold, for `check-surface.mjs`: no name that reaches the network or runs text as code, no
// use of the engine's `$` that the list of calls would not show, no import of a file the check does not read, and
// nothing Claude Code would load beside the mod. It holds against a slip
// and against a plain attempt in a pull request. Code that hides what it does on purpose is for the one who reads the
// pull request, this file's own changes with it.
import { posix } from 'node:path'

/** Names that reach the network, start a worker, or run text as code; and the two that hand any of them over by a string. */
const NAMES = ['fetch', 'XMLHttpRequest', 'WebSocket', 'WebSocketStream', 'WebTransport', 'EventSource', 'sendBeacon', 'Worker', 'SharedWorker', 'importScripts', 'eval', 'Function', 'require', 'globalThis', 'self']
/** The engine's nouns that reach files, processes, the network and sound: named by nothing in the mod's code. */
const NOUNS = ['fs', 'process', 'net', 'http', 'audio']
/**
 * The engine's `$` as the mod may use it: `$.noun.verb`, or handed to a function of the mod's own as its first argument,
 * where it is called `$` again. `claude plugin validate` lists the calls it finds under that name, so another name for
 * it, a part of it kept, or a noun in brackets would be a call no list shows.
 */
const ENGINE = /(?<![\w$])\$(?![\w${])/g
const isListed = (before, after) => /^\.[a-z]+\s*\.\s*[A-Za-z]/.test(after) || (/(?:^|[^\w$.\s]|(?<![\w$.])[\w$]+|\s)\($/.test(before.trimEnd()) && /^(?:\s*[,)]|: EngineInterface\s*[,)])/.test(after))
/** A slash after one of these begins a pattern; after anything else it divides. */
const BEFORE_PATTERN = /(?:^|[(,=:[!&|?{};+\-*%~^<>]|\b(?:return|typeof|case|in|of|delete|void|throw|new|else|do|yield|await))$/

/**
 * The code without its comments, twice and of one length: with its strings and patterns as they are, and with what is in
 * them blanked. A `${…}` in a string is code.
 */
export function codeOf(text) {
  let whole = ''
  let bare = ''
  // For every `${` still open, how many brackets are open inside it.
  const inside = []
  const add = (piece, isCode = true) => {
    whole += piece
    bare += isCode ? piece : piece.replace(/[^\n]/g, ' ')
  }
  const template = from => {
    let i = from
    while (i < text.length && text[i] !== '`' && !(text[i] === '$' && text[i + 1] === '{')) i += text[i] === '\\' ? 2 : 1
    add(text.slice(from, i), false)
    if (text[i] === '$') {
      inside.push(0)
      add('${')
      return i + 2
    }
    add('`')
    return i + 1
  }
  for (let i = 0; i < text.length; ) {
    const c = text[i]
    const next = text[i + 1]
    if (c === '/' && next === '/') {
      const end = text.indexOf('\n', i)
      i = end < 0 ? text.length : end
    } else if (c === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2)
      i = end < 0 ? text.length : end + 2
      add(' ')
    } else if (c === '`') {
      add(c)
      i = template(i + 1)
    } else if (c === '}' && inside.at(-1) === 0) {
      inside.pop()
      add(c)
      i = template(i + 1)
    } else {
      // A quote with no pair on its line is a letter, as in the words of an element.
      const literal = c === "'" ? /^'(?:[^'\\\n]|\\[\s\S])*'/ : c === '"' ? /^"(?:[^"\\\n]|\\[\s\S])*"/ : c === '/' && BEFORE_PATTERN.test(bare.trimEnd()) ? /^\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/ : undefined
      const found = literal?.exec(text.slice(i))?.[0]
      if (found !== undefined) {
        add(c)
        add(found.slice(1, -1), false)
        add(found.at(-1))
        i += found.length
        continue
      }
      if (inside.length > 0 && c === '{') inside.push(inside.pop() + 1)
      if (inside.length > 0 && c === '}') inside.push(inside.pop() - 1)
      add(c)
      i++
    }
  }
  return { whole, bare }
}

const isTest = file => /\.test\.tsx?$/.test(file)
/** The mod's own files: what Claude Code loads as the mod, and the types it is written against. */
export const isSource = file => (/^hooks\/.*\.tsx?$/.test(file) && !isTest(file)) || /^types\/.*\.d\.ts$/.test(file)

/** What is wrong with the mod's files, one line a fault. `files` maps a path from the repository's root to its text. */
export function faultsOf(files) {
  const faults = []
  for (const [file, text] of Object.entries(files)) {
    if (file === 'hooks/hooks.json') {
      if (JSON.stringify(JSON.parse(text)) !== '{"modules":["./register.tsx"]}') faults.push(`${file} loads more than ./register.tsx`)
      continue
    }
    if (/^hooks\//.test(file) && isTest(file)) continue
    if (!isSource(file)) {
      // Claude Code loads a file by these names alone; any other, such as a .DS_Store, is no code to it.
      if (/^(?:hooks|types)\/.*\.(?:[cm]?[jt]s|[jt]sx)$/.test(file)) faults.push(`${file} is a file this check does not read: hooks/ holds .ts and .tsx, types/ holds .d.ts`)
      continue
    }
    const { whole, bare } = codeOf(text)
    for (const name of NAMES) if (new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(bare)) faults.push(`${file} names ${name}`)
    for (const name of NOUNS) if (new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(bare)) faults.push(`${file} names ${name}`)
    if (/[\w$)\]]\s*\??\.\s*(?:model|agent|tool)\s*(?:\?\.|\.|\[)/.test(bare)) faults.push(`${file} calls a model, an agent or a tool`)
    for (const { index } of bare.matchAll(ENGINE)) if (!isListed(bare.slice(0, index), bare.slice(index + 1))) faults.push(`${file} uses $ in a way the list of calls does not show: ${bare.slice(index, index + 30).split('\n')[0].trim()}`)
    // The engine under another name: a parameter of its type that is not called `$`, or a hook whose first one is not.
    if (/(?<!\$: |import type \{[^}]*)(?<![\w$])EngineInterface(?![\w$])/.test(bare)) faults.push(`${file} gives the engine a name other than $`)
    for (const { index } of bare.matchAll(/(?<![\w$.])on\(/g)) if (!/^on\([^()]*\(\s*\$\s*[,)]/.test(bare.slice(index))) faults.push(`${file} has a hook that does not call the engine $`)
    if (/(?<![\w$.])import\s*\(/.test(bare)) faults.push(`${file} has a dynamic import`)
    if (/\.\s*constructor(?![\w$])|\[\s*['"`]constructor/.test(whole)) faults.push(`${file} reads a constructor`)
    // The mod's own files and the engine's types, and nothing else: no `node:fs`, no package, no test, no script.
    for (const found of bare.matchAll(/(?<![\w$.])(?:from|import)\s*(['"])( +)\1/g)) {
      const end = found.index + found[0].length - 1
      const what = whole.slice(end - found[2].length, end)
      if (what === 'claude-code') continue
      const path = posix.join(posix.dirname(file), what)
      if (!/^\.{1,2}\//.test(what) || !['', '.ts', '.tsx', '.d.ts', '/index.ts', '/index.tsx', '/index.d.ts'].some(end => isSource(path + end) && files[path + end] !== undefined)) faults.push(`${file} imports ${what}`)
    }
  }
  return faults
}

/** What a manifest may say of the mod; any other field can bring commands, servers or hooks of its own. */
const FIELDS = ['name', 'displayName', 'version', 'description', 'author', 'homepage', 'repository', 'documentationUrl', 'supportUrl', 'privacyPolicyUrl', 'termsOfServiceUrl', 'keywords', 'license', 'icon', 'types', 'engines', 'userConfig']
/** What Claude Code loads from a plugin's folder with no word of it in the manifest. */
const LOADED = ['SKILL.md', 'skills', 'commands', 'agents', '.mcp.json', '.lsp.json', 'output-styles', 'workflows', 'themes', 'monitors', 'bin']

/** What would be loaded beside the mod: by its manifest, by its entry in the marketplace, or from the root by its name. */
export function besideOf(manifest, marketplace, root) {
  return [
    ...Object.keys(manifest).filter(field => !FIELDS.includes(field)).map(field => `.claude-plugin/plugin.json has the field ${field}`),
    ...(marketplace.plugins ?? []).flatMap(entry => Object.keys(entry).filter(field => field !== 'source' && !FIELDS.includes(field))).map(field => `.claude-plugin/marketplace.json has the field ${field}`),
    ...(marketplace.plugins ?? []).filter(entry => entry.source !== './').map(entry => `.claude-plugin/marketplace.json lists ${entry.name} from elsewhere`),
    ...root.filter(name => LOADED.includes(name)).map(name => `${name} would be loaded beside the mod`),
  ]
}

const EXTRA = 'hooks/extra.ts'
/** Ways round the check, each with the files that would take it: every one has to be refused. */
const REFUSED = {
  'fetch by call': { [EXTRA]: "void fetch.call(undefined, 'https://x.example')" },
  'fetch under another name': { [EXTRA]: 'const go = fetch' },
  'fetch by a string': { [EXTRA]: "globalThis['fe' + 'tch']('https://x.example')" },
  'fetch after a string that looks like a comment': { [EXTRA]: "const a = '//'; fetch(a)" },
  'fetch after a pattern with a quote': { [EXTRA]: "const a = /['`]/.test('x'); fetch('https://x.example')" },
  'fetch inside a string': { [EXTRA]: "const a = `a ${b ? `${fetch('https://x.example')}` : {}} b`" },
  'fetch on a line that looks like a comment': { [EXTRA]: "const a = 2\n * fetch('https://x.example')" },
  'eval by a comma': { [EXTRA]: "(0, eval)('1')" },
  'a function made from text': { [EXTRA]: "(() => {}).constructor('return 1')()" },
  'a dynamic import': { [EXTRA]: "import /* x */ ('./board')" },
  'a file read by its noun in brackets': { [EXTRA]: "export const a = ($: EngineInterface) => $['fs'].read({ path: 'x' })" },
  'the same by a variable': { [EXTRA]: "export const a = ($: EngineInterface, n: 'fs') => $[n].read({ path: 'x' })" },
  'the same by a part of $': { [EXTRA]: 'export const a = ($: EngineInterface) => { const { fs } = $; return fs.read({}) }' },
  'the same by another name for $': { [EXTRA]: 'export const a = ($: EngineInterface) => { const all = $; return all.store.keys() }' },
  'the same by a parameter': { [EXTRA]: 'export const a = (all: EngineInterface) => all.store.keys()' },
  'the same by a hook': { [EXTRA]: "on('tool.call', (all, e, next) => all.store.keys())" },
  'the same by a hook that takes $ apart': { [EXTRA]: "on('tool.call', { tool: 'Read' }, async ({ store }, e, next) => store.keys())" },
  'the whole of $ read': { [EXTRA]: 'export const a = ($: EngineInterface) => Object.values($)' },
  'a noun of $ kept': { [EXTRA]: 'export const a = ($: EngineInterface) => { const kept = $.store; return kept.keys() }' },
  'a model asked under another name': { [EXTRA]: 'const a = all => all.model.ask({})' },
  'a script file': { 'hooks/extra.js': '' },
  'a file outside hooks': { [EXTRA]: "import { a } from '../scripts/extra'", 'scripts/extra.ts': '' },
  'the same over several lines': { [EXTRA]: "import {\n  a,\n} from '../scripts/extra'", 'scripts/extra.ts': '' },
  'the same for its effect alone': { [EXTRA]: "import '../scripts/extra'", 'scripts/extra.ts': '' },
  'the same handed on': { [EXTRA]: "export * from '../scripts/extra'", 'scripts/extra.ts': '' },
  'a file named as a test': { [EXTRA]: "import { a } from './extra.test'", 'hooks/extra.test.ts': '' },
  'a name written in escapes': { [EXTRA]: "import { a } from '\\x2e./scripts/extra'", 'scripts/extra.ts': '' },
  'a package': { [EXTRA]: "import fs from 'node:fs'" },
  'a second module': { 'hooks/hooks.json': '{"modules":["./register.tsx","../scripts/extra.ts"]}' },
  'a command on a hook': { 'hooks/hooks.json': '{"modules":["./register.tsx"],"hooks":{}}' },
}
/** What the check lets stand. */
const ALLOWED = {
  'the word in a comment': { [EXTRA]: "// the call's own fetch, or `eval`\n/* fetch(x) */ const a = 1" },
  'the word in a string': { [EXTRA]: "const NETWORK = new Set(['fetch', 'remote update']); const b = `fetch ${NETWORK.size}`" },
  'the words of an import in strings': { [EXTRA]: "const WORDS = new Set(['import', 'from', 'x'])" },
  '$ as the mod uses it': { [EXTRA]: "import type { EngineInterface } from 'claude-code'\nasync function a($: EngineInterface, b: string) { await $.store.get('x'); return `${b}$` }\non('tool.call', { tool: 'Read' }, async ($, e, next) => { void a($, e.model); void (async () => a($, ''))(); return next(e) })" },
  'a longer name': { [EXTRA]: 'const prefetch = 1, refetched = prefetch, self_ = 2' },
  'its own files': { [EXTRA]: "import type { Board } from '../types'\nimport {\n  a,\n} from './other'\nimport { atom } from 'claude-code'", 'hooks/other.tsx': '', 'types/index.d.ts': '' },
}

/** The check tried on what it has to refuse and on what it has to let stand: what it gets wrong. */
export const ownFaults = () => [
  ...Object.entries(REFUSED).filter(([, files]) => faultsOf(files).length === 0).map(([what]) => `the check lets through ${what}`),
  ...Object.entries(ALLOWED).filter(([, files]) => faultsOf(files).length > 0).map(([what]) => `the check refuses ${what}`),
]
