import { z } from 'zod';
import type { metaProfile } from './omega-secrets.js';
import { metaId } from './whatsapp-cloud.js';

type Settings = Pick<z.infer<typeof metaProfile>,'graphVersion' | 'appId' | 'appSecret' | 'accessToken' | 'waba' | 'phone'>;
const inspection = z.object({ data: z.object({
  app_id:metaId, is_valid:z.boolean(), expires_at:z.number().nonnegative().optional(), scopes:z.string().array().default([]),
  granular_scopes:z.array(z.object({ scope:z.string(), target_ids:metaId.array().optional() })).default([]),
}) });
const requiredScopes = ['whatsapp_business_management','whatsapp_business_messaging'] as const;
type Decision = 'verified' | 'unavailable' | 'mismatch' | 'unverified';
const graphStatus = z.string().regex(/^[A-Z_]{2,32}$/i).optional().catch(undefined);
const account = z.object({ id:metaId, business_verification_status:graphStatus });
const phoneInfo = z.object({ id:metaId, code_verification_status:graphStatus, status:graphStatus, account_mode:graphStatus });
const phonePage = z.object({ data: z.array(phoneInfo), paging: z.object({ cursors:z.object({ after:z.string().max(1024) }).optional(), next:z.string().optional() }).optional() });

async function readGraph<T>(http: typeof fetch, url: URL, token: string, schema: z.ZodType<T>) {
  try {
    const response = await http(url,{ method:'GET', redirect:'error', signal:AbortSignal.timeout(5000),
      headers:{ authorization:'Bearer ' + token } });
    if (!response.ok) { await response.body?.cancel(); return undefined; }
    const parsed = schema.safeParse(await response.json());
    return parsed.success ? parsed.data : undefined;
  } catch { return undefined; }
}

export async function inspectMeta(settings: Settings, http: typeof fetch, now = Date.now()) {
  const base = 'https://graph.facebook.com/' + settings.graphVersion + '/';
  const debugUrl = new URL('debug_token',base);
  debugUrl.searchParams.set('input_token',settings.accessToken);
  const inspected = await readGraph(http,debugUrl,settings.appId+'|'+settings.appSecret,inspection);
  const report: {
    token:Decision; expiry:'no-fixed-expiry'|'expired'|'valid'|'unknown'; scopes:Decision; waba:Decision; phone:Decision;
    discoveredWaba?:string; discoveredPhone?:string; businessVerification?:string; phoneVerification?:string;
    phoneStatus?:string; phoneMode?:string;
  } = {
    token:'unavailable',expiry:'unknown',scopes:'unverified',waba:'unverified',phone:'unverified',
  };
  if (!inspected) return report;
  const info = inspected.data;
  if (info.expires_at!==undefined) {
    report.expiry = info.expires_at===0 ? 'no-fixed-expiry' : info.expires_at*1000 <= now ? 'expired' : 'valid';
  }
  report.token = info.is_valid && info.app_id===settings.appId && report.expiry!=='expired' ? 'verified' : 'mismatch';
  if (report.token!=='verified') return report;
  const targets = (scope: string) => info.granular_scopes.filter(item => item.scope===scope).flatMap(item => item.target_ids ?? []);
  report.scopes = requiredScopes.every(scope => info.scopes.includes(scope)) ? 'verified' : 'mismatch';
  if (report.scopes!=='verified') return report;
  const available = [...new Set(targets('whatsapp_business_management'))];
  const waba = settings.waba ?? (available.length===1 ? available[0] : undefined);
  if (!waba) return report;
  if (requiredScopes.some(scope => targets(scope).length && !targets(scope).includes(waba))) {
    report.scopes = 'mismatch'; return report;
  }
  const accountUrl = new URL(waba,base);
  accountUrl.searchParams.set('fields','id,business_verification_status');
  const found = await readGraph(http,accountUrl,settings.accessToken,account);
  report.waba = !found ? 'unavailable' : found.id===waba ? 'verified' : 'mismatch';
  if (report.waba!=='verified') return report;
  if (!settings.waba) report.discoveredWaba = waba;
  if (found?.business_verification_status) report.businessVerification = found.business_verification_status;
  const numbersUrl = new URL(waba+'/phone_numbers',base);
  numbersUrl.searchParams.set('fields','id,code_verification_status,status,account_mode');
  const distinct = new Map<string,z.infer<typeof phoneInfo>>();
  for (let page=0;page<5;page++) {
    const numbers = await readGraph(http,numbersUrl,settings.accessToken,phonePage);
    if (!numbers) { report.phone = 'unavailable'; break; }
    for (const item of numbers.data) distinct.set(item.id,item);
    const match = settings.phone ? distinct.get(settings.phone)
      : !numbers.paging?.next && distinct.size===1 ? distinct.values().next().value : undefined;
    if (match) {
      report.phone = 'verified';
      if (!settings.phone) report.discoveredPhone = match.id;
      if (match.code_verification_status) report.phoneVerification = match.code_verification_status;
      if (match.status) report.phoneStatus = match.status;
      if (match.account_mode) report.phoneMode = match.account_mode;
      break;
    }
    if (!numbers.paging?.next) { report.phone = settings.phone ? 'mismatch' : 'unverified'; break; }
    const cursor = numbers.paging.cursors?.after;
    if (!cursor || cursor===numbersUrl.searchParams.get('after')) break;
    numbersUrl.searchParams.set('after',cursor);
  }
  return report;
}
