// Reads what an agent reported about itself: time left, planned tools, and the step it is on.
// Example: "ETA 40m @14:20 | tools: Chrome, Python | Building the login form"
// The clock time says when the estimate was made; a dispatched worker's note does not need it.

const HOUR = '(?:个半?小时|小时|钟头|hours?|hrs?|h)'
const MIN = '(?:分钟|分|minutes?|mins?|m)'
const NUM = '(\\d+(?:\\.\\d+)?)'
const DURATION = `(?:${NUM}\\s*${HOUR}(?![a-z])(?:\\s*(?:and\\s*)?${NUM}\\s*${MIN}(?![a-z]))?|${NUM}\\s*${MIN}(?![a-z])|(半)\\s*个?小时)`
const ABOUT = '(?:约|大约|大概|about|around|~|≈)?\\s*'
const LEAD = '(?:ETA|预计(?:还要|还需|还有|需要|剩余|用时)?|大概还要|还要|还需|剩余|remaining|time left)'

// A progress note is written for this purpose, so "~5m" is enough there.
const LOOSE = new RegExp(`(?:${LEAD}\\s*[:：]?\\s*${ABOUT}|[~≈约]\\s*)${DURATION}(?:\\s*(?:left|remaining|后完成|左右))?`, 'i')
// A chat message is prose, so only an explicit "ETA:" counts.
const STRICT = new RegExp(`\\bETA\\s*[:：]\\s*${ABOUT}${DURATION}`, 'i')
const TOOLS = /(?:\btools?|工具)\s*[:：]\s*([^\n|｜;；。]+)/i

const ALIASES = [
  ['chrome', /chrome|browser|浏览器/i],
  ['search', /search|web|搜索|上网|internet/i],
  ['python', /python|\bpy\b/i],
  ['xcode', /xcode|simulator|模拟器|\bswift\b/i],
  ['draw', /image_?gen|(generate|make|create) images?|\bdraw\b|生成图片|生图|画图/i],
  ['image', /image|photo|screenshot|图片|截图/i],
  ['edit', /edit|write|编辑|改文件|写文件|改代码/i],
  ['read', /read|阅读|读文件/i],
  ['shell', /terminal|shell|bash|终端|命令/i],
  ['agents', /sub-?agent/i],
  ['git', /^(git|gh|github)\b/i],
  ['codex', /^codex\b/i],
  ['claude', /^claude\b/i],
  ['grok', /^grok\b/i],
  ['gemini', /^gemini\b/i]
]

function minutes(match) {
  const [h, m, only, half] = match.slice(-4)
  if (half) return 30
  if (h !== undefined) return Number(h) * 60 + Number(m ?? 0)
  return Number(only)
}

export function toolFromName(name) {
  const text = String(name).trim()
  const known = ALIASES.find(([, pattern]) => pattern.test(text))
  return known ? known[0] : text.slice(0, 20)
}

/** @returns {{ minutes: number | null, clock: string | null, tools: string[], text: string }} */
export function parseReport(value, { strict = false } = {}) {
  const source = String(value ?? '')
  const eta = source.match(strict ? STRICT : LOOSE)
  const tools = strict && !eta ? null : source.match(TOOLS)
  const clock = eta ? source.slice(eta.index + eta[0].length).match(/^\s*[@＠]\s*(\d{1,2}[:：]\d{2})/) : null
  let text = source
  if (clock) text = text.replace(clock[0], '')
  if (eta) text = text.replace(eta[0], ' ')
  if (tools) text = text.replace(tools[0], ' ')
  text = text
    .split(/[|｜\n]/)
    .map((part) => part.replace(/\s+(?=[:：,，。;；])/g, '').replace(/[（(]\s*[)）]/g, '').replace(/^[\s,，;；。.·:：-]+|[\s,，;；·:：-]+$/g, ''))
    .filter(Boolean)
    .join(' · ')
  const left = eta ? minutes(eta) : null
  return {
    minutes: left !== null && Number.isFinite(left) && left > 0 ? left : null,
    clock: clock ? clock[1].replace('：', ':') : null,
    tools: tools ? [...new Set(tools[1].split(/[,，、/]+/).map((t) => t.trim()).filter(Boolean).map(toolFromName))] : [],
    text
  }
}

/** The kind of tool an agent is running, from the tool call Orca reports. */
export function toolFromCall(name, input) {
  if (!name) return null
  const tool = String(name)
  const args = String(input ?? '')
  if (/chrome|browser|playwright/i.test(tool)) return 'chrome'
  if (/web_?-?(search|fetch)/i.test(tool)) return 'search'
  if (/image_?gen|generate_?image/i.test(tool)) return 'draw'
  if (/view_?image/i.test(tool) || (/^read$/i.test(tool) && /\.(png|jpe?g|gif|webp|heic)\b/i.test(args))) return 'image'
  if (/^(bash|shell|exec|local_shell|exec_command|run_command|unified_exec)/i.test(tool)) {
    // Another agent run from the terminal, only where a command can start: paths mention these names too.
    const other = args.match(/(?:^|["';&|(\n]\s*)(codex|claude|grok|gemini)\s+\S/)
    if (other) return other[1]
    if (/\b(xcodebuild|xcrun|simctl|swift)\b/.test(args)) return 'xcode'
    if (/\b(python3?|pytest|pip3?|uv)\b/.test(args)) return 'python'
    return 'shell'
  }
  if (/edit|write|patch|str_replace/i.test(tool)) return 'edit'
  if (/^(read|grep|glob|ls|list|view|search)/i.test(tool)) return 'read'
  if (/^(agent|task)$/i.test(tool)) return 'agents'
  const mcp = tool.match(/^mcp__(.+?)__/)
  return (mcp ? mcp[1].replace(/^claude_ai_/, '').replace(/_/g, ' ') : tool).slice(0, 20)
}
