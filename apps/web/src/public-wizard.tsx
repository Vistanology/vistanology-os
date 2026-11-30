import { useEffect,useRef,useState } from 'react';
import type { FormEvent } from 'react';
import { CalendarDays,HeartPulse,Stethoscope } from 'lucide-react';
import { ApiError,request } from './api.js';
import { PublicShell,readable,publicError,reservationStatus } from './public-ui.js';
import type { Branding,BookingResult } from './public-ui.js';
import { PublicCalendar } from './public-calendar.js';
import type { DayAvailability } from './public-calendar.js';

type Service={serviceId:string;service:string;durationMinutes:number;professionalId:string;professional:string};
type Term={planId:string;plan:string;provider:string;serviceId:string;professionalId:string;authorizationRequired:boolean};
type Catalog={branding:Branding|null;name:string;timeZone:string;careMode:'particular'|'insurance'|'both';today:string;
  policy:{approval:'manual'|'automatic';approvalWorkMinutes:number;selfServiceCutoffHours:number};services:Service[];insurance:Term[]};
type Mode='direct'|'insurance'|'all';
type Slot={startsAt:string;endsAt:string};
type Submission={creationKey:string;name:string;phone:string;email:string;day:string;startsAt:string;serviceId:string;professionalId:string;insurancePlanId?:string};
const steps=['Modalidade','Atendimento','Profissional','Data e horário','Seus dados','Revisão'];

export function PublicBooking({slug}:{slug:string}){
  const path='/public/clinics/'+slug;
  const [catalog,setCatalog]=useState<Catalog|null>(null),[step,setStep]=useState(0);
  const [mode,setMode]=useState<Mode|null>(null),[provider,setProvider]=useState(''),[plan,setPlan]=useState('');
  const [service,setService]=useState(''),[professional,setProfessional]=useState('');
  const [month,setMonth]=useState(''),[day,setDay]=useState(''),[slot,setSlot]=useState('');
  const [days,setDays]=useState<{key:string;items:DayAvailability[]}|null>(null);
  const [slots,setSlots]=useState<{key:string;items:Slot[]}|null>(null);
  const [calendarLoading,setCalendarLoading]=useState(false),[slotLoading,setSlotLoading]=useState(false);
  const [calendarError,setCalendarError]=useState(''),[slotError,setSlotError]=useState('');
  const [contact,setContact]=useState({name:'',phone:'',email:''});
  const [completed,setCompleted]=useState<BookingResult|null>(null),[busy,setBusy]=useState(false),[uncertain,setUncertain]=useState(false);
  const [error,setError]=useState(''),[revision,setRevision]=useState(0),[catalogRevision,setCatalogRevision]=useState(0);
  const attempt=useRef<Submission|null>(null),heading=useRef<HTMLHeadingElement>(null);
  const timeHeading=useRef<HTMLHeadingElement>(null),calendarContainer=useRef<HTMLDivElement>(null);
  const monthKey=[path,professional,service,plan,month].join('|'),slotKey=[path,professional,service,plan,day].join('|');
  useEffect(()=>{
    const controller=new AbortController();
    request<Catalog>(path,'GET',undefined,controller.signal).then(result=>{
      if(controller.signal.aborted)return;setCatalog(result);setMonth(result.today.slice(0,7)+'-01');setError('');
    }).catch(failure=>{if(!controller.signal.aborted)setError(publicError(failure,'O agendamento online deste estabelecimento está indisponível.'));});
    return()=>controller.abort();
  },[path,catalogRevision]);
  useEffect(()=>{heading.current?.focus({preventScroll:true});window.scrollTo({top:0});},[step]);
  useEffect(()=>{
    if(step===3&&day&&slots?.key===slotKey&&!slotLoading&&window.matchMedia('(max-width:760px)').matches)
      timeHeading.current?.scrollIntoView({block:'start',behavior:'instant'});
  },[step,day,slots,slotKey,slotLoading]);
  useEffect(()=>{
    if(step!==3||!professional||!service||!month)return;
    const controller=new AbortController();setCalendarLoading(true);setCalendarError('');
    request<DayAvailability[]>(path+'/availability','POST',{professionalId:professional,serviceId:service,insurancePlanId:plan||undefined,month},controller.signal)
      .then(items=>{if(!controller.signal.aborted){setDays({key:monthKey,items});setCalendarLoading(false);}})
      .catch(failure=>{if(!controller.signal.aborted){setCalendarError(publicError(failure,'Não foi possível consultar os dias disponíveis.'));setCalendarLoading(false);}});
    return()=>controller.abort();
  },[path,professional,service,plan,month,monthKey,step,revision]);
  useEffect(()=>{
    if(step!==3||!professional||!service||!day)return;
    const controller=new AbortController();setSlotLoading(true);setSlotError('');
    const query=new URLSearchParams({day,professionalId:professional,serviceId:service});if(plan)query.set('insurancePlanId',plan);
    request<Slot[]>(path+'/slots?'+query,'GET',undefined,controller.signal)
      .then(items=>{if(!controller.signal.aborted){setSlots({key:slotKey,items});setSlotLoading(false);}})
      .catch(failure=>{if(!controller.signal.aborted){setSlotError(publicError(failure,'Não foi possível consultar os horários.'));setSlotLoading(false);}});
    return()=>controller.abort();
  },[path,professional,service,plan,day,slotKey,step,revision]);

  function clearTime(){setProfessional('');setDay('');setSlot('');setError('');setSlotError('');}
  function chooseMode(next:Mode){if(next===mode)return;setMode(next);setProvider('');setPlan('');setService('');clearTime();}
  function chooseService(id:string,direct=false){if(id===service&&(!direct||mode==='direct'))return;if(direct){setMode('direct');setProvider('');setPlan('');}setService(id);clearTime();}
  function chooseProvider(name:string){if(name===provider)return;setProvider(name);setPlan('');setService('');clearTime();}
  function choosePlan(value:string){if(value===plan&&mode==='insurance')return;setMode('insurance');setPlan(value);setService('');clearTime();}
  function chooseProfessional(value:string){if(value===professional)return;setProfessional(value);setDay('');setSlot('');setError('');}
  function selectDay(value:string){if(value===day)return;setDay(value);setSlot('');setError('');setSlotError('');if(value)setMonth(value.slice(0,7)+'-01');}
  function identify(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const digits=contact.phone.replace(/\D/g,'');
    if(contact.name.trim().length<2||!/^\+?[\d ()-]+$/.test(contact.phone.trim())||
      (contact.phone.trim().startsWith('+')?!/^[1-9]\d{7,14}$/.test(digits):![10,11].includes(digits.length))){
      setError('Confira o nome e informe um telefone com DDD, ou com código internacional.');return;
    }
    setError('');setStep(5);
  }
  async function confirm(){
    if(busy||!catalog||!service||!professional||!day||!slot)return;
    const body=attempt.current??{...contact,name:contact.name.trim(),phone:contact.phone.trim(),email:contact.email.trim(),day,startsAt:slot,
      serviceId:service,professionalId:professional,insurancePlanId:plan||undefined,creationKey:crypto.randomUUID()};
    attempt.current=body;setBusy(true);setError('');
    try{
      const result=await request<BookingResult>(path+'/appointments','POST',body);
      setCompleted(result);attempt.current=null;setUncertain(false);
    }catch(failure){
      if(!(failure instanceof ApiError)||failure.status>=500||failure.code==='reservation_result_unavailable'||uncertain){
        setUncertain(true);setError(publicError(failure,'A resposta não chegou com segurança. Suas escolhas foram preservadas. Verifique a mesma reserva antes de tentar outro horário.'));
      }else{
        attempt.current=null;setUncertain(false);
        if(failure.status===409){setSlot('');setStep(3);setRevision(value=>value+1);setError('Este horário não está mais disponível. Escolha outro; nenhuma nova reserva foi confirmada nesta tentativa.');}
        else setError(publicError(failure,failure.status===400?'Confira os dados informados. Volte à identificação para revisar.':'Não foi possível concluir. Atualize a disponibilidade ou entre em contato com a clínica.'));
      }
    }finally{setBusy(false);}
  }

  if(!catalog)return <PublicShell><h1>Agendamento online</h1>{error?<><p role="alert" className="error">{error}</p><button type="button" className="secondary" onClick={()=>{setError('');setCatalogRevision(value=>value+1);}}>Tentar novamente</button></>:<p role="status">Carregando estabelecimento…</p>}</PublicShell>;
  if(completed)return <PublicShell branding={catalog.branding}><div className="patient-result"><p className="eyebrow">{catalog.name}</p><h1>{reservationStatus[completed.status]}</h1>
    <p>{completed.status==='confirmed'?'Seu agendamento foi confirmado.':completed.status==='pending'?'Sua solicitação foi recebida. A clínica ainda precisa aprovar.':'Consulte o estado e as orientações da reserva.'}</p>
    <p>{readable(completed.startsAt,catalog.timeZone)}</p>{completed.approvalDeadline&&completed.status==='pending'&&<p>Prazo para decisão da clínica: {readable(completed.approvalDeadline,catalog.timeZone)}.</p>}
    <a className="primary patient-manage" href={'/reserva#'+completed.manageToken}>Gerenciar minha reserva</a>
    <p className="patient-help">Guarde este link pessoal para consultar ou gerenciar apenas esta reserva. Não é necessário criar uma conta.</p></div></PublicShell>;

  const plans=[...new Map(catalog.insurance.map(term=>[term.planId,term])).values()];
  const terms=catalog.insurance.filter(term=>term.planId===plan);
  const matches=plan?catalog.services.filter(item=>terms.some(term=>term.serviceId===item.serviceId&&term.professionalId===item.professionalId)):catalog.services;
  const services=[...new Map(matches.map(item=>[item.serviceId,item])).values()];
  const people=[...new Map(matches.filter(item=>item.serviceId===service).map(item=>[item.professionalId,item])).values()];
  const selectedService=catalog.services.find(item=>item.serviceId===service),selectedPerson=people.find(item=>item.professionalId===professional);
  const selectedPlan=plans.find(item=>item.planId===plan);
  const canDirect=catalog.careMode!=='insurance'&&catalog.services.length>0,canInsurance=catalog.careMode!=='particular'&&plans.length>0;
  const currentDays=days?.key===monthKey?days.items:[],currentSlots=slots?.key===slotKey?slots.items:[];
  const mayContinue=step===0?!!mode:step===1?!!service&&(mode==='direct'||!!plan):step===2?!!professional:step===3?!!slot&&!slotLoading&&currentSlots.some(item=>item.startsAt===slot):false;
  const questions=['Como você deseja ser atendido?',mode==='insurance'?'Qual plano e atendimento você procura?':'Qual atendimento você procura?','Com quem você deseja se consultar?','Qual dia funciona melhor para você?','Como podemos identificar sua reserva?','Confira antes de reservar'];
  const manual=!!plan||catalog.policy.approval==='manual';
  return <PublicShell branding={catalog.branding} compact={step>0}>
    <div className="patient-intro"><p className="eyebrow">Agendamento online</p><h1>{catalog.name}</h1><p>Escolha seu atendimento com tranquilidade, sem criar uma conta.</p></div>
    {!canDirect&&!canInsurance?<p>Nenhum atendimento está disponível para agendamento online.</p>:<>
    <div className="patient-progress"><p>Etapa {step+1} de 6 · {steps[step]}</p><ol aria-label="Etapas do agendamento">{steps.map((label,index)=><li key={label} aria-current={index===step?'step':undefined} data-complete={index<step}><span>{index+1}</span><strong>{label}</strong></li>)}</ol></div>
    <div className="patient-layout"><section className="patient-step" aria-labelledby="patient-question">
      <h2 id="patient-question" ref={heading} tabIndex={-1}>{questions[step]}</h2>
      {error&&<p className="error" role="alert">{error}</p>}
      {step===0&&<div className="patient-options">
        {canDirect&&<button className="patient-choice" type="button" aria-label="Particular" aria-pressed={mode==='direct'} onClick={()=>chooseMode('direct')}><Stethoscope aria-hidden="true"/><strong>Particular</strong><span>Consulte os serviços e horários publicados pela clínica.</span></button>}
        {canInsurance&&<button className="patient-choice" type="button" aria-label="Convênio" aria-pressed={mode==='insurance'} onClick={()=>chooseMode('insurance')}><HeartPulse aria-hidden="true"/><strong>Convênio</strong><span>Encontre atendimentos cadastrados para seu plano.</span></button>}
        {canDirect&&canInsurance&&<button className="patient-choice" type="button" aria-label="Ver todas as opções" aria-pressed={mode==='all'} onClick={()=>chooseMode('all')}><CalendarDays aria-hidden="true"/><strong>Ver todas as opções</strong><span>Compare as modalidades disponíveis neste estabelecimento.</span></button>}
      </div>}
      {step===1&&<>
        {(mode==='direct'||mode==='all')&&<div className="patient-option-group"><h3>Atendimento particular</h3><div className="patient-options">{[...new Map(catalog.services.map(item=>[item.serviceId,item])).values()].map(item=><button type="button" className="patient-choice" key={item.serviceId} aria-pressed={service===item.serviceId&&mode==='direct'} aria-label={'Particular · '+item.service} onClick={()=>chooseService(item.serviceId,true)}><strong>{item.service}</strong><span>{item.durationMinutes} minutos · valor informado pela clínica</span></button>)}</div></div>}
        {(mode==='insurance'||mode==='all')&&<div className="patient-option-group"><h3>Operadora e plano</h3><div className="patient-options">{[...new Set(plans.map(item=>item.provider))].map(name=><button type="button" className="patient-choice" key={name} aria-pressed={provider===name} onClick={()=>chooseProvider(name)}><strong>{name}</strong></button>)}</div>
          {provider&&<div className="patient-options">{plans.filter(item=>item.provider===provider).map(item=><button type="button" className="patient-choice" key={item.planId} aria-label={item.plan} aria-pressed={plan===item.planId} onClick={()=>choosePlan(item.planId)}><strong>{item.plan}</strong><span>{item.provider}</span></button>)}</div>}
          {plan&&<><h3>Atendimentos cadastrados no plano</h3><div className="patient-options">{services.map(item=><button type="button" className="patient-choice" key={item.serviceId} aria-label={item.service} aria-pressed={service===item.serviceId} onClick={()=>chooseService(item.serviceId)}><strong>{item.service}</strong><span>{item.durationMinutes} minutos</span></button>)}</div><p className="patient-help">Cobertura e autorizações serão verificadas pela clínica. Esta lista não garante cobertura efetiva.</p></>}
        </div>}
      </>}
      {step===2&&<div className="patient-options">{people.map(item=><button type="button" className="patient-choice" key={item.professionalId} aria-label={'Profissional · '+item.professional} aria-pressed={professional===item.professionalId} onClick={()=>chooseProfessional(item.professionalId)}><Stethoscope aria-hidden="true"/><strong>{item.professional}</strong><span>{item.service} · {item.durationMinutes} minutos</span></button>)}</div>}
      {step===3&&<>
        {calendarLoading&&<p role="status">Consultando dias disponíveis…</p>}
        {calendarError&&<p role="alert" className="error">{calendarError}</p>}
        <div className="patient-scheduling"><div ref={calendarContainer}><PublicCalendar month={month} today={catalog.today} selected={day} days={currentDays} loading={calendarLoading||days?.key!==monthKey}
          onMonth={value=>{setMonth(value);setDay('');setSlot('');setError('');}} onSelect={selectDay}/></div>
        {day?<div className="patient-slots"><h3 ref={timeHeading}>Horários disponíveis · {selectedService?.durationMinutes} minutos</h3>
          {slotLoading&&<p role="status">Consultando horários…</p>}{slotError&&<p role="alert" className="error">{slotError}</p>}
          {!slotLoading&&slots?.key===slotKey&&currentSlots.length===0&&<p>Nenhum horário está disponível nesta data. Escolha outro dia.</p>}
          <div role="group" aria-label="Horários disponíveis" className="patient-time-options">{!slotLoading&&currentSlots.map(item=><button type="button" className="secondary" key={item.startsAt} aria-pressed={slot===item.startsAt} onClick={()=>setSlot(item.startsAt)}>{readable(item.startsAt,catalog.timeZone,false)}</button>)}</div>
          <button type="button" className="text-button patient-other-day" onClick={()=>calendarContainer.current?.scrollIntoView({block:'start',behavior:'instant'})}>Escolher outro dia</button>
        </div>:<p className="patient-help">Escolha um dia habilitado para consultar os horários.</p>}</div>
        {(calendarError||slotError)&&<button type="button" className="secondary" onClick={()=>setRevision(value=>value+1)}>Consultar novamente</button>}
        <p className="patient-help">Horários no fuso da clínica: {catalog.timeZone}.</p>
      </>}
      {step===4&&<form className="patient-identification" aria-label="Identificação para a reserva" onSubmit={identify}>
        <label>Nome<input name="name" autoComplete="name" value={contact.name} required minLength={2} maxLength={140} onChange={event=>setContact({...contact,name:event.target.value})}/></label>
        <label>Telefone<input name="phone" autoComplete="tel" type="tel" inputMode="tel" value={contact.phone} required maxLength={35} onChange={event=>setContact({...contact,phone:event.target.value})}/></label>
        <label>E-mail (opcional)<input name="email" autoComplete="email" type="email" value={contact.email} maxLength={254} onChange={event=>setContact({...contact,email:event.target.value})}/></label>
        {plan&&<p className="patient-help">{terms.some(term=>term.serviceId===service&&term.professionalId===professional&&term.authorizationRequired)?'A clínica solicitará a autorização exigida pelo plano.':'A clínica poderá solicitar informações administrativas do plano.'}</p>}
        <p className="patient-demo">Demonstração local: os avisos de WhatsApp são simulados. Nenhuma mensagem real é enviada e o número não foi verificado por WhatsApp.</p>
        <div className="patient-actions"><button type="button" className="secondary" onClick={()=>{setError('');setStep(3);}}>Voltar</button><button type="submit" className="primary">Revisar reserva</button></div>
      </form>}
      {step===5&&<div className="patient-review"><dl><div><dt>Clínica</dt><dd>{catalog.name}</dd></div><div><dt>Atendimento</dt><dd>{selectedService?.service} · {selectedService?.durationMinutes} minutos</dd></div>
        <div><dt>Profissional</dt><dd>{selectedPerson?.professional}</dd></div><div><dt>Modalidade</dt><dd>{selectedPlan?selectedPlan.provider+' · '+selectedPlan.plan:'Particular'}</dd></div>
        <div><dt>Data e horário</dt><dd>{readable(slot,catalog.timeZone)}</dd></div><div><dt>Identificação</dt><dd>{contact.name}<span>{contact.phone}</span></dd></div></dl>
        <p><strong>{manual?'Sua solicitação precisará de aprovação.':'A confirmação é automática quando a vaga for validada.'}</strong></p>
        {manual&&<p>O prazo configurado de aprovação é de {catalog.policy.approvalWorkMinutes} minutos úteis. O prazo exato aparecerá após a solicitação.</p>}
        <p>Cancelamento e reagendamento pelo link: até {catalog.policy.selfServiceCutoffHours} horas antes do atendimento. Depois disso, entre em contato com a clínica.</p>
        <p>Confirme valores e condições com a clínica.{plan?' A aprovação também depende da verificação administrativa do convênio.':''}</p>
        <div className="patient-actions"><button type="button" className="secondary" disabled={busy||uncertain} onClick={()=>{setError('');setStep(4);}}>Voltar</button>
          <button type="button" className="primary" disabled={busy} onClick={()=>void confirm()}>{busy?'Aguarde…':uncertain?'Verificar a mesma reserva':'Reservar horário'}</button></div>
      </div>}
      {step<4&&<div className="patient-actions">{step>0&&<button type="button" className="secondary" onClick={()=>{setError('');setStep(value=>value-1);}}>Voltar</button>}<button type="button" className="primary" disabled={!mayContinue} onClick={()=>{setError('');setStep(value=>value+1);}}>Continuar</button></div>}
    </section><aside className="patient-recap" aria-label="Resumo da sua escolha"><p className="eyebrow">Sua escolha</p>
      {selectedService?<><h3>{selectedService.service}</h3><p>{selectedService.durationMinutes} minutos</p></>:<h3>O próximo passo começa aqui.</h3>}
      {mode&&<p>{selectedPlan?selectedPlan.provider+' · '+selectedPlan.plan:mode==='direct'?'Particular':mode==='all'?'Comparando modalidades':'Convênio'}</p>}
      {selectedPerson&&<p>{selectedPerson.professional}</p>}{slot&&<p>{readable(slot,catalog.timeZone)}</p>}
      <p className="patient-help">O horário só fica reservado ao concluir e receber a confirmação.</p>
    </aside></div></>}
  </PublicShell>;
}
