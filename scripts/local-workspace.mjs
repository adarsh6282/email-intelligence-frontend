import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { parseArgs } from 'node:util'
import { fileURLToPath } from 'node:url'
import { createServer, preview } from 'vite'
import { workspaceProxy } from './workspace-proxy.mjs'

const { values } = parseArgs({
  options: { preview: { type: 'boolean' }, port: { type: 'string' }, strictPort: { type: 'boolean' }, open: { type: 'boolean' } },
})
const isolated = process.env.EMAIL_WORKSPACE_PROFILE === 'e2e'
const port = values.port === undefined ? (isolated ? 5174 : undefined) : Number(values.port)
if (port !== undefined && (!Number.isInteger(port) || port < 1 || port > 65535)) throw new Error('Supply a valid workspace port.')

const clientRoot = fileURLToPath(new URL('../', import.meta.url))
const serverRoot = fileURLToPath(new URL('../../server/', import.meta.url))
const token = randomBytes(32).toString('hex')
const backend = fork(fileURLToPath(new URL('../../server/node_modules/ts-node/dist/bin.js', import.meta.url)), ['src/server.ts'], {
  cwd: serverRoot,
  env: { ...process.env, NODE_ENV: 'development', PORT: '0', LOCAL_ANSWER_API_TOKEN: token },
  stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
})

const ready = new Promise((resolve, reject) => {
  const timer = setTimeout(() => finish(new Error('The local backend did not start within 60 seconds.')), 60_000)
  function onMessage(message) {
    if (message?.type === 'workspace-ready' && Number.isInteger(message.port) && message.port > 0 && message.port <= 65535) {
      finish(null, message.port)
    }
  }
  function onExit() { finish(new Error('The local backend stopped before it was ready.')) }
  function finish(error, apiPort) {
    clearTimeout(timer)
    backend.off('message', onMessage)
    backend.off('error', finish)
    backend.off('exit', onExit)
    if (error) reject(error)
    else resolve(apiPort)
  }
  backend.on('message', onMessage)
  backend.once('error', finish)
  backend.once('exit', onExit)
})

let web
let stopping = false
async function stop() {
  if (stopping) return
  stopping = true
  if (backend.connected) backend.disconnect()
  await web?.close()
}

process.once('SIGINT', () => void stop())
process.once('SIGTERM', () => void stop())

try {
  const apiPort = await ready
  const { plugin, proxy } = workspaceProxy(apiPort, token)
  const options = { port, strictPort: isolated || values.strictPort, open: values.open, proxy }
  const config = { root: clientRoot, plugins: [plugin] }
  web = values.preview ? await preview({ ...config, preview: options }) : await createServer({ ...config, server: options })
  if (stopping || !backend.connected) {
    await web.close()
    if (!stopping) throw new Error('The local backend stopped while starting the workspace.')
  } else {
    backend.once('exit', () => {
      if (stopping) return
      console.error('The local backend stopped. Restart the workspace.')
      process.exitCode = 1
      void stop()
    })
    if (!values.preview) await web.listen()
    web.printUrls()
  }
} catch (error) {
  if (!stopping) {
    console.error(error instanceof Error ? error.message : 'Could not start the local workspace.')
    process.exitCode = 1
  }
  await stop()
}
