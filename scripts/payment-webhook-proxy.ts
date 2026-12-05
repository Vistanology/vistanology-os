import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';

function end(res: ServerResponse, status: number) {
  res.writeHead(status, { 'cache-control':'no-store', 'content-length':'0' }).end();
}

export async function readWebhookBody(req: IncomingMessage, maxBody: number): Promise<Buffer | null> {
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

export function paymentWebhookProxy(config: {
  path: string; maxBody: number; allowed: (request: IncomingMessage) => boolean | 403 | 429;
  forwardPath?: string; forwardPort?: number;
  forwardHeaders?: Record<string,string>;
}, http: typeof fetch) {
  const { path,maxBody,allowed,forwardHeaders } = config;
  const server = createServer({ requestTimeout:5000,headersTimeout:5000,maxHeaderSize:8192,connectionsCheckingInterval:1000 },
    async (req,res) => {
      if (req.url!==path) { end(res,404); return; }
      if (req.method!=='POST') { res.setHeader('allow','POST'); end(res,405); return; }
      const admitted = allowed(req);
      if (admitted!==true) {
        if (admitted===429) res.setHeader('retry-after','1');
        end(res,admitted===false ? 401 : admitted);
        return;
      }
      const contentType = req.headers['content-type'] ?? '';
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(contentType) || req.headers['content-encoding']) {
        end(res,415); return;
      }
      try {
        const data = await readWebhookBody(req,maxBody);
        if (!data) { res.setHeader('connection','close'); end(res,413); return; }
        const result = await http('http://127.0.0.1:'+(config.forwardPort ?? 3001)+(config.forwardPath ?? path),{
          method:'POST',redirect:'error',signal:AbortSignal.timeout(4500),
          headers:{ 'content-type':'application/json',...forwardHeaders },body:new Uint8Array(data),
        });
        const retry = result.headers.get('retry-after');
        if (result.status===429 && retry && /^\d{1,5}$/.test(retry)) res.setHeader('retry-after',retry);
        await result.body?.cancel();
        end(res,result.ok ? 200 : [400,401,429].includes(result.status) ? result.status : 503);
      } catch { end(res,503); }
    });
  server.maxConnections = 60;
  return server;
}
