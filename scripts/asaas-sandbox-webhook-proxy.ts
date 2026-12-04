import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';
import { localDirectory } from '../packages/foundation/src/index.js';

const maxBody = 24_576;
const settings = z.strictObject({
  connection: z.uuid(),
  webhookToken: z.string().min(32).max(255).regex(/^\S+$/).refine(token => !token.startsWith('$aact_')),
});
const hash = (value: string) => createHash('sha256').update(value).digest();

function end(res: ServerResponse, status: number) {
  res.writeHead(status, { 'cache-control':'no-store', 'content-length':'0' }).end();
}

async function body(req: IncomingMessage): Promise<Buffer | null> {
  const declared = req.headers['content-length'];
  if (declared && (!/^\d+$/.test(declared) || Number(declared)>maxBody)) return null;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req.iterator({ destroyOnReturn:false })) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string);
    bytes += data.length;
    if (bytes>maxBody) return null;
    chunks.push(data);
  }
  return bytes ? Buffer.concat(chunks,bytes) : null;
}

export function asaasSandboxProxy(config: z.infer<typeof settings>, http: typeof fetch = fetch) {
  const { connection,webhookToken } = settings.parse(config);
  const path = '/api/webhooks/asaas/' + connection;
  const expected = hash(webhookToken);
  const server = createServer({ requestTimeout:5000,headersTimeout:5000,maxHeaderSize:8192 }, async (req,res) => {
    if (req.url!==path) { end(res,404); return; }
    if (req.method!=='POST') { res.setHeader('allow','POST'); end(res,405); return; }
    const provided = req.headers['asaas-access-token'];
    if (typeof provided!=='string' || provided.length>255 || !timingSafeEqual(hash(provided),expected)) {
      end(res,401); return;
    }
    const contentType = req.headers['content-type'] ?? '';
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType) || req.headers['content-encoding']) {
      end(res,415); return;
    }
    try {
      const data = await body(req);
      if (!data) { res.setHeader('connection','close'); end(res,413); return; }
      const result = await http('http://127.0.0.1:3001' + path,{
        method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
        headers:{ 'content-type':'application/json','asaas-access-token':webhookToken },
        body:new Uint8Array(data),
      });
      await result.body?.cancel();
      end(res,result.ok ? 200 : [400,401,429].includes(result.status) ? result.status : 503);
    } catch { end(res,503); }
  });
  server.maxConnections = 60;
  return server;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const configPath = join(localDirectory(),'asaas-sandbox-proxy.json');
  const config = settings.parse(JSON.parse(await readFile(configPath,'utf8')) as unknown);
  const server = asaasSandboxProxy(config);
  server.listen(3101,'127.0.0.1',() => console.log('Proxy restrito Asaas Sandbox escutando em 127.0.0.1:3101.'));
  for (const signal of ['SIGINT','SIGTERM'] as const) process.once(signal,() => server.close());
}
