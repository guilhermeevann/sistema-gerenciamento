"use client";

import { useState } from 'react';
import Link from 'next/link';
import { Activity, Avulsa, DayItem, Log, MarcoDia, Phase, addDays, areaOf, dateLabel, dayItems, dayNames, limitText, limitsFor, phaseFor, weekDates, weekStartOf, weekdayOf } from '@/lib/marcha';
import { todayLocal } from '@/lib/date';
import styles from '../marcha.module.css';

interface Props {
  activities: Activity[];
  logs: Log[];
  phases: Phase[];
  tasks: Avulsa[];
  marcos: MarcoDia[];
  date: string;
  setDate: (d: string) => void;
  saveLog: (activityId: string, day: string, patch: Partial<Log>) => Promise<void>;
  toggleTask: (t: Avulsa, day: string) => Promise<void>;
  toggleStar: (t: Avulsa) => Promise<void>;
  openTask: (t: Avulsa | null, day?: number | null) => void;
  deleteTask: (t: Avulsa) => Promise<void>;
}

const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

function Row({ a, log, phase, weekTotal, date, saveLog }: {
  a: Activity; log?: Log; phase: Phase | null; weekTotal: number; date: string; saveLog: Props['saveLog'];
}) {
  const [open, setOpen] = useState(false);
  const { floor, ceil } = limitsFor(a, phase);
  const met = !!log?.floor_met;
  const amount = log?.amount ?? null;
  const overCeil = ceil != null && ((a.per === 'semana' ? weekTotal : amount ?? 0) > ceil);
  const text = limitText(a, phase);

  const changeAmount = (raw: string) => {
    const n = numOrNull(raw);
    if (Number.isNaN(n)) return;
    const patch: Partial<Log> = { amount: n };
    // Bateu o piso digitando: já conta como cumprido (dá para desmarcar).
    if (n != null && !met && (a.per === 'semana' ? n > 0 : floor != null && n >= floor)) patch.floor_met = true;
    saveLog(a.id, date, patch);
  };

  return (
    <li className={`${styles.row} ${met ? styles.rowDone : ''}`} style={{ borderLeft: `3px solid ${areaOf(a.area).color}` }}>
      <div className={styles.rowMain}>
        <button type="button" role="checkbox" aria-checked={met} aria-label={`Piso cumprido: ${a.title}`}
          className={`${styles.check} ${met ? styles.checkOn : ''}`} onClick={() => saveLog(a.id, date, { floor_met: !met })}>
          {met && '✓'}
        </button>
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>{a.time && <span className={styles.time}>{a.time}</span>}{a.title}</span>
          <span className={styles.rowMeta}>
            {[a.window_text, text].filter(Boolean).join(' · ')}
            {a.per === 'semana' && ` · esta semana: ${weekTotal}`}
          </span>
        </div>
        {a.unit && (
          <label className={styles.amount}>
            <span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{a.unit}</span>
            <input type="number" inputMode="decimal" min={0} step="any" key={`${a.id}-${date}-${amount ?? ''}`}
              defaultValue={amount ?? ''} placeholder="0"
              onBlur={e => { if (numOrNull(e.target.value) !== amount) changeAmount(e.target.value); }} />
            <span className={styles.unit}>{a.unit}</span>
          </label>
        )}
        <button type="button" className={styles.moreBtn} aria-expanded={open} onClick={() => setOpen(o => !o)}>
          {log?.minutes || log?.note ? 'Tempo e nota ●' : 'Tempo e nota'}
        </button>
      </div>
      {overCeil && <p className={styles.warn}>Passou do teto de hoje. O que sobra não vira crédito nem compensa outro dia.</p>}
      {open && (
        <div className={styles.rowExtra}>
          <label>
            <span>Tempo real (min)</span>
            <input type="number" min={0} step={5} inputMode="numeric" key={`m-${a.id}-${date}-${log?.minutes ?? ''}`} defaultValue={log?.minutes ?? ''}
              onBlur={e => { const n = numOrNull(e.target.value); if (n !== (log?.minutes ?? null)) saveLog(a.id, date, { minutes: n == null ? null : Math.round(n) }); }} />
          </label>
          <label className={styles.noteField}>
            <span>Nota</span>
            <input type="text" key={`n-${a.id}-${date}-${log?.note ?? ''}`} defaultValue={log?.note ?? ''}
              onBlur={e => { const v = e.target.value.trim() || null; if (v !== (log?.note ?? null)) saveLog(a.id, date, { note: v }); }} />
          </label>
        </div>
      )}
    </li>
  );
}

export default function Hoje({ activities, logs, phases, tasks, marcos, date, setDate, saveLog, toggleTask, toggleStar, openTask, deleteTask }: Props) {
  const phase = phaseFor(phases, date);
  const today = todayLocal();
  const items: DayItem[] = dayItems(date, activities, tasks, marcos);
  const logOf = (id: string) => logs.find(l => l.activity_id === id && l.date === date);
  const weekOf = (id: string) => weekDates(weekStartOf(date)).reduce((s, d) => s + (logs.find(l => l.activity_id === id && l.date === d)?.amount ?? 0), 0);
  const checkable = items.filter(i => i.kind !== 'marco');
  const done = checkable.filter(i => i.kind === 'rotina' ? logOf(i.a.id)?.floor_met : i.kind === 'avulsa' ? i.t.is_completed && i.t.date === date : false).length;

  return (
    <section className={styles.section}>
      <div className={styles.dayNav}>
        <button className={styles.navBtn} onClick={() => setDate(addDays(date, -1))} aria-label="Dia anterior">‹</button>
        <div className={styles.dayLabel}>
          <strong>{dayNames[weekdayOf(date)]}, {dateLabel(date)}</strong>
          {date !== today && <button className={styles.linkBtn} onClick={() => setDate(today)}>Voltar para hoje</button>}
        </div>
        <button className={styles.navBtn} onClick={() => setDate(addDays(date, 1))} aria-label="Próximo dia">›</button>
        <button className="btn btn-primary btn-sm" style={{ marginLeft: 'auto' }} onClick={() => openTask(null, weekdayOf(date))}>+ Tarefa avulsa</button>
      </div>

      {phase?.mode === 'viagem' && (
        <p className={styles.hint}>Na viagem vale o que der: o ponteiro é treino, devocional e prospecção.</p>
      )}

      {items.length === 0 ? (
        <p className={styles.empty}>Nada programado para este dia.</p>
      ) : (
        <>
          <p className={styles.counter}>{done} de {checkable.length} feitas · dia ruim com piso cumprido conta</p>
          <ul className={`${styles.list} ${styles.dayList} glass-panel`}>
            {items.map(item => {
              if (item.kind === 'marco') {
                return (
                  <li key={item.key} className={styles.marcoRow}>
                    <Link href="/marcos" className={styles.marcoLink}>
                      <span className={styles.marcoTag}>◆ Marco</span>
                      <span className={styles.rowTitle}>{item.marco.title}</span>
                    </Link>
                  </li>
                );
              }
              if (item.kind === 'rotina') {
                return <Row key={item.key} a={item.a} log={logOf(item.a.id)} phase={phase} weekTotal={weekOf(item.a.id)} date={date} saveLog={saveLog} />;
              }
              const t = item.t;
              const met = t.is_completed && t.date === date;
              const starred = t.priority === 1;
              return (
                <li key={item.key} className={`${styles.row} ${met ? styles.rowDone : ''} ${starred ? styles.rowStar : ''}`} style={{ borderLeft: '3px solid var(--c-violet)' }}>
                  <div className={styles.rowMain}>
                    <button type="button" role="checkbox" aria-checked={met} aria-label={`Feita: ${t.title}`}
                      className={`${styles.check} ${met ? styles.checkOn : ''}`} onClick={() => toggleTask(t, date)}>{met && '✓'}</button>
                    <div className={styles.rowText}>
                      <span className={styles.rowTitle}>{t.time && <span className={styles.time}>{t.time}</span>}{t.title}</span>
                      <span className={styles.rowMeta}>Avulsa</span>
                    </div>
                    <button type="button" className={`${styles.iconBtn} ${starred ? styles.starOn : ''}`} aria-pressed={starred}
                      aria-label={starred ? `Tirar destaque de ${t.title}` : `Destacar ${t.title} como prioridade`}
                      onClick={() => toggleStar(t)}>{starred ? '★' : '☆'}</button>
                    <button type="button" className={styles.moreBtn} onClick={() => openTask(t)}>Editar</button>
                    <button type="button" className={styles.moreBtn} onClick={() => deleteTask(t)}>Apagar</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
