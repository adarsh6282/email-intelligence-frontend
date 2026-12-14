import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import test from 'node:test'
import { createServer } from 'vite'
import { workspaceProxy } from '../scripts/workspace-proxy.mjs'

test('the local Vite proxy authorizes workspace requests and blocks cross-origin requests', async context => {
  const token = 'server-only-test-credential'
  const received: (string | undefined)[] = []
  const backend = createHttpServer((req, res) => {
    received.push(req.headers.authorization)
    res.end('protected response')
  })
  await new Promise<void>(resolve => backend.listen(0, '127.0.0.1', resolve))
  context.after(() => {
    backend.closeAllConnections()
    backend.close()
  })
  const backendPort = (backend.address() as AddressInfo).port
  const { plugin, proxy } = workspaceProxy(backendPort, token)
  const vite = await createServer({
    configFile: false,
    plugins: [plugin],
    server: { host: '127.0.0.1', port: 0, cors: false, ws: false, proxy },
  })
  context.after(() => vite.close())
  await vite.listen()
  const origin = `http://127.0.0.1:${(vite.httpServer?.address() as AddressInfo).port}`
  const url = origin + '/api/emails/'
  const headers = { 'Sec-Fetch-Site': 'same-origin', 'X-Email-Workspace': '1' }
  const response = await fetch(url, { headers: { ...headers, Authorization: 'Bearer caller-value' } })
  assert.equal(response.status, 200)
  assert.equal(await response.text(), 'protected response')
  assert.equal(response.headers.has('Authorization'), false)
  assert.deepEqual(received, [`Bearer ${token}`])

  for (const unsafeHeaders of [
    {},
    { ...headers, 'Sec-Fetch-Site': 'cross-site' },
    { ...headers, 'Sec-Fetch-Site': 'same-site' },
    { ...headers, Origin: 'https://other.example' },
  ]) {
    const blocked = await fetch(url, { headers: unsafeHeaders })
    assert.equal(blocked.status, 403)
    assert.equal(blocked.headers.has('Access-Control-Allow-Origin'), false)
    await blocked.text()
  }
  assert.equal(received.length, 1)
})
