// The agents Orca can run, by the id it reports.
const NAMES = {
  claude: 'Claude',
  codex: 'Codex',
  grok: 'Grok',
  gemini: 'Gemini',
  antigravity: 'Antigravity',
  opencode: 'OpenCode',
  cursor: 'Cursor',
  copilot: 'Copilot',
  amp: 'Amp',
  kimi: 'Kimi',
  qwen: 'Qwen',
  goose: 'Goose',
  cline: 'Cline',
  kiro: 'Kiro',
  pi: 'Pi',
  devin: 'Devin',
  codebuddy: 'CodeBuddy',
  qoder: 'Qoder',
  mimo: 'MiMo Code'
}

/** "opencode2" and "claude-code" are the same makers as "opencode" and "claude". */
export function agentKey(kind) {
  const id = String(kind ?? '').toLowerCase()
  return Object.hasOwn(NAMES, id) ? id : (Object.keys(NAMES).find((key) => id.startsWith(`${key}-`) || id === `${key}2`) ?? null)
}

/** The agent that runs a model, for one that is only known by its model. */
export const kindOfModel = (model) => (/^(gpt|codex|o\d)/i.test(model ?? '') ? 'codex' : agentKey(model))

export function agentName(kind) {
  const key = agentKey(kind)
  const id = String(kind ?? '')
  return key ? NAMES[key] : id ? id[0].toUpperCase() + id.slice(1) : 'Agent'
}
