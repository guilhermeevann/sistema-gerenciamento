"use client";

import { CSSProperties, ReactNode, useState } from 'react';
import Link from 'next/link';
import { DndContext, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, DragEndEvent } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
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
  reorder: (day: string, activeKey: string, overKey: string) => Promise<void>;
}

interface DragBits { setNodeRef: (el: HTMLElement | null) => void; style: CSSProperties; handle: ReactNode; dragging: boolean }

// Cada item da lista pode ser segurado pela alça e solto entre outros dois.
function Sortable({ id, label, children }: { id: string; label: string; children: (d: DragBits) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const style: CSSProperties = { transform: CSS.Transform.toString(transform), transition, position: 'relative', zIndex: isDragging ? 2 : undefined };
  const handle = (
    <button type="button" className={styles.dragHandle} aria-label={`Mover ${label}. Segure e arraste, ou use espaço e as setas`} {...attributes} {...listeners}>⋮⋮</button>
  );
  return <>{children({ setNodeRef, style, handle, dragging: isDragging })}</>;
}

const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

function Row({ a, log, phase, weekTotal, date, saveLog, drag }: {
  a: Activity; log?: Log; phase: Phase | null; weekTotal: number; date: string; saveLog: Props['saveLog']; drag: DragBits;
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
    <li ref={drag.setNodeRef} className={`${styles.row} ${met ? styles.rowDone : ''} ${drag.dragging ? styles.dragging : ''}`} style={{ ...drag.style, borderLeft: `3px solid ${areaOf(a.area).color}` }}>
      <div className={styles.rowMain}>
        {drag.handle}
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

export default function Hoje({ activities, logs, phases, tasks, marcos, date, setDate, saveLog, toggleTask, toggleStar, openTask, deleteTask, reorder }: Props) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = (e: DragEndEvent) => { if (e.over && e.active.id !== e.over.id) reorder(date, String(e.active.id), String(e.over.id)); };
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
          <p className={styles.counter}>{done} de {checkable.length} feitas · segure o ⋮⋮ e arraste para mudar a prioridade</p>
          <ul className={`${styles.list} ${styles.dayList} glass-panel`}>
            {items.filter(i => i.kind === 'marco').map(item => item.kind === 'marco' && (
              <li key={item.key} className={styles.marcoRow}>
                <Link href="/marcos" className={styles.marcoLink}>
                  <span className={styles.marcoTag}>◆ Marco</span>
                  <span className={styles.rowTitle}>{item.marco.title}</span>
                </Link>
              </li>
            ))}
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={checkable.map(i => i.key)} strategy={verticalListSortingStrategy}>
                {checkable.map(item => {
                  if (item.kind === 'rotina') {
                    return (
                      <Sortable key={item.key} id={item.key} label={item.a.title}>
                        {drag => <Row a={item.a} log={logOf(item.a.id)} phase={phase} weekTotal={weekOf(item.a.id)} date={date} saveLog={saveLog} drag={drag} />}
                      </Sortable>
                    );
                  }
                  if (item.kind !== 'avulsa') return null;
                  const t = item.t;
                  const met = t.is_completed && t.date === date;
                  const starred = t.priority === 1;
                  return (
                    <Sortable key={item.key} id={item.key} label={t.title}>
                      {drag => (
                        <li ref={drag.setNodeRef} className={`${styles.row} ${met ? styles.rowDone : ''} ${starred ? styles.rowStar : ''} ${drag.dragging ? styles.dragging : ''}`}
                          style={{ ...drag.style, borderLeft: '3px solid var(--c-violet)' }}>
                          <div className={styles.rowMain}>
                            {drag.handle}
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
                      )}
                    </Sortable>
                  );
                })}
              </SortableContext>
            </DndContext>
          </ul>
        </>
      )}
    </section>
  );
}
