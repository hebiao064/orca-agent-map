// Hides what looks like a secret before any text leaves the worker or is stored.
const MASK = '•••'
const digits = (text) => (text.match(/\d/g) ?? []).length

export function redact(value) {
  return String(value ?? '')
    .replace(/-----BEGIN [^-]+-----[\s\S]*?(?:-----END [^-]+-----|$)/g, MASK)
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s)>\]，。；]+/gi, MASK)
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, MASK)
    .replace(/\b(?:sk|pk|rk|ghp|gho|ghs|ghu|github_pat|glpat|xox[abprs]|hf|npm|AKIA|ASIA|AIza|ya29|eyJ)[-_.]?[A-Za-z0-9_.\-]{12,}/g, MASK)
    .replace(/((?:password|passwd|pwd|secret|token|api[_ -]?key|access[_ -]?key|密码|密钥|口令|验证码)["']?\s*(?:[:=：]|是|为|\bis\b)\s*["']?)[^\s"',，。;；|]+/gi, `$1${MASK}`)
    .replace(/\bBearer\s+\S+/gi, `Bearer ${MASK}`)
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?\b/g, MASK)
    .replace(/\b(?:[\w-]+\.)+(?:com|net|org|io|dev|app|cloud|cn|co|ai|internal|local)(?::\d+)?\b/gi, MASK)
    .replace(/[A-Za-z0-9+/]{40,}={0,2}/g, (run) => (digits(run) > 3 && /[a-z]/.test(run) && /[A-Z]/.test(run) ? MASK : run))
    .replace(/\b[A-Za-z0-9_]{28,}\b/g, (run) => (digits(run) > 3 ? MASK : run))
    .replace(/(?:\/Users|\/home)\/[^\s/]+/g, '~')
}
