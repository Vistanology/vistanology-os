export type DayAvailability={day:string;available:boolean};
export function shiftMonth(month:string,delta:number){
  const date=new Date(month+'T12:00:00Z');date.setUTCMonth(date.getUTCMonth()+delta);
  return date.toISOString().slice(0,7)+'-01';
}
export function addDays(day:string,delta:number){const date=new Date(day+'T12:00:00Z');date.setUTCDate(date.getUTCDate()+delta);return date.toISOString().slice(0,10);}
export function PublicCalendar({month,today,selected,days,loading,onMonth,onSelect}:{month:string;today:string;selected:string;days:DayAvailability[];loading:boolean;onMonth:(month:string)=>void;onSelect:(day:string)=>void}){
  const first=new Date(month+'T12:00:00Z'),offset=(first.getUTCDay()+6)%7;
  const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate();
  const statuses=new Map(days.map(day=>[day.day,day.available]));
  const title=new Intl.DateTimeFormat('pt-BR',{timeZone:'UTC',month:'long',year:'numeric'}).format(first);
  return <div className="patient-calendar" data-month={month}>
    <div className="patient-calendar-heading"><button type="button" className="secondary" aria-label="Mês anterior" disabled={month<=today.slice(0,7)+'-01'} onClick={()=>onMonth(shiftMonth(month,-1))}>‹</button>
      <strong aria-live="polite">{title}</strong>
      <button type="button" className="secondary" aria-label="Próximo mês" disabled={month>=addDays(today,366).slice(0,7)+'-01'} onClick={()=>onMonth(shiftMonth(month,1))}>›</button></div>
    <div className="patient-calendar-week" aria-hidden="true">{['Seg','Ter','Qua','Qui','Sex','Sáb','Dom'].map(day=><span key={day}>{day}</span>)}</div>
    <div className="patient-calendar-days" aria-label={'Dias de '+title} aria-busy={loading}>
      {Array.from({length:offset},(_,index)=><span key={'blank-'+index}/>)}
      {Array.from({length:count},(_,index)=>{
        const day=month.slice(0,8)+String(index+1).padStart(2,'0'),available=statuses.get(day)===true;
        return <button key={day} type="button" aria-pressed={selected===day} disabled={loading||!available}
          aria-label={day.split('-').reverse().join('/')+' · '+(loading?'Consultando':available?'Disponível':'Sem horários disponíveis')} onClick={()=>onSelect(day)}>{index+1}</button>;
      })}
    </div>
    <p className="patient-help">Dias habilitados têm horários. A vaga será conferida ao reservar.</p>
    <details className="patient-date-jump"><summary>Ir para uma data específica</summary><label>Data do atendimento<input type="date" min={today} max={addDays(today,366)} value={selected} onChange={event=>onSelect(event.target.value)}/></label></details>
  </div>;
}
