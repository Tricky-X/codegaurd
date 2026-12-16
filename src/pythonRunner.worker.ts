import { loadPyodide } from 'pyodide'

type RunRequest = { channel: string; code: string }
type RunResponse = { channel: string; kind: 'ready' | 'log' | 'error' | 'done'; text?: string }
type WorkerScope = {
  location: Location
  addEventListener(type: 'message', listener: (event: MessageEvent<RunRequest>) => void, options?: AddEventListenerOptions): void
  postMessage(message: RunResponse): void
}

const workerScope = self as unknown as WorkerScope

workerScope.addEventListener('message', async (event: MessageEvent<RunRequest>) => {
  const { channel, code } = event.data
  const send = (kind: RunResponse['kind'], text?: string) => {
    workerScope.postMessage({ channel, kind, text } satisfies RunResponse)
  }

  try {
    const pyodide = await loadPyodide({ indexURL: new URL('/pyodide/', workerScope.location.href).href })
    pyodide.setStdout({ batched: (text) => send('log', text) })
    pyodide.setStderr({ batched: (text) => send('error', text) })
    send('ready')

    globalThis.fetch = () => Promise.reject(new Error('Network access is disabled in the Python playground.'))
    const result = await pyodide.runPythonAsync(code)
    if (result !== null && result !== undefined) {
      send('log', result.toString())
      if (typeof result === 'object' && 'destroy' in result && typeof result.destroy === 'function') result.destroy()
    }
    send('done')
  } catch (caught) {
    send('error', caught instanceof Error ? caught.message : 'Python execution failed.')
    send('done')
  }
}, { once: true })
