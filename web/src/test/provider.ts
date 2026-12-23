import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Asked = { path: string; body: string; headers: IncomingMessage['headers'] };
/** A pretend provider on this machine. It answers the way the real one documents, and remembers what it was asked. */
export async function pretend(answer: (a: Asked) => [number, object], run: (port: number, asked: Asked[]) => Promise<void>) {
  const asked: Asked[] = [], server = createServer(async (req, res) => {
    let body = ''; for await (const part of req) body += part;
    const a = { path: `${req.method} ${req.url}`, body, headers: req.headers }; asked.push(a);
    const [status, json] = answer(a); res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json));
  }).listen(0);
  await new Promise((r) => server.once('listening', r));
  try { await run((server.address() as AddressInfo).port, asked); } finally { server.close(); }
}
