"use client";

import { Activity, Log, Phase, AREAS, dateLabel, dayShort, limitsFor, phaseFor, scheduledOn, weekdayOf } from '@/lib/marcha';
import { todayLocal } from '@/lib/date';
import styles from '../marcha.module.css';

interface Props {
  activities: Activity[];
  logs: Log[];
  phases: Phase[];
  weekStart: string;
  dates: string[];
  goWeek: (n: number) => void;
}

export default function Revisao({ activities, logs, phases, weekStart, dates, goWeek }: Props) {
  const today = todayLocal();
  const elapsed = dates.filter(d => d <= today); // só conta o que já passou ou é hoje
  const logOf = (id: string, d: string) => logs.find(l => l.activity_id === id && l.date === d);

  const stats = activities.filter(a => a.active).map(a => {
    const sched = elapsed.filter(d => scheduledOn(a, d));
    const met = sched.filter(d => logOf(a.id, d)?.floor_met);
    const over = sched.filter(d => {
      const { ceil } = limitsFor(a, phaseFor(phases, d));
      return a.per === 'dia' && ceil != null && (logOf(a.id, d)?.amount ?? 0) > ceil;
    });
    const total = dates.reduce((s, d) => s + (logOf(a.id, d)?.amount ?? 0), 0);
    const minutes = dates.reduce((s, d) => s + (logOf(a.id, d)?.minutes ?? 0), 0);
    const timed = dates.filter(d => logOf(a.id, d)?.minutes).length;
    const lim = limitsFor(a, phaseFor(phases, elapsed[elapsed.length - 1] ?? weekStart));
    return { a, sched, met, over, total, minutes, timed, lim };
  }).filter(s => s.sched.length > 0 || s.total > 0);

  const last = dates[6];

  return (
    <section className={styles.section}>
      <div className={styles.dayNav}>
        <button className={styles.navBtn} onClick={() => goWeek(-1)} aria-label="Semana anterior">‹</button>
        <div className={styles.dayLabel}><strong>{dateLabel(weekStart)} a {dateLabel(last)}</strong></div>
        <button className={styles.navBtn} onClick={() => goWeek(1)} aria-label="Próxima semana">›</button>
      </div>

      <p className={styles.hint}>
        Placar de constância, não de volume: conta os dias em que o piso foi cumprido. Nada se compensa dobrando o dia seguinte.
      </p>

      {stats.length === 0 && <p className={styles.empty}>Sem atividades nesta semana ainda.</p>}

      {AREAS.map(area => {
        const items = stats.filter(s => s.a.area === area.value);
        if (!items.length) return null;
        const daily = items.filter(s => s.a.per === 'dia');
        const schedTotal = daily.reduce((n, s) => n + s.sched.length, 0);
        const metTotal = daily.reduce((n, s) => n + s.met.length, 0);
        const overTotal = daily.reduce((n, s) => n + s.over.length, 0);
        return (
          <div key={area.value} className={`${styles.areaBlock} glass-panel`} style={{ borderLeft: `3px solid ${area.color}` }}>
            <div className={styles.areaHead}>
              <h2 className={styles.areaTitle} style={{ color: area.color }}>{area.label}</h2>
              {schedTotal > 0 && (
                <span className={styles.score}>{metTotal} de {schedTotal} dias de piso cumprido{overTotal > 0 ? ` · ${overTotal} acima do teto` : ''}</span>
              )}
            </div>
            <ul className={styles.list}>
              {items.map(({ a, sched, met, over, total, minutes, timed, lim }) => (
                <li key={a.id} className={styles.reviewRow}>
                  <div className={styles.rowText}>
                    <span className={styles.rowTitle}>{a.title}</span>
                    <span className={styles.rowMeta}>
                      {a.per === 'semana'
                        ? `${total} ${a.unit ?? ''} na semana${lim.floor != null ? ` · piso ${lim.floor}` : ''}${lim.ceil != null ? ` · teto ${lim.ceil}` : ''}`
                        : `${met.length} de ${sched.length} dias`}
                      {a.per === 'semana' && lim.floor != null && total >= lim.floor && ' · piso cumprido'}
                      {a.per === 'semana' && lim.ceil != null && total > lim.ceil && ' · passou do teto'}
                      {over.length > 0 && ` · passou do teto em ${over.map(d => dayShort[weekdayOf(d)]).join(', ')}`}
                      {minutes > 0 && ` · ${minutes} min medidos${timed > 1 ? ` (média ${Math.round(minutes / timed)} por dia)` : ''}`}
                    </span>
                  </div>
                  {a.per === 'dia' && (
                    <div className={styles.dots} aria-label="Dias da semana">
                      {dates.map(d => {
                        const isSched = scheduledOn(a, d);
                        const isMet = !!logOf(a.id, d)?.floor_met;
                        const future = d > today;
                        return (
                          <span key={d} title={`${dayShort[weekdayOf(d)]} ${dateLabel(d)}${isSched ? (isMet ? ': piso cumprido' : future ? '' : ': piso não cumprido') : ''}`}
                            className={`${styles.dot} ${!isSched ? styles.dotOff : isMet ? styles.dotOn : future ? styles.dotFuture : styles.dotMiss}`}>
                            {dayShort[weekdayOf(d)][0]}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
