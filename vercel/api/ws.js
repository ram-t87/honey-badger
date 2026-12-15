const http = require('http');
const net = require('net');
const { WebSocketServer } = require('ws');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function allowedIds() {
  const raw = [process.env.XRAY_UUIDS || '', process.env.XRAY_UUID || ''].join(',');
  return new Set(
    raw.split(/[,\s]+/).map((s) => s.trim()).filter((s) => UUID_RE.test(s)).map((s) => s.toLowerCase().replace(/-/g, ''))
  );
}


function parseHeader(buf) {
  if (buf.length < 18) return null;
  if (buf[0] !== 0) return { ok: false };
  const uuid = buf.subarray(1, 17).toString('hex');
  const addonLen = buf[17];
  let pos = 18 + addonLen;
  if (buf.length < pos + 4) return null;
  const cmd = buf[pos];
  const port = buf.readUInt16BE(pos + 1);
  const atype = buf[pos + 3];
  pos += 4;
  let host;
  if (atype === 1) {
    if (buf.length < pos + 4) return null;
    host = Array.from(buf.subarray(pos, pos + 4)).join('.');
    pos += 4;
  } else if (atype === 2) {
    if (buf.length < pos + 1) return null;
    const len = buf[pos];
    pos += 1;
    if (buf.length < pos + len) return null;
    host = buf.subarray(pos, pos + len).toString('utf8');
    pos += len;
  } else if (atype === 3) {
    if (buf.length < pos + 16) return null;
    const parts = [];
    for (let i = 0; i < 8; i++) parts.push(buf.readUInt16BE(pos + i * 2).toString(16));
    host = parts.join(':');
    pos += 16;
  } else {
    return { ok: false };
  }
  return { ok: true, uuid, cmd, port, host, rest: buf.subarray(pos) };
}

const server = http.createServer((req, res) => {
  res.statusCode = 404;
  res.end('not found');
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  const url = (req.url || '').split('?')[0];
  if (url !== '/ws' && url !== '/api/ws') {
    socket.destroy();
    return;
  }
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

wss.on('connection', (ws) => {
  const allowed = allowedIds();
  let socket = null;
  let headerDone = false;
  let buffer = Buffer.alloc(0);
  let responseStarted = false;

  const closeAll = () => {
    if (socket) { socket.destroy(); socket = null; }
    try { ws.terminate(); } catch (e) {}
  };

  ws.on('message', (data) => {
    const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
    if (headerDone) {
      if (socket && chunk.length) socket.write(chunk);
      return;
    }
    buffer = Buffer.concat([buffer, chunk]);
    const parsed = parseHeader(buffer);
    if (!parsed) {
      if (buffer.length > 1024) closeAll();
      return;
    }
    if (!parsed.ok || parsed.cmd !== 1) return closeAll();
    if (!allowed.has(parsed.uuid)) return closeAll();

    headerDone = true;
    const rest = parsed.rest;
    buffer = Buffer.alloc(0);

    socket = net.connect({ host: parsed.host, port: parsed.port }, () => {
      if (rest.length) socket.write(rest);
    });
    socket.on('data', (out) => {
      if (ws.readyState !== ws.OPEN) return;
      if (!responseStarted) {
        responseStarted = true;
        ws.send(Buffer.concat([Buffer.from([0, 0]), out]));
      } else {
        ws.send(out);
      }
    });
    socket.on('error', closeAll);
    socket.on('close', () => { try { ws.terminate(); } catch (e) {} });
  });

  ws.on('close', () => { if (socket) socket.destroy(); });
  ws.on('error', closeAll);
});

module.exports = server;
