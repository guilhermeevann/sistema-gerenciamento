"use client";

import { Activity, Avulsa, MarcoDia, areaOf, dateLabel, dayItems, dayNames } from '@/lib/marcha';
import { todayLocal } from '@/lib/date';
import styles from '../marcha.module.css';

interface Props {
  activities: Activity[];
  tasks: Avulsa[];
  marcos: MarcoDia[];
  weekStart: string;
  dates: string[];
  goWeek: (n: number) => void;
  goDay: (d: string) => void;
  openTask: (t: Avulsa | null, day?: number | null) => void;
  clearAvulsas: () => void;
}

export default function Semana({ activities, tasks, marcos, weekStart, dates, goWeek, goDay, openTask, clearAvulsas }: Props) {
  const today = todayLocal();
  return (
    <section className={styles.section}>
      <div className={styles.dayNav}>
        <button className={styles.navBtn} onClick={() => goWeek(-1)} aria-label="Semana anterior">‹</button>
        <div className={styles.dayLabel}><strong>{dateLabel(weekStart)} a {dateLabel(dates[6])}</strong></div>
        <button className={styles.navBtn} onClick={() => goWeek(1)} aria-label="Próxima semana">›</button>
        <button className="btn btn-secondary btn-sm" style={{ marginLeft: 'auto' }} onClick={clearAvulsas}>Zerar avulsas</button>
      </div>

      <div className={styles.board}>
        {dates.map(d => {
          const items = dayItems(d, activities, tasks, marcos);
          const wd = new Date(d + 'T12:00:00').getDay();
          return (
            <div key={d} className={`${styles.dayCol} glass-panel ${d === today ? styles.dayColToday : ''}`}>
              <div className={styles.dayColHead}>
                <button className={styles.linkBtn} onClick={() => goDay(d)}>
                  {dayNames[wd]} {dateLabel(d)}{d === today ? ' · hoje' : ''}
                </button>
                <button className={styles.plusBtn} onClick={() => openTask(null, wd)} aria-label={`Nova tarefa avulsa para ${dayNames[wd]}`}>+</button>
              </div>
              <ul className={styles.colList}>
                {items.length === 0 && <li className={styles.rowMeta}>Livre</li>}
                {items.map(i => (
                  <li key={i.key} className={styles.colItem}
                    style={{ borderLeft: `3px solid ${i.kind === 'marco' ? 'var(--accent)' : i.kind === 'rotina' ? areaOf(i.a.area).color : 'var(--c-violet)'}` }}>
                    {i.kind === 'marco' && <span className={styles.marcoTag}>◆ Marco</span>}
                    <span>{i.time && <span className={styles.time}>{i.time}</span>}{i.kind === 'marco' ? i.marco.title : i.kind === 'rotina' ? i.a.title : i.t.title}</span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
