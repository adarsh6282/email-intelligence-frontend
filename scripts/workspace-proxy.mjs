const apiPath = /^\/api(?:\/|\?|$)/

export function isWorkspaceRequest(request) {
  const { headers, socket } = request
  const expectedHosts = [`127.0.0.1:${socket.localPort}`, `localhost:${socket.localPort}`]
  return expectedHosts.includes(headers.host) &&
    headers['sec-fetch-site'] === 'same-origin' &&
    headers['x-email-workspace'] === '1' &&
    (headers.origin === undefined || headers.origin === `http://${headers.host}`)
}

export function workspaceProxy(port, token) {
  function guard(server) {
    server.middlewares.use((request, response, next) => {
      if (!apiPath.test(request.url ?? '') || isWorkspaceRequest(request)) {
        next()
        return
      }
      response.writeHead(403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      response.end(JSON.stringify({ message: 'Open the workspace at its local address.' }))
    })
  }

  return {
    plugin: { name: 'local-workspace-access', configureServer: guard, configurePreviewServer: guard },
    proxy: {
      [apiPath.source]: {
        target: `http://127.0.0.1:${port}`,
        headers: { Authorization: `Bearer ${token}` },
      },
    },
  }
}
