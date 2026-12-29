import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { GoogleGenAI, type Interactions } from '@google/genai';

type Step = Interactions.Step;
export interface Reply {
  status?: string;
  steps?: Step[];
  /** Answer with this HTTP error instead. */
  httpError?: number;
  /** Never answer. */
  hang?: boolean;
}

export const call = (name: string, args: object, id = `call-${name}`): Step => ({
  type: 'function_call',
  id,
  name,
  arguments: args,
});
export const thought = (signature: string): Step => ({ type: 'thought', signature });
export const says = (text: string): Step => ({ type: 'model_output', content: [{ type: 'text', text }] });

/**
 * A stand-in for Google's server on this computer. It gives the scripted replies
 * in order and keeps every request, so tests can check what was really sent.
 */
export async function fakeGemini(replies: Reply[]) {
  const requests: { path: string; key: string; body: any }[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      requests.push({
        path: req.url!,
        key: String(req.headers['x-goog-api-key'] ?? ''),
        body: JSON.parse(Buffer.concat(chunks).toString()),
      });
      const reply = replies[Math.min(requests.length, replies.length) - 1];
      if (reply.hang) return;
      res.setHeader('Content-Type', 'application/json');
      if (reply.httpError) {
        res.statusCode = reply.httpError;
        res.end(JSON.stringify({ error: { code: reply.httpError, message: 'uji', status: 'UJI' } }));
        return;
      }
      const wantsTool = reply.steps?.some((s) => s.type === 'function_call');
      res.end(
        JSON.stringify({
          id: `interaksi-${requests.length}`,
          object: 'interaction',
          status: reply.status ?? (wantsTool ? 'requires_action' : 'completed'),
          steps: reply.steps ?? [],
        })
      );
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  const { port } = server.address() as AddressInfo;
  return {
    ai: new GoogleGenAI({ apiKey: 'kunci-uji', httpOptions: { baseUrl: `http://127.0.0.1:${port}` } }),
    requests,
    close() {
      server.closeAllConnections();
      server.close();
    },
  };
}
