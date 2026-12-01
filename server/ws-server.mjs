import http from 'node:http';
import { WebSocketServer } from 'ws';
import { handleVaultRequest } from './local-vault.mjs';

export function attachReadingRoomWs(wss) {
  /** @type {Map<import('ws').WebSocket, { id: string, state: any }>} */
  const clients = new Map();

  function broadcast(payload, excludeSocket = null) {
    const raw = JSON.stringify(payload);
    for (const [sock] of clients.entries()) {
      if (sock !== excludeSocket && sock.readyState === 1) {
        sock.send(raw);
      }
    }
  }

  wss.on('connection', (ws) => {
    let clientId = '';

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(String(data));
        if (msg.type === 'join' && msg.state?.id) {
          clientId = msg.state.id;
          clients.set(ws, { id: clientId, state: msg.state });

          const peers = [];
          for (const [otherWs, entry] of clients.entries()) {
            if (otherWs !== ws) peers.push(entry.state);
          }
          ws.send(JSON.stringify({ type: 'snapshot', peers }));
          broadcast({ type: 'peer_update', state: msg.state }, ws);
          return;
        }

        if (msg.type === 'update' && msg.state?.id) {
          clientId = msg.state.id;
          clients.set(ws, { id: clientId, state: msg.state });
          broadcast({ type: 'peer_update', state: msg.state }, ws);
        }
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      if (clientId) {
        clients.delete(ws);
        broadcast({ type: 'peer_leave', id: clientId }, ws);
      }
    });

    ws.on('error', () => {
      if (clientId) {
        clients.delete(ws);
        broadcast({ type: 'peer_leave', id: clientId }, ws);
      }
    });
  });
}

// Run standalone dev backend (HTTP Local Vault + WebSocket Presence Relay)
const entryPath = process.argv[1] ? process.argv[1].replace(/\\/g, '/') : '';
const isDirect =
  Boolean(entryPath) &&
  (import.meta.url === `file://${entryPath}` || entryPath.endsWith('ws-server.mjs'));

if (isDirect) {
  const port = Number(process.env.WS_PORT || 3001);
  const enableVault = process.env.ONLINE_RELAY_ONLY !== '1';
  const server = http.createServer(async (req, res) => {
    if (enableVault && (await handleVaultRequest(req, res))) return;
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ReadingRoom Presence Relay Ready\n');
  });

  const wss = new WebSocketServer({ server });
  attachReadingRoomWs(wss);

  server.listen(port, () => {
    console.log(
      `[ReadingRoom Backend] listening on http://localhost:${port} (vault=${enableVault ? 'on' : 'relay-only'})`
    );
  });
}
