import { useState } from 'react';
import type { FormEvent } from 'react';
import type { Visit } from './reception.js';
import { recommendedDate } from './return-date.js';

const billingLabels = { review: 'Pendente de revisão', free: 'Gratuito', charged: 'Cobrado', insurance: 'Convênio' };

export function FinishForm({ visit, today, timeZone, busy, onFinish, onCancel, failure }: {
  visit: Visit; today: string; timeZone: string; busy: boolean; failure: string;
  onFinish: (body: object) => void; onCancel: () => void;
}) {
  const [step, setStep] = useState(0);
  const [unit, setUnit] = useState('none');
  const [span, setSpan] = useState(15);
  const [date, setDate] = useState('');
  const [billing, setBilling] = useState<keyof typeof billingLabels>('review');
  const [minutes, setMinutes] = useState(30);
  const [exam, setExam] = useState(false);
  const target = recommendedDate(today, unit, span, date);
  const clock = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', minute: '2-digit' }).format(new Date(value));
  const civil = (value: string) => value.split('-').reverse().join('/');
  function shortcut(value: string, amount: number) {
    setUnit(value); setSpan(amount); setExam(false);
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < 2) { setStep(step + 1); return; }
    onFinish({ return: unit === 'none' ? null : {
      unit, ...(unit === 'date' ? { date } : { span }), billing, minutes, examReview: exam,
    } });
  }
  return <dialog className="encounter-dialog finish-dialog" aria-label="Encerrar atendimento"
    ref={node => { if (node && !node.open) node.showModal(); }} onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <form aria-label="Finalização do atendimento" onSubmit={submit}>
      <p className="eyebrow">Conclusão administrativa · {step + 1} de 3</p><h4>{visit.patient}</h4>
      <p className="encounter-context">{visit.professional} · {visit.service}{visit.opened && <> · Início {clock(visit.opened)}</>}</p>
      <ol className="finish-progress" aria-label="Etapas da finalização">{['Retorno', 'Condições', 'Revisão'].map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}>{label}</li>)}</ol>
      {failure && <p className="error" role="alert">{failure}</p>}
      {step === 0 && <>
        <h5>O paciente precisa retornar?</h5>
        <div className="return-shortcuts">{[['Sem retorno','none',0],['7 dias','days',7],['15 dias','days',15],['30 dias','days',30],['3 meses','months',3]].map(([label, value, amount]) => <button key={label} type="button" className="secondary" onClick={() => shortcut(String(value), Number(amount))}>{label}</button>)}</div>
        <label>Indicação de retorno<select value={unit} onChange={event => { setUnit(event.target.value); setExam(false); }}>
          <option value="none">Sem retorno</option><option value="days">Em dias</option><option value="weeks">Em semanas</option><option value="months">Em meses</option><option value="date">Data específica</option>
        </select></label>
        {unit !== 'none' && (unit === 'date' ? <label>Data recomendada<input type="date" value={date} min={today} required onChange={event => setDate(event.target.value)} /></label>
          : <label>Quantidade<input type="number" min={1} max={365} value={span} required onChange={event => setSpan(Number(event.target.value))} /></label>)}
        {target && <p className="notice">Data recomendada: <strong>{civil(target)}</strong>. O servidor confirmará a data ao concluir.</p>}
      </>}
      {step === 1 && <>
        <h5>Condições administrativas</h5>
        {unit === 'none' ? <p>Este atendimento será concluído sem solicitação de retorno.</p> : <>
          <label>Classificação administrativa<select value={billing} onChange={event => setBilling(event.target.value as keyof typeof billingLabels)}>
            <option value="review">Pendente de revisão</option><option value="free">Gratuito</option><option value="charged">Cobrado</option>{visit.insured && <option value="insurance">Convênio</option>}
          </select></label>
          <label>Duração sugerida em minutos<input type="number" min={5} max={480} required value={minutes} onChange={event => setMinutes(Number(event.target.value))} /></label>
          {visit.medical && <fieldset className="choices"><legend>Continuidade médica</legend><label><input type="checkbox" checked={exam} onChange={event => setExam(event.target.checked)} />Retorno para apresentação de exames</label></fieldset>}
          {exam && <p className="notice">Revise a possibilidade de nova cobrança com o responsável antes de agendar.</p>}
        </>}
      </>}
      {step === 2 && <>
        <h5>Confira antes de concluir</h5><dl className="appointment-facts"><dt>Atendimento</dt><dd>{visit.service}</dd><dt>Retorno</dt><dd>{target ? civil(target) : 'Sem retorno'}</dd>
          {unit !== 'none' && <><dt>Classificação</dt><dd>{billingLabels[billing]}</dd><dt>Duração</dt><dd>{minutes} minutos</dd><dt>Exames</dt><dd>{exam ? 'Revisar cobrança com responsável' : 'Não indicado'}</dd></>}</dl>
        <p className="notice">{unit !== 'none' ? 'A recepção receberá a recomendação. O horário será escolhido com o paciente.' : 'Não será criada solicitação de retorno.'}</p>
        <p className="encounter-context">A conclusão não registra pagamento recebido. Eventuais obrigações seguem as condições do atendimento.</p>
      </>}
      <div className="clinic-actions">
        <button className="primary" disabled={busy || (step === 0 && unit !== 'none' && !target)}>{step === 2 ? 'Concluir atendimento' : step === 0 ? 'Continuar para condições' : 'Revisar conclusão'}</button>
        {step > 0 && <button type="button" className="secondary" disabled={busy} onClick={() => setStep(step - 1)}>Etapa anterior</button>}
        <button type="button" className="secondary" disabled={busy} onClick={onCancel}>Voltar para a fila</button>
      </div>
    </form>
  </dialog>;
}
