import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const TEXT_EXTENSIONS = new Set(['.log', '.txt', '.json', '.jsonl', '.ndjson', '.md'])
const SECRET_LINE = /^.*(?:\bmnemonic\b|\bseed(?:\s+phrase)?\b|\b(?:payment|staking)(?:\s+private)?\s+key\b|\bprivate\s+key\b|\bsecret\s+key\b).*$/gim
const PRIVATE_KEY_TOKEN = /\bed25519e_sk[A-Za-z0-9+/=_-]*/gi
const RESIDUAL_SECRET_PATTERNS = [
  /\bed25519e_sk/i,
  /\bmnemonic\s*[:=]\s*(?!\[redacted)/i,
  /\b(?:payment|staking)(?:\s+private)?\s+key\s*[:=]\s*(?!\[redacted)/i,
  /\bseed\s+phrase\s*[:=]\s*(?!\[redacted)/i,
]

export function sanitizeText(text) {
  let redactedLines = 0
  let redactedTokens = 0

  // Strip ANSI color/control sequences first so labels remain detectable.
  const plainText = text.replace(/\u001b\[[0-?]*[ -/]*[@-~]/g, '')
  const lineRedacted = plainText.replace(SECRET_LINE, () => {
    redactedLines += 1
    return '[REDACTED: WALLET SECRET LINE]'
  })

  const safeText = lineRedacted.replace(PRIVATE_KEY_TOKEN, () => {
    redactedTokens += 1
    return '[REDACTED_PRIVATE_KEY]'
  })

  assertNoSecretMaterial(safeText)
  return { text: safeText, redactedLines, redactedTokens }
}

export function assertNoSecretMaterial(text) {
  for (const pattern of RESIDUAL_SECRET_PATTERNS) {
    if (pattern.test(text)) {
      throw new Error('YACI_EVIDENCE_SECRET_REDACTION_INCOMPLETE')
    }
  }
}

async function collectTextFiles(root) {
  const found = []
  const entries = await readdir(root, { withFileTypes: true })

  for (const entry of entries) {
    const absolute = path.join(root, entry.name)
    if (entry.isDirectory()) {
      found.push(...await collectTextFiles(absolute))
    } else if (entry.isFile() && TEXT_EXTENSIONS.has(path.extname(entry.name).toLowerCase())) {
      found.push(absolute)
    }
  }

  return found
}

export async function sanitizeEvidenceDirectory(directory) {
  const root = path.resolve(directory)
  const files = await collectTextFiles(root)
  let redactedLines = 0
  let redactedTokens = 0

  for (const file of files) {
    const buffer = await readFile(file)
    // Do not reinterpret binary material such as transaction CBOR as UTF-8.
    if (buffer.includes(0)) continue

    const original = buffer.toString('utf8')
    const result = sanitizeText(original)
    if (result.text !== original) await writeFile(file, result.text, 'utf8')
    redactedLines += result.redactedLines
    redactedTokens += result.redactedTokens
  }

  return {
    status: 'YACI_EVIDENCE_SANITIZED',
    filesScanned: files.length,
    redactedLines,
    redactedTokens,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const directory = process.argv[2]
  if (!directory) {
    process.stderr.write('USAGE: node sanitize-yaci-logs.mjs <evidence-directory>\n')
    process.exitCode = 2
  } else {
    try {
      const result = await sanitizeEvidenceDirectory(directory)
      process.stdout.write(JSON.stringify(result) + '\n')
    } catch (error) {
      process.stderr.write((error instanceof Error ? error.message : 'YACI_EVIDENCE_SANITIZE_FAILED') + '\n')
      process.exitCode = 1
    }
  }
}
