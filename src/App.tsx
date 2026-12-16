import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import {
  Activity, ArrowDownToLine, ArrowLeft, ArrowRight, ArrowUpRight, BadgeCheck, BookOpen, Braces,
  Bug, Check, ChevronDown, ChevronRight, CircleHelp, Clock3, Code2,
  Copy, FileCode2, FileSearch, FlaskConical, History, LayoutDashboard,
  Eye, Lightbulb, LoaderCircle, LockKeyhole, LogOut, Mail, Menu,
  PanelLeftClose, Play, Plus, Search, Settings2, Shield, ShieldAlert, Sparkles,
  Terminal, Trash2, WandSparkles, X,
} from 'lucide-react'

type Tool = 'dashboard' | 'ide' | 'generate' | 'analyze' | 'debug' | 'review' | 'explain' | 'tests' | 'history' | 'settings' | 'profile'
type Language = 'python' | 'flask' | 'javascript' | 'c' | 'cpp' | 'typescript' | 'java' | 'go' | 'rust' | 'html' | 'css' | 'sql' | 'csharp' | 'php' | 'json'
type Finding = { line?: number | null; severity: 'error' | 'warning' | 'info'; message: string; explanation: string; suggestion: string }
type HistoryEntry = { id: number; tool: string; language: string; prompt: string; code: string; created_at: string }
type SessionUser = { id: string; email: string }
type ProfileData = { email: string; display_name: string; age: number | null; mobile_number: string | null }
type Result = Record<string, unknown>
type ExecutionLine = { kind: 'log' | 'info' | 'warn' | 'error'; text: string }
type ProviderRate = { requests_limit?: number | null; requests_remaining?: number | null; requests_reset?: string | null; tokens_limit?: number | null; tokens_remaining?: number | null; tokens_reset?: string | null; retry_after?: string | null; observed_at?: string | null }
type ProviderInfo = { configured: boolean; model: string; limits_url: string; rate_limits: ProviderRate | null; source: string }
type ProviderLimits = { providers: { google: ProviderInfo; groq: ProviderInfo }; routes: Record<string, string[]> }

const API = '/api/v1'
const snippets: Record<Language, string> = {
  python: `def calculate_average(numbers):\n    if not numbers:\n        return 0\n    return sum(numbers) / len(numbers)\n\nscores = [82, 91, 76, 88]\nprint(calculate_average(scores))`,
  flask: `from flask import Flask, jsonify\n\napp = Flask(__name__)\n\n@app.get("/")\ndef home():\n    return jsonify(message="Hello from CodeGuard AI")\n\nif __name__ == "__main__":\n    app.run()`,
  javascript: `function calculateAverage(numbers) {\n  if (numbers.length === 0) return 0;\n  const total = numbers.reduce((sum, n) => sum + n, 0);\n  return total / numbers.length;\n}\n\nconsole.log(calculateAverage([82, 91, 76, 88]));`,
  c: `#include <stdio.h>\n\nint main(void) {\n    int scores[] = {82, 91, 76, 88};\n    int count = sizeof(scores) / sizeof(scores[0]);\n    int total = 0;\n    for (int i = 0; i < count; i++) total += scores[i];\n    printf("Average: %.2f\\n", (double)total / count);\n    return 0;\n}`,
  cpp: `#include <iostream>\n#include <vector>\n\nint main() {\n    const std::vector<int> scores{82, 91, 76, 88};\n    int total = 0;\n    for (const int score : scores) total += score;\n    std::cout << "Average: " << static_cast<double>(total) / scores.size() << '\\n';\n}`,
  typescript: `function calculateAverage(numbers: number[]): number {\n  if (numbers.length === 0) return 0;\n  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;\n}\n\nconsole.log(calculateAverage([82, 91, 76, 88]));`,
  java: `public class Main {\n    public static void main(String[] args) {\n        int[] scores = {82, 91, 76, 88};\n        int total = 0;\n        for (int score : scores) total += score;\n        System.out.println("Average: " + (double) total / scores.length);\n    }\n}`,
  go: `package main\n\nimport "fmt"\n\nfunc main() {\n    scores := []int{82, 91, 76, 88}\n    total := 0\n    for _, score := range scores {\n        total += score\n    }\n    fmt.Println("Average:", float64(total)/float64(len(scores)))\n}`,
  rust: `fn main() {\n    let scores = [82, 91, 76, 88];\n    let total: i32 = scores.iter().sum();\n    println!("Average: {}", total as f64 / scores.len() as f64);\n}`,
  html: `<!doctype html>\n<html lang="en">\n  <head><meta charset="utf-8"><title>My page</title></head>\n  <body>\n    <h1>Hello, CodeGuard AI!</h1>\n    <p>Edit this page in the IDE.</p>\n  </body>\n</html>`,
  css: `body {\n  font-family: system-ui, sans-serif;\n  margin: 2rem;\n  background: #101827;\n  color: #eef2ff;\n}\n\nh1 { color: #91a7ff; }`,
  sql: `SELECT name, score\nFROM students\nWHERE score >= 80\nORDER BY score DESC;`,
  csharp: `using System;\nusing System.Linq;\n\nclass Program\n{\n    static void Main()\n    {\n        int[] scores = { 82, 91, 76, 88 };\n        Console.WriteLine($"Average: {scores.Average()}");\n    }\n}`,
  php: `<?php\n$scores = [82, 91, 76, 88];\n$average = array_sum($scores) / count($scores);\necho "Average: $average\\n";`,
  json: `{\n  "project": "CodeGuard AI",\n  "languages": ["Python", "JavaScript", "C", "C++"],\n  "active": true\n}`,
}

const ideHelloWorld: Record<Language, string> = {
  python: `print("Hello, world!")`,
  flask: `from flask import Flask\n\napp = Flask(__name__)\n\n@app.get("/")\ndef home():\n    return "Hello, world!"\n\nif __name__ == "__main__":\n    app.run()`,
  javascript: `console.log("Hello, world!");`,
  c: `#include <stdio.h>\n\nint main(void) {\n    printf("Hello, world!\\n");\n    return 0;\n}`,
  cpp: `#include <iostream>\n\nint main() {\n    std::cout << "Hello, world!\\n";\n    return 0;\n}`,
  typescript: `console.log("Hello, world!");`,
  java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello, world!");\n    }\n}`,
  go: `package main\n\nimport "fmt"\n\nfunc main() {\n    fmt.Println("Hello, world!")\n}`,
  rust: `fn main() {\n    println!("Hello, world!");\n}`,
  html: `<!doctype html>\n<html lang="en">\n  <head><meta charset="utf-8"><title>Hello</title></head>\n  <body><h1>Hello, world!</h1></body>\n</html>`,
  css: `/* Hello, world! */\nbody {\n  font-family: system-ui, sans-serif;\n}`,
  sql: `SELECT 'Hello, world!' AS message;`,
  csharp: `using System;\n\nclass Program\n{\n    static void Main()\n    {\n        Console.WriteLine("Hello, world!");\n    }\n}`,
  php: `<?php\necho "Hello, world!\\n";`,
  json: `{\n  "message": "Hello, world!"\n}`,
}

const coreLanguages: Language[] = ['python', 'javascript', 'c', 'cpp']
const ideLanguages: { value: Language; label: string }[] = [
  { value: 'python', label: 'Python' }, { value: 'flask', label: 'Python (Flask)' },
  { value: 'javascript', label: 'JavaScript' }, { value: 'typescript', label: 'TypeScript' },
  { value: 'c', label: 'C' }, { value: 'cpp', label: 'C++' }, { value: 'java', label: 'Java' },
  { value: 'go', label: 'Go' }, { value: 'rust', label: 'Rust' }, { value: 'csharp', label: 'C#' },
  { value: 'php', label: 'PHP' }, { value: 'html', label: 'HTML' }, { value: 'css', label: 'CSS' },
  { value: 'sql', label: 'SQL' }, { value: 'json', label: 'JSON' },
]
const monacoLanguage: Record<Language, string> = {
  python: 'python', flask: 'python', javascript: 'javascript', c: 'c', cpp: 'cpp',
  typescript: 'typescript', java: 'java', go: 'go', rust: 'rust', html: 'html',
  css: 'css', sql: 'sql', csharp: 'csharp', php: 'php', json: 'json',
}
const languageLabel: Record<Language, string> = {
  python: 'Python', flask: 'Python (Flask)', javascript: 'JavaScript', c: 'C', cpp: 'C++',
  typescript: 'TypeScript', java: 'Java', go: 'Go', rust: 'Rust', html: 'HTML',
  css: 'CSS', sql: 'SQL', csharp: 'C#', php: 'PHP', json: 'JSON',
}

function buildMarkupPreview(language: Language, code: string): string {
  const policy = '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data: blob:; font-src data:; connect-src \'none\'; form-action \'none\'; frame-src \'none\'; object-src \'none\'; base-uri \'none\'">'
  if (language === 'css') {
    const safeStyles = code.replace(/<\/style/gi, '\\3C /style')
    return `<!doctype html><html><head>${policy}<style>${safeStyles}</style></head><body><main><h1>CSS preview</h1><p>Your styles are applied to this sample page.</p><button>Sample button</button></main></body></html>`
  }

  const headTag = /<head\b[^>]*>/i
  if (headTag.test(code)) return code.replace(headTag, (tag) => `${tag}${policy}`)
  const htmlTag = /<html\b[^>]*>/i
  if (htmlTag.test(code)) return code.replace(htmlTag, (tag) => `${tag}<head>${policy}</head>`)
  return `<!doctype html><html><head>${policy}</head><body>${code}</body></html>`
}

const tools: { id: Tool; label: string; icon: typeof Code2; description: string; color: string }[] = [
  { id: 'generate', label: 'Code generator', icon: WandSparkles, description: 'Turn ideas into code', color: 'violet' },
  { id: 'analyze', label: 'Error detector', icon: Bug, description: 'Catch issues early', color: 'orange' },
  { id: 'debug', label: 'Debugging assistant', icon: ShieldAlert, description: 'Fix and understand bugs', color: 'blue' },
  { id: 'review', label: 'Code reviewer', icon: FileSearch, description: 'Ship with confidence', color: 'green' },
  { id: 'explain', label: 'Code explainer', icon: BookOpen, description: 'Understand every line', color: 'cyan' },
  { id: 'tests', label: 'Test generator', icon: FlaskConical, description: 'Cover every edge case', color: 'pink' },
]

const pages: Record<Tool, { title: string; eyebrow: string; description: string; icon: typeof Code2 }> = {
  dashboard: { title: 'Your code, guarded.', eyebrow: 'WORKSPACE OVERVIEW', description: 'A little more confidence in every commit.', icon: LayoutDashboard },
  ide: { title: 'Write, run, and iterate.', eyebrow: 'CODE PLAYGROUND', description: 'Edit your code, run it locally, and inspect the output.', icon: Code2 },
  generate: { title: 'From idea to implementation.', eyebrow: 'AI CODE GENERATOR', description: 'Describe what you want to build. Get a clear, production-minded starting point.', icon: WandSparkles },
  analyze: { title: 'Find the edge before it finds you.', eyebrow: 'ERROR DETECTOR', description: 'Catch common syntax and risky-pattern issues with lightweight static checks.', icon: Bug },
  debug: { title: 'Make the bug make sense.', eyebrow: 'DEBUGGING WORKSPACE', description: 'Get a corrected version and a clear breakdown of what changed.', icon: ShieldAlert },
  review: { title: 'A second set of eyes.', eyebrow: 'CODE REVIEWER', description: 'Review readability, risk, performance, and maintainability in one pass.', icon: FileSearch },
  explain: { title: 'Understand what you’re reading.', eyebrow: 'CODE EXPLAINER', description: 'Translate unfamiliar code into a line-by-line walkthrough.', icon: BookOpen },
  tests: { title: 'Think beyond the happy path.', eyebrow: 'TEST CASE GENERATOR', description: 'Generate normal, boundary, and invalid-input tests for your code.', icon: FlaskConical },
  history: { title: 'Your recent work.', eyebrow: 'HISTORY', description: 'Pick up where you left off. Your runs are saved locally to your workspace database.', icon: History },
  settings: { title: 'Make it yours.', eyebrow: 'SETTINGS', description: 'Configure your AI provider and workspace preferences.', icon: Settings2 },
  profile: { title: 'Your profile.', eyebrow: 'PROFILE', description: 'Manage your personal information and account password.', icon: BadgeCheck },
}

const navGroups: { label: string; items: Tool[] }[] = [
  { label: 'WORKSPACE', items: ['dashboard', 'ide'] },
  { label: 'AI TOOLKIT', items: ['generate', 'analyze', 'debug', 'review', 'explain', 'tests'] },
  { label: 'PERSONAL', items: ['history', 'settings'] },
]

function App() {
  const [active, setActive] = useState<Tool>('dashboard')
  const [language, setLanguage] = useState<Language>('python')
  const [code, setCode] = useState(snippets.python)
  const [prompt, setPrompt] = useState('')
  const [result, setResult] = useState<Result | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const [historyError, setHistoryError] = useState('')
  const [pendingDelete, setPendingDelete] = useState<HistoryEntry | null>(null)
  const [deletingHistory, setDeletingHistory] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [user, setUser] = useState<SessionUser | null>(null)
  const [authReady, setAuthReady] = useState(false)
  const [authNotice, setAuthNotice] = useState('')
  const [authScreen, setAuthScreen] = useState<'login' | 'signup' | null>(null)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [copied, setCopied] = useState(false)
  const [consoleOpen, setConsoleOpen] = useState(false)
  const [previewDocument, setPreviewDocument] = useState<string | null>(null)
  const [executionLines, setExecutionLines] = useState<ExecutionLine[]>([])
  const [executionStatus, setExecutionStatus] = useState<'idle' | 'running' | 'complete' | 'error' | 'unsupported' | 'timeout'>('idle')
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'online' | 'offline'>('offline')
  const [databaseName, setDatabaseName] = useState('Not connected')
  const [authProvider, setAuthProvider] = useState('local')
  const [providerLimits, setProviderLimits] = useState<ProviderLimits | null>(null)
  const [providerLimitsError, setProviderLimitsError] = useState('')
  const executionFrameRef = useRef<HTMLIFrameElement | null>(null)
  const executionRef = useRef<{ channel: string; timeout: number; onMessage: (event: MessageEvent) => void } | null>(null)
  const pythonWorkerRef = useRef<Worker | null>(null)
  const pythonTimeoutRef = useRef<number | null>(null)
  const runnerAbortRef = useRef<AbortController | null>(null)
  const page = pages[active]
  const activeTool = tools.find((tool) => tool.id === active)

  function clearExecution() {
    runnerAbortRef.current?.abort()
    runnerAbortRef.current = null
    pythonWorkerRef.current?.terminate()
    pythonWorkerRef.current = null
    if (pythonTimeoutRef.current !== null) window.clearTimeout(pythonTimeoutRef.current)
    pythonTimeoutRef.current = null
    setPreviewDocument(null)
    if (executionFrameRef.current) executionFrameRef.current.srcdoc = ''
    const execution = executionRef.current
    if (!execution) return
    window.clearTimeout(execution.timeout)
    window.removeEventListener('message', execution.onMessage)
    executionRef.current = null
  }

  useEffect(() => () => {
    runnerAbortRef.current?.abort()
    runnerAbortRef.current = null
    pythonWorkerRef.current?.terminate()
    pythonWorkerRef.current = null
    if (pythonTimeoutRef.current !== null) window.clearTimeout(pythonTimeoutRef.current)
    pythonTimeoutRef.current = null
    const execution = executionRef.current
    if (execution) {
      window.clearTimeout(execution.timeout)
      window.removeEventListener('message', execution.onMessage)
      executionRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!pendingDelete || deletingHistory) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPendingDelete(null)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pendingDelete, deletingHistory])

  useEffect(() => {
    let activeRequest = true
    const savedToken = window.sessionStorage.getItem('codeguard_access_token')
    if (!savedToken) {
      setAuthReady(true)
      return
    }
    void fetch(`${API}/auth/me`, { headers: { Authorization: `Bearer ${savedToken}` } })
      .then(async (response) => {
        if (!response.ok) throw new Error('Session expired')
        return await response.json() as SessionUser
      })
      .then((sessionUser) => {
        if (!activeRequest) return
        setToken(savedToken)
        setUser(sessionUser)
      })
      .catch(() => window.sessionStorage.removeItem('codeguard_access_token'))
      .finally(() => {
        if (activeRequest) setAuthReady(true)
      })
    return () => { activeRequest = false }
  }, [])

  const loadHistory = useCallback(async () => {
    if (!token) return
    try {
      const [historyResponse, statusResponse] = await Promise.all([
        fetch(`${API}/history`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${API}/status`),
      ])
      if (!historyResponse.ok || !statusResponse.ok) throw new Error('Workspace service unavailable')
      const [historyData, statusData] = await Promise.all([
        historyResponse.json() as Promise<HistoryEntry[]>,
        statusResponse.json() as Promise<{ database: string; database_connected: boolean; auth_provider: string }>,
      ])
      setHistory(historyData)
      setDatabaseName(statusData.database_connected ? statusData.database : 'Not connected')
      setAuthProvider(statusData.auth_provider)
      setStatus('online')
    } catch {
      setStatus('offline')
    }
  }, [token])

  const loadProviderLimits = useCallback(async () => {
    if (!token) return
    try {
      const response = await fetch(`${API}/provider-limits`, { headers: { Authorization: `Bearer ${token}` } })
      const data = await response.json() as ProviderLimits | { detail?: string }
      if (!response.ok) throw new Error('detail' in data ? data.detail ?? 'Could not load provider limits.' : 'Could not load provider limits.')
      setProviderLimits(data as ProviderLimits)
      setProviderLimitsError('')
    } catch (caught) {
      setProviderLimitsError(caught instanceof Error ? caught.message : 'Could not load provider limits.')
    }
  }, [token])

  useEffect(() => {
    if (token && (active === 'dashboard' || active === 'history')) void loadHistory()
  }, [active, loadHistory, token])

  useEffect(() => {
    if (token && active === 'settings') void loadProviderLimits()
  }, [active, loadProviderLimits, token])

  async function signOut() {
    clearExecution()
    let revocationFailed = false
    try {
      const response = await fetch(`${API}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      revocationFailed = !response.ok
    } catch {
      revocationFailed = true
    }
    window.sessionStorage.removeItem('codeguard_access_token')
    setToken(null)
    setUser(null)
    setHistory([])
    setProviderLimits(null)
    setProviderLimitsError('')
    setStatus('offline')
    setAuthScreen(null)
    setAuthNotice(revocationFailed ? 'Signed out on this device. The server could not revoke the session; it will expire automatically.' : '')
  }

  function changeLanguage(value: Language) {
    clearExecution()
    setLanguage(value)
    if (active !== 'generate') setCode(active === 'ide' ? ideHelloWorld[value] : snippets[value])
    setResult(null)
    setError('')
    setConsoleOpen(false)
    setExecutionLines([])
    setExecutionStatus('idle')
  }

  function changePage(next: Tool) {
    clearExecution()
    const enteringIde = active !== 'ide' && next === 'ide'
    const resetToPython = next !== 'ide' && !coreLanguages.includes(language)
    if (resetToPython) {
      setLanguage('python')
      setCode(snippets.python)
    }
    setActive(next)
    setMobileOpen(false)
    setResult(null)
    setError('')
    setConsoleOpen(false)
    setExecutionLines([])
    setExecutionStatus('idle')
    if (next === 'generate') setCode('')
    else if (resetToPython) setCode(snippets.python)
    else if (enteringIde && code === snippets[language]) setCode(ideHelloWorld[language])
    else if (!code.trim()) setCode(snippets[language])
  }

  function openInPlayground(codeToEdit: string) {
    changePage('ide')
    setCode(codeToEdit)
  }

  function runCode() {
    clearExecution()
    setConsoleOpen(true)
    setExecutionLines([])
    if (!code.trim()) {
      setExecutionLines([{ kind: 'info', text: 'Write some code in the editor before running it.' }])
      setExecutionStatus('idle')
      return
    }
    if (language === 'json') {
      try {
        const parsed = JSON.parse(code) as unknown
        setExecutionLines([{ kind: 'log', text: JSON.stringify(parsed, null, 2) }])
        setExecutionStatus('complete')
      } catch (caught) {
        setExecutionLines([{ kind: 'error', text: caught instanceof Error ? caught.message : 'Invalid JSON.' }])
        setExecutionStatus('error')
      }
      return
    }
    if (language === 'html' || language === 'css') {
      setPreviewDocument(buildMarkupPreview(language, code))
      setConsoleOpen(false)
      setExecutionStatus('complete')
      return
    }
    if (language === 'sql') {
      setExecutionLines([{ kind: 'info', text: 'SQL needs a database connection, which is not configured in this IDE yet.' }])
      setExecutionStatus('unsupported')
      return
    }
    if (language === 'python') {
      void runPythonInBrowser()
      return
    }
    if (language !== 'javascript') {
      void runWithLocalPiston()
      return
    }

    const frame = executionFrameRef.current
    if (!frame) {
      setExecutionLines([{ kind: 'error', text: 'The JavaScript sandbox could not be initialized. Please try again.' }])
      setExecutionStatus('error')
      return
    }

    const channel = window.crypto.randomUUID()
    let outputCount = 0
    let executionFailed = false
    setExecutionStatus('running')

    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || !event.data || typeof event.data !== 'object' || event.data.channel !== channel) return
      const message = event.data as { kind?: unknown; text?: unknown }
      if (message.kind === 'done') {
        clearExecution()
        frame.srcdoc = ''
        setExecutionStatus(executionFailed ? 'error' : 'complete')
        return
      }
      if (message.kind !== 'log' && message.kind !== 'info' && message.kind !== 'warn' && message.kind !== 'error') return
      if (outputCount >= 100) return
      outputCount += 1
      if (message.kind === 'error') executionFailed = true
      setExecutionLines((lines) => [...lines, {
        kind: message.kind as ExecutionLine['kind'],
        text: typeof message.text === 'string' ? message.text.slice(0, 2000) : 'Output could not be displayed.',
      }])
    }

    const timeout = window.setTimeout(() => {
      if (executionRef.current?.channel !== channel) return
      clearExecution()
      frame.srcdoc = ''
      setExecutionLines((lines) => [...lines, { kind: 'error', text: 'Execution stopped after 3 seconds to keep the workspace responsive.' }])
      setExecutionStatus('timeout')
    }, 3000)
    executionRef.current = { channel, timeout, onMessage }
    window.addEventListener('message', onMessage)

    const workerSource = [
      `const channel = ${JSON.stringify(channel)};`,
      `const userCode = ${JSON.stringify(code)};`,
      "const format = (value) => { if (typeof value === 'string') return value.slice(0, 2000); try { const result = JSON.stringify(value); return (result === undefined ? String(value) : result).slice(0, 2000); } catch { return String(value).slice(0, 2000); } };",
      "const send = (kind, values) => self.postMessage({ channel, kind, text: values.map(format).join(' ').slice(0, 4000) });",
      "const output = { log: (...values) => send('log', values), info: (...values) => send('info', values), warn: (...values) => send('warn', values), error: (...values) => send('error', values) };",
      "try { new Function('console', userCode)(output); self.postMessage({ channel, kind: 'done' }); } catch (error) { send('error', [error && error.stack ? error.stack : String(error)]); self.postMessage({ channel, kind: 'done' }); }",
    ].join('\n')
    const encodedWorkerSource = JSON.stringify(workerSource).replace(/</g, '\\u003c')
    frame.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'"><script>
      const channel = ${JSON.stringify(channel)};
      const workerUrl = URL.createObjectURL(new Blob([${encodedWorkerSource}], { type: 'text/javascript' }));
      const worker = new Worker(workerUrl);
      worker.onmessage = (event) => {
        if (!event.data || event.data.channel !== channel) return;
        parent.postMessage(event.data, '*');
        if (event.data.kind === 'done') { worker.terminate(); URL.revokeObjectURL(workerUrl); }
      };
      worker.onerror = (event) => {
        parent.postMessage({ channel, kind: 'error', text: event.message || 'JavaScript worker failed.' }, '*');
        parent.postMessage({ channel, kind: 'done' }, '*');
        worker.terminate();
        URL.revokeObjectURL(workerUrl);
      };
    <\/script>`
  }

  function runPythonInBrowser() {
    setExecutionStatus('running')
    let outputCount = 0
    let finished = false
    let executionFailed = false
    const channel = window.crypto.randomUUID()
    const worker = new Worker(new URL('./pythonRunner.worker.ts', import.meta.url), { type: 'module' })
    pythonWorkerRef.current = worker

    const finish = (status: 'complete' | 'error' | 'timeout', message?: string) => {
      if (finished) return
      finished = true
      if (pythonTimeoutRef.current !== null) window.clearTimeout(pythonTimeoutRef.current)
      pythonTimeoutRef.current = null
      worker.terminate()
      if (pythonWorkerRef.current === worker) pythonWorkerRef.current = null
      if (message) setExecutionLines((lines) => [...lines, { kind: 'error', text: message }])
      setExecutionStatus(status)
    }

    pythonTimeoutRef.current = window.setTimeout(
      () => finish('timeout', 'Python runtime took too long to start. Try running it again.'),
      90000,
    )
    worker.onmessage = (event: MessageEvent<{ channel: string; kind: string; text?: string }>) => {
      const message = event.data
      if (message.channel !== channel || finished) return
      if (message.kind === 'ready') {
        if (pythonTimeoutRef.current !== null) window.clearTimeout(pythonTimeoutRef.current)
        pythonTimeoutRef.current = window.setTimeout(
          () => finish('timeout', 'Python execution stopped after 8 seconds to keep the workspace responsive.'),
          8000,
        )
        return
      }
      if (message.kind === 'log' || message.kind === 'error') {
        if (outputCount < 100) {
          outputCount += 1
          if (message.kind === 'error') executionFailed = true
          setExecutionLines((lines) => [...lines, {
            kind: message.kind as ExecutionLine['kind'],
            text: typeof message.text === 'string' ? message.text.slice(0, 2000) : 'Output could not be displayed.',
          }])
        }
        return
      }
      if (message.kind === 'done') {
        finish(executionFailed ? 'error' : 'complete')
      }
    }
    worker.onerror = (event) => finish('error', event.message || 'The Python browser runtime failed to start.')
    worker.postMessage({ channel, code })
  }

  async function runWithLocalPiston() {
    setExecutionStatus('running')
    const controller = new AbortController()
    runnerAbortRef.current = controller
    try {
      const response = await fetch(`${API}/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ code, language: language === 'flask' ? 'python' : language, stdin: '' }),
        signal: controller.signal,
      })
      const data = await response.json() as { detail?: string; stdout?: string; stderr?: string; exit_code?: number | null }
      if (!response.ok) throw new Error(data.detail ?? 'The local code runner could not complete this request.')
      const lines: ExecutionLine[] = []
      if (data.stdout) lines.push({ kind: 'log', text: data.stdout.trimEnd() })
      if (data.stderr) lines.push({ kind: 'error', text: data.stderr.trimEnd() })
      if (!lines.length) lines.push({ kind: data.exit_code === 0 ? 'info' : 'error', text: data.exit_code === 0 ? 'Program finished with no output.' : `Program exited with code ${data.exit_code ?? 'unknown'}.` })
      setExecutionLines(lines)
      setExecutionStatus(data.exit_code === 0 ? 'complete' : 'error')
    } catch (caught) {
      if (controller.signal.aborted) return
      setExecutionLines([{ kind: 'error', text: caught instanceof Error ? caught.message : 'Could not run code with the local runner.' }])
      setExecutionStatus('error')
    } finally {
      if (runnerAbortRef.current === controller) runnerAbortRef.current = null
    }
  }

  function openHistoryEntry(entry: HistoryEntry) {
    const tool: Tool = entry.tool === 'analyze' ? 'analyze' : entry.tool === 'debug' ? 'debug' : entry.tool === 'review' ? 'review' : entry.tool === 'explain' ? 'explain' : entry.tool === 'tests' ? 'tests' : 'generate'
    setLanguage((entry.language as Language) || 'python')
    setCode(entry.code)
    setPrompt(entry.prompt)
    setActive(tool)
    setMobileOpen(false)
    setResult(null)
    setError('')
  }

  async function deleteHistoryEntry(entry: HistoryEntry) {
    setHistoryError('')
    setDeletingHistory(true)
    try {
      const response = await fetch(`${API}/history/${entry.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        const data = await response.json() as { detail?: string }
        throw new Error(data.detail ?? 'Could not delete this session.')
      }
      await loadHistory()
    } catch (caught) {
      setHistoryError(caught instanceof Error ? caught.message : 'Could not delete this session.')
    } finally {
      setDeletingHistory(false)
    }
  }

  function confirmDeleteHistoryEntry() {
    if (!pendingDelete || deletingHistory) return
    const entry = pendingDelete
    setPendingDelete(null)
    void deleteHistoryEntry(entry)
  }

  async function runTool() {
    setError('')
    setResult(null)
    if (active === 'generate' && prompt.trim().length < 3) {
      setError('Add a short description of what you want to build.')
      return
    }
    if (active !== 'generate' && !code.trim()) {
      setError('Add some code to your editor before running this tool.')
      return
    }
    const endpoint = active === 'generate' ? 'generate' : active === 'analyze' ? 'analyze' : active === 'debug' ? 'debug' : active === 'review' ? 'review' : active === 'explain' ? 'explain' : 'tests'
    const apiLanguage = language === 'flask' ? 'python' : language
    const body = active === 'generate'
      ? { prompt, language: apiLanguage }
      : { code, language: apiLanguage, ...(active === 'explain' ? { beginner_friendly: true } : {}), ...(active === 'tests' ? { framework: 'default' } : {}) }
    setLoading(true)
    try {
      const response = await fetch(`${API}/${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(body),
      })
      const data = await response.json() as Result
      if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'The request could not be completed.')
      setResult(data)
      if (typeof data.code === 'string') setCode(data.code)
      if (typeof data.corrected_code === 'string') setCode(data.corrected_code)
      await loadHistory()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
      if (active !== 'analyze') void loadProviderLimits()
    }
  }

  async function copyText(value: string) {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  const filteredHistory = useMemo(() => history.filter((entry) =>
    `${entry.tool} ${entry.language} ${entry.prompt}`.toLowerCase().includes(query.toLowerCase())), [history, query])

  const resultCode = typeof result?.code === 'string' ? result.code : typeof result?.corrected_code === 'string' ? result.corrected_code : null
  const findings = Array.isArray(result?.findings) ? result.findings as Finding[] : []

  if (!authReady) return <div className="auth-loading"><div className="brand-mark"><Shield size={19} /></div><span>Checking your session…</span></div>
  if (!token || !user) return authScreen
    ? <LoginPage authProvider={authProvider} initialMode={authScreen} initialNotice={authNotice} onBack={() => setAuthScreen(null)} onAuthenticated={(newToken, sessionUser) => {
      window.sessionStorage.setItem('codeguard_access_token', newToken)
      setToken(newToken)
      setUser(sessionUser)
      setStatus('offline')
      setAuthNotice('')
    }} />
    : <LandingPage onLogin={() => setAuthScreen('login')} onSignup={() => setAuthScreen('signup')} />

  return (
    <div className="app-shell">
      {mobileOpen && <button className="mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileOpen(false)} />}
      <aside className={`sidebar ${mobileOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Shield size={19} strokeWidth={2.2} /><span /></div>
          <div className="brand-name">codeguard<span>AI</span></div>
          <button className="icon-btn sidebar-collapse" aria-label="Close menu" onClick={() => setMobileOpen(false)}><PanelLeftClose size={17} /></button>
        </div>
        <button className="workspace-switcher">
          <div className="workspace-avatar">S</div>
          <div className="workspace-copy"><strong>CodeGuard workspace</strong><small>Local profile</small></div>
          <ChevronDown size={15} className="muted" />
        </button>
        <nav className="side-nav">
          {navGroups.map((group) => (
            <div className="nav-group" key={group.label}>
              <div className="nav-caption">{group.label}</div>
              {group.items.map((item) => {
                const config = item === 'dashboard' ? { label: 'Overview', icon: LayoutDashboard } : item === 'ide' ? { label: 'Code playground', icon: Code2 } : item === 'history' ? { label: 'History', icon: Clock3 } : item === 'settings' ? { label: 'Settings', icon: Settings2 } : tools.find((tool) => tool.id === item)!
                const Icon = config.icon
                return <button key={item} onClick={() => changePage(item)} className={`nav-item ${active === item ? 'nav-active' : ''}`}>
                  <Icon size={17} strokeWidth={1.8} /><span>{config.label}</span>
                  {active === item && <span className="active-indicator" />}
                </button>
              })}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="usage-card">
            <div className="usage-top"><span><Activity size={14} /> Saved sessions</span><strong>{history.length}</strong></div>
            <small>Recent tool runs in your database</small>
            <button onClick={() => changePage('history')}>View history <ArrowUpRight size={13} /></button>
          </div>
          <div className="profile-row">
            <button className="profile-open" onClick={() => changePage('profile')} aria-label="Open profile">
              <div className="profile-avatar">{user.email.slice(0, 2).toUpperCase()}</div>
              <div className="profile-copy"><strong>{user.email.split('@')[0]}</strong><small>{user.email}</small></div>
            </button>
            <button className="profile-logout" aria-label="Sign out" title="Sign out" onClick={() => void signOut()}><LogOut size={15} className="muted" /></button>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-btn mobile-menu" aria-label="Open menu" onClick={() => setMobileOpen(true)}><Menu size={19} /></button>
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={14} /><strong>{activeTool?.label ?? page.eyebrow.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}</strong></div>
          <div className="topbar-actions">
            <div className={`connection-pill ${status === 'online' ? 'connected' : ''}`}><span />{status === 'online' ? 'API connected' : 'API offline'}</div>
            <button className="icon-btn help-btn" aria-label="Help"><CircleHelp size={18} /></button>
            <button className="topbar-avatar" aria-label="Open profile" title="Open profile" onClick={() => changePage('profile')}>{user.email.slice(0, 2).toUpperCase()}</button>
          </div>
        </header>

        <div className="page-content">
          <div className="page-heading">
            <div className="heading-copy">
              <div className="eyebrow"><span className="eyebrow-dot" />{page.eyebrow}</div>
              <h1>{page.title}</h1>
              <p>{page.description}</p>
            </div>
            {active === 'dashboard' && <button className="button button-primary heading-cta" onClick={() => changePage('generate')}><Plus size={16} /> New session</button>}
          </div>

          {active === 'dashboard' && <Dashboard history={history} changePage={changePage} />}
          {active === 'history' && <section className="history-page">
            <div className="section-toolbar">
              <div className="search-field"><Search size={16} /><input placeholder="Search sessions..." value={query} onChange={(event) => setQuery(event.target.value)} /></div>
              <span className="result-count">{filteredHistory.length} sessions</span>
            </div>
            {historyError && <div className="error-banner"><ShieldAlert size={16} /><div><strong>Couldn’t update history</strong><span>{historyError}</span></div><button aria-label="Dismiss error" onClick={() => setHistoryError('')}><X size={15} /></button></div>}
            {filteredHistory.length ? <div className="history-list">{filteredHistory.map((entry) => <div className="history-entry" key={entry.id}>
              <button className="history-entry-main" onClick={() => openHistoryEntry(entry)}>
                <div className={`tool-icon small ${tools.find((item) => item.id === entry.tool)?.color ?? 'blue'}`}>{(() => { const Icon = tools.find((item) => item.id === entry.tool)?.icon ?? Code2; return <Icon size={16} /> })()}</div>
                <div className="history-text"><strong>{entry.prompt || `${entry.tool} · ${entry.language}`}</strong><span>{entry.language.toUpperCase()} <i /> {entry.tool} <i /> {new Date(entry.created_at).toLocaleString()}</span></div>
                <ArrowUpRight size={16} className="muted" />
              </button>
              <button className="history-delete" aria-label={`Delete ${entry.prompt || `${entry.tool} session`}`} title="Delete session" disabled={deletingHistory} onClick={() => setPendingDelete(entry)}><Trash2 size={15} /></button>
            </div>)}</div> : <EmptyState icon={History} title="Nothing here yet" detail="Your completed sessions will show up here." />}
          </section>}

          {active === 'settings' && <SettingsPage status={status} databaseName={databaseName} authProvider={authProvider} providerLimits={providerLimits} providerLimitsError={providerLimitsError} onRefreshProviderLimits={() => void loadProviderLimits()} />}
          {active === 'profile' && <ProfilePage token={token} user={user} />}

          {active !== 'dashboard' && active !== 'history' && active !== 'settings' && active !== 'profile' && <section className={`workspace-grid ${active === 'ide' ? 'ide-workspace-grid' : ''}`}>
            <div className="editor-column">
              <div className={`panel editor-panel ${consoleOpen ? 'console-open' : ''}`}>
                <div className="panel-topline">
                  <div className="panel-title"><span className={`tool-icon mini ${activeTool?.color ?? 'blue'}`}>{activeTool ? <activeTool.icon size={14} /> : <Code2 size={14} />}</span><strong>{active === 'generate' ? 'Describe your idea' : active === 'ide' ? 'Code editor' : 'Your code'}</strong></div>
                  <div className="panel-controls">
                    {active === 'ide' && <button className="ide-run-button" onClick={runCode} disabled={executionStatus === 'running'} title={language === 'html' || language === 'css' ? 'Preview HTML or CSS' : 'Run code in the local sandbox'}>
                      {executionStatus === 'running' ? <LoaderCircle size={13} className="spin" /> : <Play size={13} fill="currentColor" />}
                      Run
                    </button>}
                    <label className="language-select"><Braces size={14} /><select value={language} onChange={(event) => changeLanguage(event.target.value as Language)} aria-label="Programming language">
                      {(active === 'ide' ? ideLanguages : ideLanguages.filter(({ value }) => coreLanguages.includes(value))).map(({ value, label }) => <option value={value} key={value}>{label}</option>)}
                    </select><ChevronDown size={13} /></label>
                    {active !== 'generate' && <button className="icon-btn subtle" title="Reset sample" onClick={() => { setCode(active === 'ide' ? ideHelloWorld[language] : snippets[language]); setResult(null); setError('') }}><ArrowDownToLine size={15} /></button>}
                  </div>
                </div>
                {active === 'generate' && <div className="prompt-wrap">
                  <textarea className="prompt-input" placeholder="e.g. Build a Python function that validates email addresses and returns helpful error messages…" value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={4} />
                  <div className="prompt-suggestion"><Sparkles size={13} /> Clear requirements lead to better results</div>
                </div>}
                <div className={`editor-wrap ${active === 'generate' ? 'editor-short' : ''}`}>
                  <Editor
                    height="100%"
                    language={monacoLanguage[language]}
                    value={code}
                    onChange={(value) => setCode(value ?? '')}
                    theme="vs-dark"
                    options={{
                      minimap: { enabled: false }, fontSize: 13, lineHeight: 22,
                      fontFamily: "'JetBrains Mono', 'SFMono-Regular', Consolas, monospace",
                      padding: { top: 16, bottom: 18 }, scrollBeyondLastLine: false,
                      roundedSelection: true, automaticLayout: true, tabSize: 4,
                      renderLineHighlight: 'gutter', overviewRulerBorder: false,
                    }}
                  />
                </div>
                <iframe ref={executionFrameRef} className="execution-frame" title="Isolated JavaScript runner" sandbox="allow-scripts" aria-hidden="true" tabIndex={-1} />
                {consoleOpen && <div className="ide-console">
                  <div className="ide-console-header">
                    <span><Terminal size={13} /> Console</span>
                    <span className={`execution-status status-${executionStatus}`}>
                      {executionStatus === 'running' ? 'Running' : executionStatus === 'complete' ? 'Finished' : executionStatus === 'timeout' ? 'Timed out' : executionStatus === 'error' ? 'Error' : executionStatus === 'unsupported' ? 'Runtime unavailable' : 'Ready'}
                    </span>
                    <button onClick={() => setExecutionLines([])} aria-label="Clear console"><Trash2 size={12} /> Clear</button>
                    <button onClick={() => setConsoleOpen(false)} aria-label="Close console"><X size={13} /></button>
                  </div>
                  <div className="ide-console-output" role="log" aria-live="polite">
                    {executionLines.length ? executionLines.map((line, index) => <div className={`console-line console-${line.kind}`} key={`${index}-${line.text}`}><span>{line.kind === 'error' ? '×' : line.kind === 'warn' ? '!' : '›'}</span><pre>{line.text}</pre></div>) : <span className="console-placeholder">Run your code to see output here.</span>}
                  </div>
                </div>}
                {active === 'ide' && previewDocument && <div className="ide-preview-panel">
                  <div className="ide-console-header">
                    <span><Eye size={13} /> Preview</span>
                    <span className="execution-status status-complete">HTML/CSS</span>
                    <button onClick={() => setPreviewDocument(null)} aria-label="Close preview"><X size={13} /></button>
                  </div>
                  <iframe
                    className="ide-preview-frame"
                    title="HTML and CSS preview"
                    sandbox=""
                    referrerPolicy="no-referrer"
                    srcDoc={previewDocument}
                  />
                </div>}
                <div className="editor-footer">
                  <span><span className="language-dot" />{languageLabel[language]}</span>
                  <span>{code.split('\n').length} lines <i /> UTF-8</span>
                </div>
              </div>
              {active !== 'ide' && <div className="run-row">
                <div className="run-note"><LockKeyhole size={13} /> Your code is private to this workspace</div>
                <button className="button button-primary run-button" disabled={loading} onClick={() => void runTool()}>
                  {loading ? <LoaderCircle size={16} className="spin" /> : <Sparkles size={16} />}
                  {loading ? 'Working…' : active === 'analyze' ? 'Run analysis' : active === 'generate' ? 'Generate code' : active === 'debug' ? 'Debug code' : active === 'review' ? 'Review code' : active === 'explain' ? 'Explain code' : 'Generate tests'}
                  {!loading && <ArrowRight size={15} />}
                </button>
              </div>}
              {error && <div className="error-banner"><ShieldAlert size={16} /><div><strong>Couldn’t complete that request</strong><span>{error}</span></div><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}
            </div>
            {active !== 'ide' && <div className="result-column">
              <div className="result-heading"><div><div className="eyebrow"><span className="eyebrow-dot" />RESULTS</div><h2>{result ? 'Your results' : 'Ready when you are'}</h2></div>{result && <span className="result-live"><span />Complete</span>}</div>
              {!result && !loading && <div className="panel empty-result">
                <div className="empty-graphic"><div className="graphic-orbit orbit-one" /><div className="graphic-orbit orbit-two" /><div className="graphic-core"><Sparkles size={21} /></div><div className="graphic-pip pip-one" /><div className="graphic-pip pip-two" /></div>
                <h3>Your next insight starts here</h3><p>{active === 'analyze' ? 'Run a static check to find common issues and risky patterns.' : active === 'generate' ? 'Describe the code you need and let your assistant take the first pass.' : 'Run the tool to get a thoughtful, actionable result.'}</p>
                <div className="privacy-note"><LockKeyhole size={13} /> Code is sent only to your configured API</div>
              </div>}
              {loading && <div className="panel loading-card"><div className="loading-pulse"><Sparkles size={18} /></div><strong>Working through your code</strong><span>This usually takes a few seconds</span><div className="loading-line"><span /></div></div>}
              {result && <ResultPanel result={result} tool={active} findings={findings} resultCode={resultCode} onCopy={copyText} onOpenInPlayground={openInPlayground} copied={copied} />}
              <div className="disclaimer"><Shield size={14} /><span>AI suggestions can miss issues. Always review changes and run your own tests.</span></div>
            </div>}
          </section>}
          {pendingDelete && <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingHistory) setPendingDelete(null) }}>
            <section className="delete-session-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-session-title" aria-describedby="delete-session-description">
              <div className="delete-dialog-icon"><Trash2 size={18} /></div>
              <h2 id="delete-session-title">Delete saved session?</h2>
              <p id="delete-session-description">This session will be permanently removed from your history. This action cannot be undone.</p>
              <div className="delete-dialog-actions">
                <button className="delete-dialog-cancel" autoFocus disabled={deletingHistory} onClick={() => setPendingDelete(null)}>Cancel</button>
                <button className="delete-dialog-confirm" disabled={deletingHistory} onClick={confirmDeleteHistoryEntry}>{deletingHistory ? 'Deleting…' : 'Delete session'}</button>
              </div>
            </section>
          </div>}
          <footer className="page-footer"><span>© 2026 CodeGuard AI</span><span><span className="footer-status" /> All systems operational</span><span>Built for thoughtful developers</span></footer>
        </div>
      </main>
    </div>
  )
}

function LandingPage({ onLogin, onSignup }: { onLogin: () => void; onSignup: () => void }) {
  const featureCards = [
    { icon: WandSparkles, title: 'Generate code', detail: 'Start from a natural-language description and get a structured first draft.', color: 'violet' },
    { icon: Bug, title: 'Find common issues', detail: 'Use lightweight static checks to catch selected syntax and risky-pattern issues.', color: 'orange' },
    { icon: ShieldAlert, title: 'Debug with context', detail: 'Get a proposed correction with a plain-language explanation.', color: 'blue' },
    { icon: FileSearch, title: 'Review code', detail: 'Explore suggestions for readability, maintainability, and potential risks.', color: 'green' },
    { icon: BookOpen, title: 'Understand code', detail: 'Get beginner-friendly walkthroughs of code and its logic.', color: 'cyan' },
    { icon: FlaskConical, title: 'Prepare tests', detail: 'Generate normal, boundary, and invalid-input test ideas.', color: 'pink' },
  ]

  return <main className="landing-page">
    <header className="landing-nav">
      <a className="landing-brand" href="#" aria-label="CodeGuard AI home"><span className="brand-mark"><Shield size={19} /><span /></span><strong>codeguard<span>AI</span></strong></a>
      <nav aria-label="Main navigation"><a href="#features">Features</a><a href="#workflow">How it works</a><a href="#technology">Technology</a></nav>
      <div className="landing-nav-actions"><button className="landing-signin" onClick={onLogin}>Sign in</button><button className="button button-primary" onClick={onSignup}>Get started <ArrowRight size={14} /></button></div>
    </header>

    <section className="landing-hero">
      <div className="landing-hero-copy">
        <div className="landing-kicker"><span className="eyebrow-dot" />YOUR AI CODING WORKSPACE</div>
        <h1>Build with clarity.<br /><em>Ship with confidence.</em></h1>
        <p>Generate, debug, review, and understand code in one focused workspace. Keep control of every suggestion and every change.</p>
        <div className="landing-hero-actions"><button className="button button-primary" onClick={onSignup}>Create your workspace <ArrowRight size={15} /></button><a className="landing-secondary" href="#features">Explore features <ChevronRight size={15} /></a></div>
        <div className="landing-assurance"><LockKeyhole size={14} /><span>AI keys stay on the backend. Review suggestions before using them.</span></div>
      </div>
      <div className="landing-code-card">
        <div className="landing-code-top"><span><i /> codeguard_playground.py</span><small>Python</small></div>
        <pre><code><span className="landing-code-muted">01</span> <b>def</b> average(values):{"\n"}<span className="landing-code-muted">02</span>     <b>if not</b> values:{"\n"}<span className="landing-code-muted">03</span>         <b>return</b> <em>0</em>{"\n"}<span className="landing-code-muted">04</span>     <b>return</b> sum(values) / len(values){"\n\n"}<span className="landing-code-muted">05</span> print(average([<em>82</em>, <em>91</em>, <em>76</em>]))</code></pre>
        <div className="landing-code-bottom"><span><span className="footer-status" /> Editor ready</span><span>Generate · Debug · Run</span></div>
      </div>
    </section>

    <section className="landing-features" id="features">
      <div className="landing-section-heading"><div className="eyebrow"><span className="eyebrow-dot" />ONE WORKSPACE, SIX TOOLS</div><h2>Support for your whole coding workflow</h2><p>Choose the right assistant for the task, then review and refine the result yourself.</p></div>
      <div className="landing-feature-grid">{featureCards.map(({ icon: Icon, title, detail, color }) => <article className="landing-feature-card" key={title}><div className={`tool-icon ${color}`}><Icon size={18} /></div><h3>{title}</h3><p>{detail}</p></article>)}</div>
    </section>

    <section className="landing-workflow" id="workflow">
      <div className="landing-section-heading"><div className="eyebrow"><span className="eyebrow-dot" />A SIMPLE WORKFLOW</div><h2>From first draft to next test</h2></div>
      <div className="landing-steps"><article><span>01</span><h3>Describe or paste</h3><p>Start with a prompt or bring your own code into the editor.</p></article><article><span>02</span><h3>Choose a tool</h3><p>Generate, debug, review, explain, analyze, or prepare test cases.</p></article><article><span>03</span><h3>Review and iterate</h3><p>Inspect suggestions, edit the code, and run it in the IDE when a local runtime is configured.</p></article></div>
    </section>

    <section className="landing-technology" id="technology">
      <div><div className="eyebrow"><span className="eyebrow-dot" />BUILT FOR DEVELOPERS</div><h2>A practical, modular foundation</h2><p>CodeGuard AI combines a browser-based workspace with a Python API and configurable AI services.</p></div>
      <div className="landing-tech-chips"><span>React</span><span>TypeScript</span><span>Monaco Editor</span><span>FastAPI</span><span>SQLite</span><span>Configurable AI</span></div>
    </section>

    <section className="landing-cta"><div><div className="eyebrow"><span className="eyebrow-dot" />READY WHEN YOU ARE</div><h2>Make your next coding session clearer.</h2><p>Create an account to open your private CodeGuard workspace.</p></div><button className="button button-primary" onClick={onSignup}>Get started <ArrowRight size={15} /></button></section>
    <footer className="landing-footer"><span>© 2026 CodeGuard AI</span><span>AI suggestions can miss issues. Always review and test your code.</span></footer>
  </main>
}

function LoginPage({ authProvider, initialMode, initialNotice, onBack, onAuthenticated }: { authProvider: string; initialMode: 'login' | 'signup'; initialNotice: string; onBack: () => void; onAuthenticated: (token: string, user: SessionUser) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState(initialNotice)
  const [loading, setLoading] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setLoading(true)
    try {
      const response = await fetch(`${API}/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      const data = await response.json() as { detail?: string; access_token?: string | null; user?: SessionUser | null }
      if (!response.ok) throw new Error(data.detail ?? 'Could not complete sign-in.')
      if (!data.access_token || !data.user) {
        setNotice('Account created. Check your email to confirm it, then sign in.')
        setMode('login')
        return
      }
      onAuthenticated(data.access_token, data.user)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Something went wrong. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return <main className="auth-shell">
    <section className="auth-story">
      <div className="auth-brand"><div className="brand-mark"><Shield size={19} /><span /></div><strong>codeguard<span>AI</span></strong></div>
      <div className="auth-story-copy"><div className="auth-overline"><span />YOUR AI CODING WORKSPACE</div>
        <h1>Ship code<br />with <em>confidence.</em></h1>
        <p>One thoughtful workspace to generate, debug, review, and understand code.</p>
        <div className="auth-preview">
          <div className="preview-top"><span><span className="preview-dot" /> code_review.py</span><span>Python</span></div>
          <div className="preview-code"><span className="code-muted">01</span> <b>def</b> <i>secure_query</i>(user_id):<br /><span className="code-muted">02</span> &nbsp;&nbsp;query = <strong>"SELECT * FROM users"</strong><br /><span className="code-muted">03</span> &nbsp;&nbsp;<em># parameterized & checked</em><br /><span className="code-muted">04</span> &nbsp;&nbsp;<b>return</b> db.execute(query)</div>
          <div className="preview-result"><BadgeCheck size={14} /><span>Static checks ready</span><small>Review every suggestion</small></div>
        </div>
      </div>
      <div className="auth-story-foot"><LockKeyhole size={13} /> Your code stays yours. AI keys live on the server.</div>
    </section>
    <section className="auth-form-side">
      <div className="auth-form-wrap">
        <button className="auth-return" onClick={onBack}><ArrowLeft size={14} /> Back to CodeGuard AI</button>
        <div className="auth-form-eyebrow"><span className="eyebrow-dot" />WELCOME TO CODEGUARD</div>
        <h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2>
        <p className="auth-subtitle">{mode === 'login' ? 'Sign in to pick up where you left off.' : 'Start building with your personal coding workspace.'}</p>
        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          <label htmlFor="auth-email">Email address</label>
          <div className="auth-input"><Mail size={16} /><input id="auth-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></div>
          <div className="auth-password-label"><label htmlFor="auth-password">Password</label>{mode === 'login' && <span>At least 8 characters</span>}</div>
          <div className="auth-input"><LockKeyhole size={16} /><input id="auth-password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} placeholder="••••••••••" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required /></div>
          {error && <div className="auth-error" role="alert"><ShieldAlert size={15} /><span>{error}</span></div>}
          {notice && <div className="auth-notice" role="status"><Mail size={15} /><span>{notice}</span></div>}
          <button type="submit" className="auth-submit" disabled={loading}>{loading ? <LoaderCircle size={16} className="spin" /> : null}{loading ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}{!loading && <ArrowRight size={16} />}</button>
        </form>
        <div className="auth-mode-switch">{mode === 'login' ? 'New to CodeGuard?' : 'Already have an account?'} <button onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); setNotice('') }}>{mode === 'login' ? 'Create an account' : 'Sign in'}</button></div>
        <div className="auth-security"><LockKeyhole size={13} /><span>{authProvider === 'local' ? 'Passwords are securely hashed in your local database' : 'Secure authentication powered by Supabase Auth'}</span></div>
        <div className="auth-setup"><CircleHelp size={14} /><span>{authProvider === 'local' ? <>Local mode is ready. New accounts are saved in <code>backend/codeguard.db</code>.</> : <>Supabase Auth is selected. Configure its URL and anon key in <code>backend/.env</code>.</>}</span></div>
      </div>
      <div className="auth-footer"><span>© 2026 CodeGuard AI</span><span>Privacy-first by design</span></div>
    </section>
  </main>
}

function Dashboard({ history, changePage }: { history: HistoryEntry[]; changePage: (page: Tool) => void }) {
  const aiRuns = history.filter((entry) => entry.tool !== 'analyze').length
  const staticChecks = history.filter((entry) => entry.tool === 'analyze').length
  const codeLines = history.reduce((total, entry) => total + entry.code.split('\n').length, 0)
  return <div className="dashboard-content">
    <div className="welcome-banner">
      <div className="welcome-content"><div className="welcome-tag"><Sparkles size={13} /> YOUR AI PAIR PROGRAMMER</div><h2>Good code deserves<br />a <em>second opinion.</em></h2><p>Generate, debug, and review code with a thoughtful AI assistant by your side.</p><button className="button button-light" onClick={() => changePage('generate')}>Start building <ArrowRight size={15} /></button></div>
      <div className="welcome-art" aria-hidden="true"><div className="art-glow" /><div className="art-ring ring-a" /><div className="art-ring ring-b" /><div className="art-shield"><Shield size={61} strokeWidth={1.1} /><Sparkles size={19} /></div><div className="art-chip chip-a"><Check size={13} /> AI toolkit</div><div className="art-chip chip-b"><Activity size={13} /> Static checks ready</div><div className="art-small-code"><span>const</span> quality = <b>∞</b></div></div>
    </div>
    <div className="metrics-grid">
      <Metric icon={History} label="Recent runs" value={String(history.length)} detail="saved sessions" color="violet" />
      <Metric icon={Sparkles} label="AI tool runs" value={String(aiRuns)} detail="in recent history" color="green" />
      <Metric icon={Shield} label="Static checks" value={String(staticChecks)} detail="in recent history" color="blue" />
      <Metric icon={Code2} label="Code lines" value={String(codeLines)} detail="across recent sessions" color="orange" />
    </div>
    <div className="section-title-row"><div><div className="eyebrow">YOUR TOOLKIT</div><h2>What are we working on?</h2></div><div className="dashboard-tool-actions"><button className="text-button" onClick={() => changePage('ide')}>Open code playground <ArrowRight size={14} /></button><button className="text-button" onClick={() => changePage('generate')}>Explore all tools <ArrowRight size={14} /></button></div></div>
    <div className="tool-grid">{tools.map((tool) => <button className="tool-card" key={tool.id} onClick={() => changePage(tool.id)}>
      <div className={`tool-icon ${tool.color}`}><tool.icon size={18} strokeWidth={1.8} /></div><ArrowUpRight size={16} className="tool-arrow" />
      <strong>{tool.label}</strong><span>{tool.description}</span>
    </button>)}</div>
    <div className="recent-section"><div className="section-title-row compact"><div><div className="eyebrow">PICK UP WHERE YOU LEFT OFF</div><h2>Recent sessions</h2></div><button className="text-button" onClick={() => changePage('history')}>View history <ArrowRight size={14} /></button></div>
      {history.length ? <div className="recent-list">{history.slice(0, 3).map((entry) => <div className="recent-item" key={entry.id}><div className={`tool-icon small ${tools.find((item) => item.id === entry.tool)?.color ?? 'blue'}`}><Code2 size={15} /></div><div><strong>{entry.prompt || `${entry.tool} · ${entry.language}`}</strong><span>{entry.language.toUpperCase()} <i /> {new Date(entry.created_at).toLocaleString()}</span></div><ArrowUpRight size={15} className="muted" /></div>)}</div> : <div className="recent-empty"><span>No sessions yet.</span><button onClick={() => changePage('generate')}>Create your first one <ArrowRight size={13} /></button></div>}
    </div>
    <div className="trust-note"><BadgeCheck size={16} /><span>AI-powered assistance, with you in control. Review every suggestion before it ships.</span><button onClick={() => changePage('settings')}>Learn about privacy <ArrowRight size={13} /></button></div>
  </div>
}

function Metric({ icon: Icon, label, value, detail, color }: { icon: typeof Code2; label: string; value: string; detail: string; color: string }) {
  return <div className="metric-card"><div className={`metric-icon ${color}`}><Icon size={16} /></div><span className="metric-label">{label}</span><strong>{value}</strong><small>{detail}</small></div>
}

function ResultPanel({ result, tool, findings, resultCode, onCopy, onOpenInPlayground, copied }: { result: Result; tool: Tool; findings: Finding[]; resultCode: string | null; onCopy: (value: string) => void; onOpenInPlayground: (code: string) => void; copied: boolean }) {
  const summary = typeof result.summary === 'string' ? result.summary : typeof result.explanation === 'string' ? result.explanation : typeof result.overview === 'string' ? result.overview : ''
  return <div className="result-content">
    {tool === 'analyze' && <>
      <div className="score-card"><div className="score-ring"><strong>{findings.filter((item) => item.severity === 'error').length}</strong><span>errors</span></div><div><strong>{findings.length} finding{findings.length === 1 ? '' : 's'}</strong><span>{String(result.summary ?? 'Static checks complete')}</span></div></div>
      {findings.map((finding, index) => <FindingCard finding={finding} key={`${finding.message}-${index}`} />)}
      <div className="source-note"><Terminal size={13} /> Lightweight static analysis · Not a substitute for a compiler or linter</div>
    </>}
    {tool === 'review' && <>
      <div className="review-score"><div className="score-circle"><strong>{String(result.score ?? '—')}</strong><span>/ 100</span></div><div><div className="eyebrow">CODE HEALTH</div><h3>{String(result.summary ?? 'Review complete')}</h3></div></div>
      {Array.isArray(result.strengths) && result.strengths.length > 0 && <div className="strengths"><strong><Check size={14} /> What’s working well</strong>{(result.strengths as string[]).map((item) => <span key={item}><Check size={13} />{item}</span>)}</div>}
      {findings.map((finding, index) => <FindingCard finding={finding} key={`${finding.message}-${index}`} />)}
    </>}
    {tool === 'debug' && <>
      <div className="result-summary"><div className="success-icon"><Check size={15} /></div><div><strong>Updated code is ready</strong><span>{String(result.explanation ?? '')}</span></div></div>
      {Array.isArray(result.corrections) && <div className="correction-list"><h4>What changed</h4>{(result.corrections as string[]).map((item, index) => <div key={`${item}-${index}`}><span>{String(index + 1).padStart(2, '0')}</span>{item}</div>)}</div>}
    </>}
    {tool === 'generate' && <>
      <div className="result-summary"><div className="success-icon"><Sparkles size={15} /></div><div><strong>Your code is ready</strong><span>{String(result.explanation ?? '')}</span></div></div>
    </>}
    {(tool === 'generate' || tool === 'debug') && resultCode && <div className="output-code"><div className="output-code-head"><span><FileCode2 size={14} /> Generated code</span><div className="output-code-actions"><button className="output-code-open" onClick={() => onOpenInPlayground(resultCode)}><Code2 size={13} /> Open in playground</button><button onClick={() => onCopy(resultCode)}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button></div></div><pre><code>{resultCode}</code></pre></div>}
    {tool === 'explain' && <>
      <div className="explain-overview"><div className="tool-icon small cyan"><Lightbulb size={15} /></div><div><strong>In a nutshell</strong><span>{String(result.overview ?? '')}</span></div></div>
      {Array.isArray(result.line_explanations) && <div className="line-explanations">{(result.line_explanations as { line: number; code: string; explanation: string }[]).map((item, index) => <div className="explain-line" key={`${item.line}-${index}`}><span className="line-number">{item.line}</span><div><code>{item.code}</code><p>{item.explanation}</p></div></div>)}</div>}
    </>}
    {tool === 'tests' && <>
      <div className="result-summary"><div className="success-icon"><FlaskConical size={15} /></div><div><strong>{Array.isArray(result.cases) ? result.cases.length : 0} suggested test cases</strong><span>Review expected outputs and adapt them to your environment.</span></div></div>
      {Array.isArray(result.cases) && <div className="test-cases">{(result.cases as { name: string; category: string; input: string; expected_output: string; explanation: string }[]).map((test) => <div className="test-card" key={test.name}><div><strong>{test.name}</strong><span className={`category-tag ${test.category}`}>{test.category}</span></div><p>{test.explanation}</p><code>input: {test.input}</code><code>expected: {test.expected_output}</code></div>)}</div>}
      {resultCode && <div className="output-code"><div className="output-code-head"><span><FileCode2 size={14} /> Test code · {String(result.framework ?? 'default')}</span><div className="output-code-actions"><button className="output-code-open" onClick={() => onOpenInPlayground(resultCode)}><Code2 size={13} /> Open in playground</button><button onClick={() => onCopy(resultCode)}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button></div></div><pre><code>{resultCode}</code></pre></div>}
    </>}
    {!['analyze', 'review', 'debug', 'generate', 'explain', 'tests'].includes(tool) && <p>{summary}</p>}
  </div>
}

function FindingCard({ finding }: { finding: Finding }) {
  const Icon = finding.severity === 'error' ? ShieldAlert : finding.severity === 'warning' ? CircleHelp : Lightbulb
  return <div className={`finding-card finding-${finding.severity}`}><div className="finding-title"><span className="finding-icon"><Icon size={14} /></span><strong>{finding.message}</strong>{finding.line && <span className="line-tag">Line {finding.line}</span>}<span className={`severity-tag ${finding.severity}`}>{finding.severity}</span></div><p>{finding.explanation}</p><div className="finding-suggestion"><ArrowRight size={13} /><span>{finding.suggestion}</span></div></div>
}

function EmptyState({ icon: Icon, title, detail }: { icon: typeof Code2; title: string; detail: string }) {
  return <div className="empty-state"><div><Icon size={22} /></div><strong>{title}</strong><span>{detail}</span></div>
}

function ProfilePage({ token, user }: { token: string; user: SessionUser }) {
  const [displayName, setDisplayName] = useState(user.email.split('@')[0])
  const [age, setAge] = useState('')
  const [mobileNumber, setMobileNumber] = useState('')
  const [profileLoading, setProfileLoading] = useState(true)
  const [profileSaving, setProfileSaving] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileNotice, setProfileNotice] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordSaving, setPasswordSaving] = useState(false)
  const [passwordError, setPasswordError] = useState('')
  const [passwordNotice, setPasswordNotice] = useState('')

  useEffect(() => {
    let activeRequest = true
    void fetch(`${API}/auth/profile`, { headers: { Authorization: `Bearer ${token}` } })
      .then(async (response) => {
        const data = await response.json() as ProfileData | { detail?: string }
        if (!response.ok) throw new Error('detail' in data ? data.detail ?? 'Could not load your profile.' : 'Could not load your profile.')
        return data as ProfileData
      })
      .then((data) => {
        if (!activeRequest) return
        setDisplayName(data.display_name)
        setAge(data.age === null ? '' : String(data.age))
        setMobileNumber(data.mobile_number ?? '')
      })
      .catch((caught: unknown) => {
        if (activeRequest) setProfileError(caught instanceof Error ? caught.message : 'Could not load your profile.')
      })
      .finally(() => {
        if (activeRequest) setProfileLoading(false)
      })
    return () => { activeRequest = false }
  }, [token])

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setProfileError('')
    setProfileNotice('')
    const ageValue = age.trim() ? Number(age) : null
    if (ageValue !== null && (!Number.isInteger(ageValue) || ageValue < 1 || ageValue > 120)) {
      setProfileError('Enter an age between 1 and 120, or leave it blank.')
      return
    }
    setProfileSaving(true)
    try {
      const response = await fetch(`${API}/auth/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          display_name: displayName.trim(),
          age: ageValue,
          mobile_number: mobileNumber.trim() || null,
        }),
      })
      const data = await response.json() as ProfileData | { detail?: string }
      if (!response.ok) throw new Error('detail' in data ? data.detail ?? 'Could not save your profile.' : 'Could not save your profile.')
      const saved = data as ProfileData
      setDisplayName(saved.display_name)
      setAge(saved.age === null ? '' : String(saved.age))
      setMobileNumber(saved.mobile_number ?? '')
      setProfileNotice('Your profile has been updated.')
    } catch (caught) {
      setProfileError(caught instanceof Error ? caught.message : 'Could not save your profile.')
    } finally {
      setProfileSaving(false)
    }
  }

  async function changePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPasswordError('')
    setPasswordNotice('')
    if (newPassword !== confirmPassword) {
      setPasswordError('The new passwords do not match.')
      return
    }
    if (newPassword === currentPassword) {
      setPasswordError('Choose a new password different from your current one.')
      return
    }
    setPasswordSaving(true)
    try {
      const response = await fetch(`${API}/auth/change-password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      })
      const data = await response.json() as { detail?: string; message?: string }
      if (!response.ok) throw new Error(data.detail ?? 'Could not change your password.')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setPasswordNotice(data.message ?? 'Your password has been updated.')
    } catch (caught) {
      setPasswordError(caught instanceof Error ? caught.message : 'Could not change your password.')
    } finally {
      setPasswordSaving(false)
    }
  }

  return <div className="profile-layout">
    <section className="panel settings-card profile-card">
      <div className="settings-section-head"><div className="tool-icon blue"><BadgeCheck size={17} /></div><div><h2>Personal information</h2><p>Update the details associated with your account.</p></div></div>
      {profileLoading ? <div className="api-usage-loading"><LoaderCircle size={14} className="spin" /> Loading profile…</div> : <>
        {profileError && <div className="error-banner" role="alert"><ShieldAlert size={15} /><div><strong>Profile update failed</strong><span>{profileError}</span></div></div>}
        {profileNotice && <div className="profile-notice" role="status"><Check size={14} />{profileNotice}</div>}
        <form className="profile-form" onSubmit={(event) => void saveProfile(event)}>
          <div className="profile-form-grid">
            <label className="profile-field profile-field-full">Account email
              <input value={user.email} readOnly aria-readonly="true" />
            </label>
            <label className="profile-field">Full name
              <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} maxLength={120} autoComplete="name" required />
            </label>
            <label className="profile-field">Age
              <input type="number" value={age} onChange={(event) => setAge(event.target.value)} min={1} max={120} inputMode="numeric" placeholder="Optional" />
            </label>
            <label className="profile-field profile-field-full">Mobile number
              <input type="tel" value={mobileNumber} onChange={(event) => setMobileNumber(event.target.value)} maxLength={32} autoComplete="tel" placeholder="Include country code if needed" />
            </label>
          </div>
          <button className="button button-primary profile-submit" type="submit" disabled={profileSaving || profileLoading}>
            {profileSaving ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />}
            {profileSaving ? 'Saving…' : 'Save profile'}
          </button>
        </form>
      </>}
    </section>

    <section className="panel settings-card profile-card">
      <div className="settings-section-head"><div className="tool-icon violet"><LockKeyhole size={17} /></div><div><h2>Change password</h2><p>Confirm your current password before choosing a new one.</p></div></div>
      {passwordError && <div className="error-banner" role="alert"><ShieldAlert size={15} /><div><strong>Password was not changed</strong><span>{passwordError}</span></div></div>}
      {passwordNotice && <div className="profile-notice" role="status"><Check size={14} />{passwordNotice}</div>}
      <form className="profile-form" onSubmit={(event) => void changePassword(event)}>
        <div className="profile-form-grid">
          <label className="profile-field profile-field-full">Current password
            <input type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} autoComplete="current-password" required />
          </label>
          <label className="profile-field">New password
            <input type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} minLength={8} maxLength={128} autoComplete="new-password" required />
          </label>
          <label className="profile-field">Confirm new password
            <input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} minLength={8} maxLength={128} autoComplete="new-password" required />
          </label>
        </div>
        <p className="profile-password-hint">Use at least 8 characters. Your current session stays signed in after changing your password.</p>
        <button className="button button-primary profile-submit" type="submit" disabled={passwordSaving}>
          {passwordSaving ? <LoaderCircle size={14} className="spin" /> : <LockKeyhole size={14} />}
          {passwordSaving ? 'Updating…' : 'Update password'}
        </button>
      </form>
    </section>
  </div>
}

function SettingsPage({ status, databaseName, authProvider, providerLimits, providerLimitsError, onRefreshProviderLimits }: { status: 'online' | 'offline'; databaseName: string; authProvider: string; providerLimits: ProviderLimits | null; providerLimitsError: string; onRefreshProviderLimits: () => void }) {
  return <div className="settings-layout">
    <section className="panel settings-card"><div className="settings-section-head"><div className="tool-icon violet"><Activity size={17} /></div><div><h2>Provider rate limits</h2><p>Limits are set by Google and Groq, not by CodeGuard AI.</p></div><button className="text-button provider-refresh" onClick={onRefreshProviderLimits}>Refresh</button></div>
      {providerLimits ? <div className="provider-limit-grid">
        <ProviderLimitCard name="Google Gemini" info={providerLimits.providers.google} tasks="Code generation, debugging, reviews, and tests" />
        <ProviderLimitCard name="Groq" info={providerLimits.providers.groq} tasks="Code explanations" />
      </div> : providerLimitsError ? <div className="error-banner" role="alert"><ShieldAlert size={15} /><div><strong>Couldn’t load provider limits</strong><span>{providerLimitsError}</span></div></div> : <div className="api-usage-loading"><LoaderCircle size={14} className="spin" /> Loading provider limits…</div>}
      <p className="api-usage-note">Provider limits vary by account, project, model, and time window. Google does not include your project’s RPM/TPM/RPD limit values in normal API responses; use its live limits page. Groq limits below are read from the latest API response headers.</p>
    </section>
    <section className="panel settings-card"><div className="settings-section-head"><div className="tool-icon blue"><Settings2 size={17} /></div><div><h2>Task-based AI routing</h2><p>Provider API keys remain on the backend.</p></div></div>
      <div className="provider-row"><div className="provider-logo"><Sparkles size={18} /></div><div><strong>Groq · {providerLimits?.providers.groq.model ?? 'model configured in backend'}</strong><span>Used for lighter code-explanation requests.</span></div><span className={`connection-pill ${providerLimits?.providers.groq.configured ? 'connected' : ''}`}><span />{providerLimits?.providers.groq.configured ? 'Configured' : 'Key missing'}</span></div>
      <div className="provider-row"><div className="provider-logo google-provider-logo"><Sparkles size={18} /></div><div><strong>Google Gemini · {providerLimits?.providers.google.model ?? 'model configured in backend'}</strong><span>Used for code generation, debugging, reviews, and tests.</span></div><span className={`connection-pill ${providerLimits?.providers.google.configured ? 'connected' : ''}`}><span />{providerLimits?.providers.google.configured ? 'Configured' : 'Key missing'}</span></div>
      <div className="config-callout"><LockKeyhole size={16} /><div><strong>Configure keys and optional models on the server</strong><p>Set <code>GROQ_API_KEY</code> and <code>GOOGLE_API_KEY</code> in <code>backend/.env</code>. Optional model overrides are <code>GROQ_AI_MODEL</code> and <code>GOOGLE_AI_MODEL</code>. Restart the API after changing settings.</p></div></div>
      <div className="settings-info"><span>API status</span><strong>{status === 'online' ? 'Backend connected' : 'Backend unavailable'}</strong><span>Secret handling</span><strong>Server-side environment only</strong></div>
    </section>
    <section className="panel settings-card"><div className="settings-section-head"><div className="tool-icon blue"><Activity size={17} /></div><div><h2>Database connection</h2><p>History and analysis records are stored in your configured database.</p></div></div>
      <div className="provider-row"><div className="provider-logo"><Shield size={18} /></div><div><strong>{databaseName}</strong><span>Server-side SQLAlchemy connection</span></div><span className={`connection-pill ${status === 'online' ? 'connected' : ''}`}><span />{status === 'online' ? 'Connected' : 'Unavailable'}</span></div>
      <div className="config-callout"><LockKeyhole size={16} /><div><strong>Local database storage</strong><p>SQLite stores this workspace at <code>backend/codeguard.db</code>. Supabase or PostgreSQL can be selected later by changing the backend database URL.</p></div></div>
    </section>
    <section className="panel settings-card"><div className="settings-section-head"><div className="tool-icon green"><Shield size={17} /></div><div><h2>Privacy & data</h2><p>CodeGuard is designed to keep you in control.</p></div></div>
      <div className="preference-row"><div><strong>Sign-in</strong><span>{authProvider === 'local' ? 'Local accounts; passwords are salted and hashed before storage.' : 'Authentication is delegated to Supabase Auth.'}</span></div><BadgeCheck size={17} className="preference-check" /></div>
      <div className="preference-row"><div><strong>Code processing</strong><span>Code is sent to your configured AI provider only when you run an AI tool.</span></div><BadgeCheck size={17} className="preference-check" /></div>
      <div className="preference-row"><div><strong>Session history</strong><span>Runs are saved to the configured database for workspace history.</span></div><BadgeCheck size={17} className="preference-check" /></div>
      <div className="preference-row"><div><strong>Static analysis</strong><span>Error detector runs basic checks locally on your API without calling an AI model.</span></div><BadgeCheck size={17} className="preference-check" /></div>
    </section>
    <div className="settings-footnote"><CircleHelp size={14} /> Local sign-in is intended for development. Use HTTPS and a production-grade identity provider before public deployment.</div>
  </div>
}

function ProviderLimitCard({ name, info, tasks }: { name: string; info: ProviderInfo; tasks: string }) {
  const rate = info.rate_limits
  const requestsMeterAvailable = rate?.requests_limit != null && rate.requests_remaining != null
  const tokensMeterAvailable = rate?.tokens_limit != null && rate.tokens_remaining != null
  return <article className="provider-limit-card">
    <div className="provider-limit-title"><strong>{name}</strong><span className={`connection-pill ${info.configured ? 'connected' : ''}`}><span />{info.configured ? 'Key configured' : 'Key missing'}</span></div>
    <div className="provider-limit-model">{info.model}</div>
    <p>{tasks}</p>
    {!info.configured ? <div className="provider-limit-empty">Add the provider key in <code>backend/.env</code>.</div> : <>
      {requestsMeterAvailable && rate && <ProviderRateMeter label="Requests per day" remaining={rate.requests_remaining!} limit={rate.requests_limit!} reset={rate.requests_reset} />}
      {tokensMeterAvailable && rate && <ProviderRateMeter label="Tokens per minute" remaining={rate.tokens_remaining!} limit={rate.tokens_limit!} reset={rate.tokens_reset} />}
      {!requestsMeterAvailable && !tokensMeterAvailable && <div className="provider-limit-empty">{name === 'Google Gemini' ? 'Google does not return your project’s quota numbers with API responses.' : 'Make an explanation request to read live Groq rate-limit headers.'}</div>}
      {rate?.observed_at && <small className="provider-limit-observed">Last observed {new Date(rate.observed_at).toLocaleString()}</small>}
    </>}
    <a className="provider-limits-link" href={info.limits_url} target="_blank" rel="noreferrer">View live {name} limits <ArrowUpRight size={13} /></a>
  </article>
}

function ProviderRateMeter({ label, remaining, limit, reset }: { label: string; remaining: number; limit: number; reset?: string | null }) {
  const used = Math.max(0, limit - remaining)
  const percent = limit > 0 ? Math.min(100, used / limit * 100) : 0
  return <div className="provider-rate-meter">
    <div><span>{label}</span><strong>{remaining.toLocaleString()} / {limit.toLocaleString()} remaining</strong></div>
    <div className="api-usage-track" role="progressbar" aria-label={`${label} consumed`} aria-valuemin={0} aria-valuemax={limit} aria-valuenow={used}><span style={{ width: `${percent}%` }} /></div>
    {reset && <small>Resets in {reset}</small>}
  </div>
}

export default App
