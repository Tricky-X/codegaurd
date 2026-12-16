import { copyFileSync, mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const packageDirectory = dirname(require.resolve('pyodide/package.json'))
const destination = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'pyodide')
const runtimeFiles = [
  'pyodide.asm.mjs',
  'pyodide.asm.wasm',
  'pyodide-lock.json',
  'python_stdlib.zip',
]

mkdirSync(destination, { recursive: true })
for (const file of runtimeFiles) {
  copyFileSync(join(packageDirectory, file), join(destination, file))
}
