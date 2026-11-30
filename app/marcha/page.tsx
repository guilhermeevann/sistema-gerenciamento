"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayLocal } from '@/lib/date';
import { showToast } from '@/components/Toast';
import { Activity, Log, Phase, addDays, phaseFor, weekDates, weekStartOf } from '@/lib/marcha';
import styles from './marcha.module.css';
import Hoje from './_components/Hoje';
import Semana from './_components/Semana';
import Config from './_components/Config';

type Tab = 'hoje' | 'semana' | 'config';
const tabs: { value: Tab; label: string }[] = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'semana', label: 'Revisão da semana' },
  { value: 'config', label: 'Atividades e fases' },
];

export default function Marcha() {
  const [tab, setTab] = useState<Tab>('hoje');
  const [activities, setActivities] = useState<Activity[]>([]);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [date, setDate] = useState(todayLocal());

  const weekStart = weekStartOf(date);
  const reqRef = useRef(0);

  const loadBase = useCallback(async () => {
    const [a, p] = await Promise.all([
      supabase.from('march_activities').select('*').order('sort_order', { ascending: true }),
      supabase.from('march_phases').select('*').order('start_date', { ascending: true }),
    ]);
    const err = a.error ?? p.error;
    if (err) {
      if (err.code === 'PGRST205' || err.code === '42P01') setMissingTable(true);
      else showToast('Erro ao carregar a Marcha.', 'error');
    } else {
      setActivities((a.data ?? []) as Activity[]);
      setPhases((p.data ?? []) as Phase[]);
    }
    setLoading(false);
  }, []);

  const loadLogs = useCallback(async (start: string) => {
    const id = ++reqRef.current;
    const { data, error } = await supabase.from('march_logs').select('*').gte('date', start).lte('date', addDays(start, 6));
    if (id !== reqRef.current) return; // resposta de uma semana que já saiu da tela
    if (!error) setLogs((data ?? []) as Log[]);
  }, []);

  useEffect(() => { loadBase(); }, [loadBase]);
  useEffect(() => { if (!missingTable) loadLogs(weekStart); }, [weekStart, missingTable, loadLogs]);

  // Grava (ou atualiza) a marca de uma atividade num dia.
  const saveLog = async (activityId: string, day: string, patch: Partial<Log>) => {
    const current = logs.find(l => l.activity_id === activityId && l.date === day);
    const next = { floor_met: false, amount: null, minutes: null, note: null, ...current, ...patch, activity_id: activityId, date: day };
    const { id: _id, ...payload } = next as Log;
    setLogs(prev => current ? prev.map(l => l === current ? { ...current, ...patch } : l) : [...prev, { ...(payload as Log), id: 'tmp-' + activityId + day }]);
    const { data, error } = await supabase.from('march_logs').upsert(payload, { onConflict: 'activity_id,date' }).select().single();
    if (error) {
      showToast('Não foi possível salvar. Tente de novo.', 'error');
      loadLogs(weekStart);
      return;
    }
    setLogs(prev => prev.map(l => l.activity_id === activityId && l.date === day ? (data as Log) : l));
  };

  if (loading) return <div className="page-loading">Carregando a Marcha...</div>;

  if (missingTable) {
    return (
      <div className={styles.container}>
        <h1 className="h2">Marcha das 20 Milhas</h1>
        <div className={`${styles.setupBox} glass-panel`}>
          <strong>Falta criar as tabelas no Supabase.</strong>
          <p>Abra o SQL Editor, cole o conteúdo de <code>supabase/marcha.sql</code> e rode uma vez. Depois recarregue esta página.</p>
        </div>
      </div>
    );
  }

  const phase = phaseFor(phases, date);

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <h1 className="h2">Marcha das 20 Milhas</h1>
          <p className={styles.phaseLine}>
            {phase ? <>Fase: <strong>{phase.name}</strong>{phase.mode === 'viagem' ? ' · pisos da viagem' : ''}</> : 'Fora das fases cadastradas'}
          </p>
        </div>
        <div className={styles.segment} role="tablist" aria-label="Seções da Marcha">
          {tabs.map(t => (
            <button key={t.value} role="tab" aria-selected={tab === t.value}
              className={`${styles.segBtn} ${tab === t.value ? styles.segActive : ''}`} onClick={() => setTab(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {tab === 'hoje' && (
        <Hoje activities={activities} logs={logs} phases={phases} date={date} setDate={setDate} saveLog={saveLog} />
      )}
      {tab === 'semana' && (
        <Semana activities={activities} logs={logs} phases={phases} weekStart={weekStart} dates={weekDates(weekStart)}
          goWeek={n => setDate(addDays(weekStart, n * 7))} />
      )}
      {tab === 'config' && (
        <Config activities={activities} phases={phases} reload={loadBase} />
      )}
    </div>
  );
}
