// The relay's env file (${LINES_ENV:-~/.config/lines/relay.env}, mode 600): KEY=VALUE lines. Values are never printed.
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname } from 'node:path'

export const ENV_FILE = process.env.LINES_ENV ?? `${homedir()}/.config/lines/relay.env`

export const parseEnv = (text: string): Record<string, string> => Object.fromEntries(
  text.split('\n').filter(l => l.includes('=')).map(l => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).trim()]))

// Reads LINES_TOKEN; makes the file (and its directory, mode 700) with a random token when there is none.
export function loadToken(file = ENV_FILE): string {
  let text = existsSync(file) ? readFileSync(file, 'utf8') : ''
  if ((parseEnv(text).LINES_TOKEN ?? '').length < 32) {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
    text = text.split('\n').filter(l => l && !l.startsWith('LINES_TOKEN=')).concat('LINES_TOKEN=' + randomBytes(32).toString('hex')).join('\n') + '\n'
    writeFileSync(file, text, { mode: 0o600 })
    console.log('relay.env: new LINES_TOKEN (rebuild the phone app)')
  }
  chmodSync(file, 0o600)
  return parseEnv(text).LINES_TOKEN
}
