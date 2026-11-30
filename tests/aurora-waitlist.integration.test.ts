import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { createServer } from '../apps/api/src/server.js';
import { appConfig, databaseConfig, localDirectory } from '../packages/foundation/src/config.js';
import { connect } from '../packages/foundation/src/database.js';
import { createAuth } from '../packages/foundation/src/auth.js';
import { runMigrations } from '../packages/foundation/src/migration.js';
import { demoCredentials, fixtureIdentity } from '../packages/foundation/src/seed.js';
import { createClinicFixture } from './clinic-fixture.js';
import { createWaitlistFixture } from './waitlist-fixture.js';

it('pagina espera com busca literal e restringe ofertas válidas à página e organização autorizada',async()=>{
  const admin=connect(databaseConfig('migration',true)),config=appConfig(true),runtime=connect(config.DATABASE_URL);
  const auth=createAuth(runtime.db,{origin:config.APP_ORIGIN,secret:config.BETTER_AUTH_SECRET,mail:async()=>{}});
  const server=createServer({db:runtime.db,auth,origin:config.APP_ORIGIN,publicSecret:config.BETTER_AUTH_SECRET});
  try {
    await runMigrations(admin.db);
    const {password}=await demoCredentials(localDirectory(),true),email='waitlist-'+randomUUID()+'@vista-demo.test';
    const actor=await fixtureIdentity(admin.db,auth,{name:'Espera Aurora Demo',email},password);
    const fixture=await createWaitlistFixture(admin.db,actor),other=await createClinicFixture(admin.db,actor);
    const login=await server.inject({method:'POST',url:'/api/auth/sign-in/email',remoteAddress:'198.18.55.37',headers:{origin:config.APP_ORIGIN},payload:{email,password}});
    expect(login.statusCode).toBe(200);
    const headers={origin:config.APP_ORIGIN,cookie:login.cookies.map(cookie=>cookie.name+'='+cookie.value).join('; ')};
    type Result={entries:{id:string;service:string;createdAt:string;professionalName:string}[];offers:{entryId:string;status:string;token:string|null}[];pageInfo:{hasNext:boolean};bookingHasMore:boolean;bookings:unknown[];serverNow:string;offerHistory:{status:string;token:string|null}[]};
    const read=async(payload:object,organization=fixture.clinic.id)=>{
      const response=await server.inject({method:'POST',url:'/api/organizations/'+organization+'/waitlist/search',headers,payload});
      expect(response.statusCode,response.payload).toBe(200);return response.json<Result>();
    };
    const first=await read({});expect(first.entries).toHaveLength(50);expect(first.pageInfo.hasNext).toBe(true);
    expect(first.bookingHasMore).toBe(true);expect(first.bookings).toHaveLength(100);
    expect(first.offers.filter(offer=>offer.status==='pending')).toHaveLength(1);
    expect(first.offers.find(offer=>offer.status==='pending')?.entryId).toBe(fixture.latest.id);
    expect(first.offerHistory.find(offer=>offer.status==='expired')?.token).toBeNull();
    expect(first.entries[0]?.professionalName).toBe('Espera Aurora Demo');expect(Date.parse(first.serverNow)).toBeGreaterThan(0);
    expect(first.entries[0]).toMatchObject({service:'Consulta demonstrativa'});expect(first.entries[0]?.createdAt).toBeTruthy();
    const second=await read({page:2});expect(second.entries).toHaveLength(11);expect(second.pageInfo.hasNext).toBe(false);
    expect(second.offers).toHaveLength(1);expect(second.offers[0]?.entryId).toBe(fixture.offered.id);
    expect(new Set([...first.entries,...second.entries].map(entry=>entry.id)).size).toBe(61);
    const named=await read({search:'Pessoa B'});expect(named.entries).toHaveLength(1);expect(named.bookings).toHaveLength(1);
    expect((await read({search:'%'})).entries).toHaveLength(0);
    expect((await read({status:'accepted'})).entries).toHaveLength(1);
    expect((await read({status:'cancelled'})).entries).toHaveLength(1);
    expect((await read({},other.id)).entries).toHaveLength(0);
    expect((await read({})).entries).toHaveLength(50);
    const invalid=await server.inject({method:'POST',url:'/api/organizations/'+fixture.clinic.id+'/waitlist/search',headers,payload:{page:0}});
    expect(invalid.statusCode).toBe(400);
  } finally {await server.close();await Promise.all([admin.close(),runtime.close()]);}
});
