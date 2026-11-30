"use client";

import { useState } from 'react';
import { Activity, Log, Phase, AREAS, addDays, dateLabel, dayNames, limitText, limitsFor, phaseFor, scheduledOn, weekDates, weekStartOf, weekdayOf } from '@/lib/marcha';
import { todayLocal } from '@/lib/date';
import styles from '../marcha.module.css';

interface Props {
  activities: Activity[];
  logs: Log[];
  phases: Phase[];
  date: string;
  setDate: (d: string) => void;
  saveLog: (activityId: string, day: string, patch: Partial<Log>) => Promise<void>;
}

const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

function Row({ a, log, phase, weekTotal, date, saveLog }: {
  a: Activity; log?: Log; phase: Phase | null; weekTotal: number; date: string;
  saveLog: Props['saveLog'];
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
    <li className={`${styles.row} ${met ? styles.rowDone : ''}`}>
      <div className={styles.rowMain}>
        <button type="button" role="checkbox" aria-checked={met}
          aria-label={`Piso cumprido: ${a.title}`}
          className={`${styles.check} ${met ? styles.checkOn : ''}`}
          onClick={() => saveLog(a.id, date, { floor_met: !met })}>
          {met && '✓'}
        </button>
        <div className={styles.rowText}>
          <span className={styles.rowTitle}>{a.title}</span>
          <span className={styles.rowMeta}>
            {[a.window_text, text].filter(Boolean).join(' · ')}
            {a.per === 'semana' && ` · esta semana: ${weekTotal}`}
          </span>
        </div>
        {a.unit && (
          <label className={styles.amount}>
            <span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>{a.unit}</span>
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

export default function Hoje({ activities, logs, phases, date, setDate, saveLog }: Props) {
  const phase = phaseFor(phases, date);
  const today = todayLocal();
  const todays = activities.filter(a => scheduledOn(a, date));
  const logOf = (id: string) => logs.find(l => l.activity_id === id && l.date === date);
  const weekOf = (id: string) => weekDates(weekStartOf(date)).reduce((s, d) => s + (logs.find(l => l.activity_id === id && l.date === d)?.amount ?? 0), 0);
  const done = todays.filter(a => logOf(a.id)?.floor_met).length;

  return (
    <section className={styles.section}>
      <div className={styles.dayNav}>
        <button className={styles.navBtn} onClick={() => setDate(addDays(date, -1))} aria-label="Dia anterior">‹</button>
        <div className={styles.dayLabel}>
          <strong>{dayNames[weekdayOf(date)]}, {dateLabel(date)}</strong>
          {date !== today && <button className={styles.linkBtn} onClick={() => setDate(today)}>Voltar para hoje</button>}
        </div>
        <button className={styles.navBtn} onClick={() => setDate(addDays(date, 1))} aria-label="Próximo dia">›</button>
      </div>

      <p className={styles.hint}>
        Marque o piso cumprido de cada atividade. Dia ruim com piso cumprido conta como dia cumprido. Dia perdido não se compensa no seguinte.
        {phase?.mode === 'viagem' && ' Na viagem vale o que der: o ponteiro é treino, devocional e prospecção.'}
      </p>

      {todays.length === 0 ? (
        <p className={styles.empty}>Nenhuma atividade programada para este dia.</p>
      ) : (
        <>
          <p className={styles.counter}>{done} de {todays.length} com piso cumprido</p>
          {AREAS.map(area => {
            const items = todays.filter(a => a.area === area.value);
            if (!items.length) return null;
            return (
              <div key={area.value} className={`${styles.areaBlock} glass-panel`} style={{ borderLeft: `3px solid ${area.color}` }}>
                <h2 className={styles.areaTitle} style={{ color: area.color }}>{area.label}</h2>
                <ul className={styles.list}>
                  {items.map(a => (
                    <Row key={a.id} a={a} log={logOf(a.id)} phase={phase} weekTotal={weekOf(a.id)} date={date} saveLog={saveLog} />
                  ))}
                </ul>
              </div>
            );
          })}
        </>
      )}
    </section>
  );
}
