import { z } from 'zod';
import type { metaProfile } from './omega-secrets.js';
import { metaId } from './whatsapp-cloud.js';

type Settings = Pick<z.infer<typeof metaProfile>,'graphVersion' | 'appId' | 'appSecret' | 'accessToken' | 'waba' | 'phone' |
  'business' | 'systemUser' | 'phoneDisplay'>;
type Decision = 'verified' | 'unavailable' | 'mismatch' | 'unverified';
type Expiry = 'no-fixed-expiry' | 'expired' | 'valid' | 'unknown';
type GraphCheck = 'token' | 'account' | 'phoneNumbers' | 'subscription' | 'messagingHealth' | 'businessOwnership' |
  'systemUser' | 'assignment';
type GraphFailure = { kind:'network' | 'invalid-response' } |
  { kind:'http'; status:number; code?:number; subcode?:number };
type GraphReader = <T>(check: GraphCheck, url: URL, schema: z.ZodType<T>, token?: string) => Promise<T | undefined>;

const graphId = metaId.or(z.number().int().positive().max(Number.MAX_SAFE_INTEGER).transform(String).pipe(metaId));
const statusName = z.string().regex(/^[A-Z_]{2,40}$/i);
const graphStatus = statusName.optional().catch(undefined);
const errorNumber = z.number().int().nonnegative().max(999999999).optional().catch(undefined);
const graphErrorFields = z.object({ code:errorNumber, error_subcode:errorNumber });
const graphError = z.object({ error:graphErrorFields });
const timestamp = z.number().int().nonnegative().optional();
const inspection = z.object({ data:z.object({
  app_id:graphId.optional(), user_id:graphId.optional(), type:graphStatus, is_valid:z.boolean(), expires_at:timestamp,
  data_access_expires_at:timestamp, scopes:z.string().array().default([]),
  granular_scopes:z.array(z.object({ scope:z.string(),target_ids:graphId.array().nullish() })).default([]),
  error:graphErrorFields.optional().catch(undefined),
}) });
const requiredScopes = ['whatsapp_business_management','whatsapp_business_messaging'] as const;
const account = z.object({ id:graphId, business_verification_status:graphStatus });
const healthEntity = z.object({
  entity_type:z.enum(['WABA','BUSINESS','APP','PHONE_NUMBER']).optional().catch(undefined),
  can_send_message:graphStatus,
  errors:z.object({ error_code:errorNumber }).array().max(20).optional().catch(undefined),
});
const healthStatus = z.object({ id:graphId, health_status:z.object({
  can_send_message:statusName, entities:healthEntity.array().max(20).optional().catch(undefined),
}) });
const identity = z.object({ id:graphId });
const phoneInfo = identity.extend({ code_verification_status:graphStatus,status:graphStatus,account_mode:graphStatus,
  display_phone_number:z.string().max(40).optional().catch(undefined) });
const subscription = z.object({ whatsapp_business_api_data:identity }).transform(row => row.whatsapp_business_api_data)
  .or(identity);
const systemIdentity = identity.extend({ role:graphStatus });
const paging = z.object({
  cursors:z.object({ after:z.string().max(1024) }).optional(),next:z.string().optional(),
}).optional();

async function readGraph<T>(http: typeof fetch, url: URL, token: string, schema: z.ZodType<T>,
  recordFailure: (failure: GraphFailure) => void): Promise<T | undefined> {
  let response: Response;
  try {
    response = await http(url,{ method:'GET', redirect:'error', signal:AbortSignal.timeout(5000),
      headers:{ authorization:'Bearer '+token } });
  } catch {
    recordFailure({ kind:'network' });
    return undefined;
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const parsed = graphError.safeParse(body);
    recordFailure({ kind:'http',status:response.status,
      code:parsed.data?.error.code,subcode:parsed.data?.error.error_subcode });
    return undefined;
  }
  const parsed = schema.safeParse(body);
  if (parsed.success) return parsed.data;
  recordFailure({ kind:'invalid-response' });
  return undefined;
}

function assessExpiry(seconds: number|undefined, now: number): Expiry {
  if (seconds===undefined) return 'unknown';
  return seconds===0 ? 'no-fixed-expiry' : seconds*1000<=now ? 'expired' : 'valid';
}

async function findGraph<T extends { id:string }>(read: GraphReader, check: GraphCheck, url: URL, row: z.ZodType<T>, expected?: string):
Promise<{ state:Decision; entry?:T }> {
  const schema = z.object({ data:z.array(row).max(100), paging });
  const distinct = new Map<string,T>();
  const cursors = new Set<string>();
  for (let page=0;page<5;page++) {
    const response = await read(check,url,schema);
    if (!response) return { state:'unavailable' };
    for (const item of response.data) distinct.set(item.id,item);
    const cursor = response.paging?.cursors?.after;
    const more = Boolean(response.paging?.next);
    const entry = expected ? distinct.get(expected) : !more && distinct.size===1 ? distinct.values().next().value : undefined;
    if (entry) return { state:'verified',entry };
    if (!more) return { state:expected ? 'mismatch' : 'unverified' };
    if (!cursor || cursors.has(cursor)) break;
    cursors.add(cursor);
    url.searchParams.set('after',cursor);
  }
  return { state:'unverified' };
}

function graphUrl(base: string, path: string, params: Record<string,string> = {}) {
  const url = new URL(path,base);
  for (const [key,value] of Object.entries(params)) url.searchParams.set(key,value);
  return url;
}

async function inspect(settings: Settings, http: typeof fetch, now: number, requireSystemUser: boolean) {
  const base = 'https://graph.facebook.com/'+settings.graphVersion+'/';
  const graphFailures: Partial<Record<GraphCheck,GraphFailure>> = {};
  const read: GraphReader = (check,url,schema,token = settings.accessToken) => readGraph(http,url,token,schema,failure => {
    graphFailures[check] = failure;
  });
  const debugUrl = graphUrl(base,'debug_token',{ input_token:settings.accessToken });
  const inspected = await read('token',debugUrl,inspection,settings.appId+'|'+settings.appSecret);
  const report: {
    token:Decision; expiry:Expiry; dataAccessExpiry:Expiry; scopes:Decision; businessScope:Decision; systemUser:Decision;
    business:Decision; assignment:Decision; waba:Decision; phone:Decision; testNumber:Decision; webhookSubscription:Decision;
    phoneDisplayMatch?:Decision;
    tokenType?:string; systemRole?:string; discoveredWaba?:string; discoveredPhone?:string; businessVerification?:string;
    phoneVerification?:string; phoneStatus?:string; phoneMode?:string; messagingHealth?:string;
    messagingHealthIssues?: { entity:NonNullable<z.infer<typeof healthEntity>['entity_type']>; status?:string; codes:number[] }[];
    graphFailures: typeof graphFailures;
    tokenRejection?: { code?:number; subcode?:number };
  } = {
    token:'unavailable',expiry:'unknown',dataAccessExpiry:'unknown',scopes:'unverified',businessScope:'unverified',
    systemUser:'unverified',business:'unverified',assignment:'unverified',waba:'unverified',phone:'unverified',
    testNumber:'unverified',webhookSubscription:'unverified',graphFailures,
  };
  if (!inspected) return report;
  const info = inspected.data;
  report.expiry = assessExpiry(info.expires_at,now);
  report.dataAccessExpiry = assessExpiry(info.data_access_expires_at,now);
  if (info.type) report.tokenType = info.type;
  if (info.error && !info.is_valid) report.tokenRejection = { code:info.error.code,subcode:info.error.error_subcode };
  report.token = info.is_valid && info.app_id===settings.appId && report.expiry!=='expired' && report.dataAccessExpiry!=='expired'
    ? 'verified' : 'mismatch';
  if (report.token!=='verified') return report;
  if (settings.systemUser) {
    report.systemUser = info.user_id===settings.systemUser ? 'verified' : info.user_id ? 'mismatch' : 'unverified';
    if (requireSystemUser && report.systemUser!=='verified') return report;
  }
  const targets = (scope: string) => info.granular_scopes.filter(item => item.scope===scope).flatMap(item => item.target_ids ?? []);
  report.scopes = requiredScopes.every(scope => info.scopes.includes(scope)) ? 'verified' : 'mismatch';
  const businessTargets = targets('business_management');
  report.businessScope = info.scopes.includes('business_management') &&
    (!settings.business || !businessTargets.length || businessTargets.includes(settings.business)) ? 'verified' : 'mismatch';
  if (report.scopes!=='verified') return report;
  const available = [...new Set(targets('whatsapp_business_management'))];
  const waba = settings.waba ?? (available.length===1 ? available[0] : undefined);
  if (!waba) return report;
  if (requiredScopes.some(scope => targets(scope).length && !targets(scope).includes(waba))) {
    report.scopes = 'mismatch'; return report;
  }
  const found = await read('account',graphUrl(base,waba,{ fields:'id,business_verification_status' }),account);
  report.waba = !found ? 'unavailable' : found.id===waba ? 'verified' : 'mismatch';
  if (report.waba!=='verified') return report;
  if (!settings.waba) report.discoveredWaba = waba;
  if (found?.business_verification_status) report.businessVerification = found.business_verification_status;

  const diagnostics = [
    findGraph(read,'phoneNumbers',graphUrl(base,waba+'/phone_numbers',{ fields:'id,display_phone_number,code_verification_status,status,account_mode' }),
      phoneInfo,settings.phone),
    findGraph(read,'subscription',graphUrl(base,waba+'/subscribed_apps'),subscription,settings.appId),
    read('messagingHealth',graphUrl(base,waba,{ fields:'id,health_status' }),healthStatus),
  ] as const;
  const [number, subscribed, health] = await Promise.all(diagnostics);
  report.phone = number.state;
  report.webhookSubscription = subscribed.state;
  if (health?.id===waba) {
    report.messagingHealth = health.health_status.can_send_message;
    const issues = health.health_status.entities?.flatMap(entity => {
      if (!entity.entity_type) return [];
      const codes = [...new Set((entity.errors ?? []).flatMap(error => error.error_code ?? []))];
      if (!codes.length && (!entity.can_send_message || entity.can_send_message==='AVAILABLE')) return [];
      return [{ entity:entity.entity_type,status:entity.can_send_message,codes }];
    });
    if (issues?.length) report.messagingHealthIssues = issues;
  }
  if (number.entry) {
    const phone = number.entry;
    if (!settings.phone) report.discoveredPhone = phone.id;
    if (phone.code_verification_status) report.phoneVerification = phone.code_verification_status;
    if (phone.status) report.phoneStatus = phone.status;
    if (phone.account_mode) report.phoneMode = phone.account_mode;
    if (settings.phoneDisplay) {
      const actual = phone.display_phone_number?.replace(/\D/g,'');
      const expected = settings.phoneDisplay.replace(/\D/g,'');
      report.phoneDisplayMatch = !actual ? 'unverified' : actual===expected ? 'verified' : 'mismatch';
      if (report.phoneDisplayMatch==='mismatch' || phone.account_mode==='LIVE') report.testNumber = 'mismatch';
      else if (report.phoneDisplayMatch==='verified' && phone.account_mode==='SANDBOX') report.testNumber = 'verified';
    }
  }
  if (settings.business && report.businessScope==='verified') {
    const business = settings.business;
    const [owned, user, assigned] = await Promise.all([
      findGraph(read,'businessOwnership',graphUrl(base,business+'/owned_whatsapp_business_accounts',{ fields:'id' }),identity,waba),
      settings.systemUser ? findGraph(read,'systemUser',graphUrl(base,business+'/system_users',{ fields:'id,role' }),
        systemIdentity,settings.systemUser) : undefined,
      settings.systemUser ? findGraph(read,'assignment',graphUrl(base,waba+'/assigned_users',{ business }),
        identity,settings.systemUser) : undefined,
    ]);
    report.business = owned.state;
    if (user?.entry?.role) report.systemRole = user.entry.role;
    if (assigned) report.assignment = assigned.state;
  }
  return report;
}

export function inspectMeta(settings: Settings, http: typeof fetch, now = Date.now()) {
  return inspect(settings,http,now,true);
}

export async function compareMetaWabas(settings: Settings, alternateWaba: string, http: typeof fetch) {
  const configured = metaId.parse(settings.waba);
  const alternate = metaId.parse(alternateWaba);
  if (configured===alternate || !settings.phone || !settings.phoneDisplay) {
    throw new Error('A comparação exige duas contas distintas, Phone Number ID e número de teste esperado.');
  }
  const now = Date.now();
  const accounts = await Promise.all([configured,alternate].map(async waba => ({
    waba, readiness:await inspect({ ...settings,waba },http,now,false),
  })));
  const matches = accounts.filter(({ readiness }) =>
    readiness.waba==='verified' && readiness.phone==='verified' && readiness.phoneDisplayMatch==='verified');
  return { accounts, matchingWabas:matches.map(account => account.waba) };
}
