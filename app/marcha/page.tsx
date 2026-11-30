"use client";

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { todayLocal } from '@/lib/date';
import { showToast } from '@/components/Toast';
import { confirmAction } from '@/components/ConfirmDialog';
import { Activity, Avulsa, Log, MarcoDia, Phase, addDays, avulsaOrd, dayItems, phaseFor, weekDates, weekStartOf } from '@/lib/marcha';
import styles from './marcha.module.css';
import Hoje from './_components/Hoje';
import Semana from './_components/Semana';
import Revisao from './_components/Revisao';
import Config from './_components/Config';
import AvulsaModal from './_components/AvulsaModal';

type Tab = 'hoje' | 'semana' | 'revisao' | 'config';
const tabs: { value: Tab; label: string }[] = [
  { value: 'hoje', label: 'Hoje' },
  { value: 'semana', label: 'Semana' },
  { value: 'revisao', label: 'Revisão' },
  { value: 'config', label: 'Configurar' },
];

export default function Rotina() {
  const [tab, setTab] = useState<Tab>('hoje');
  const [activities, setActivities] = useState<Activity[]>([]);
  const [phases, setPhases] = useState<Phase[]>([]);
  const [logs, setLogs] = useState<Log[]>([]);
  const [tasks, setTasks] = useState<Avulsa[]>([]);
  const [marcos, setMarcos] = useState<MarcoDia[]>([]);
  const [loading, setLoading] = useState(true);
  const [missingTable, setMissingTable] = useState(false);
  const [needsTimeSql, setNeedsTimeSql] = useState(false);
  const [date, setDate] = useState(todayLocal());
  const [modal, setModal] = useState<{ task: Avulsa | null; day: number | null } | null>(null);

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
      else showToast('Erro ao carregar a Rotina.', 'error');
    } else {
      const acts = (a.data ?? []) as Activity[];
      setActivities(acts);
      setNeedsTimeSql(acts.length > 0 && !('time' in acts[0]));
      setPhases((p.data ?? []) as Phase[]);
    }
    setLoading(false);
  }, []);

  const loadTasks = useCallback(async () => {
    const { data, error } = await supabase.from('tasks').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: true });
    if (error) showToast('Erro ao carregar as tarefas avulsas.', 'error');
    else setTasks((data ?? []) as Avulsa[]);
  }, []);

  const loadWeek = useCallback(async (start: string) => {
    const id = ++reqRef.current;
    const end = addDays(start, 6);
    const [l, m] = await Promise.all([
      supabase.from('march_logs').select('*').gte('date', start).lte('date', end),
      // Marcos com data exata da semana; se a tabela não existe, só não aparecem.
      supabase.from('milestones').select('id,title,date,done').eq('approximate', false).gte('date', start).lte('date', end),
    ]);
    if (id !== reqRef.current) return; // resposta de uma semana que já saiu da tela
    if (!l.error) setLogs((l.data ?? []) as Log[]);
    setMarcos((m.data ?? []) as MarcoDia[]);
  }, []);

  useEffect(() => { loadBase(); loadTasks(); }, [loadBase, loadTasks]);
  useEffect(() => { if (!missingTable) loadWeek(weekStart); }, [weekStart, missingTable, loadWeek]);

  // Marca (ou atualiza) uma atividade da rotina num dia.
  const saveLog = async (activityId: string, day: string, patch: Partial<Log>) => {
    const current = logs.find(l => l.activity_id === activityId && l.date === day);
    const next = { floor_met: false, amount: null, minutes: null, note: null, ...current, ...patch, activity_id: activityId, date: day };
    const { id: _id, ...payload } = next as Log;
    setLogs(prev => current ? prev.map(l => l === current ? { ...current, ...patch } : l) : [...prev, { ...(payload as Log), id: 'tmp-' + activityId + day }]);
    const { data, error } = await supabase.from('march_logs').upsert(payload, { onConflict: 'activity_id,date' }).select().single();
    if (error) {
      showToast('Não foi possível salvar. Tente de novo.', 'error');
      loadWeek(weekStart);
      return;
    }
    setLogs(prev => prev.map(l => l.activity_id === activityId && l.date === day ? (data as Log) : l));
  };

  // ---- avulsas ----
  const toggleTask = async (t: Avulsa, day: string) => {
    const doneToday = t.is_completed && t.date === day;
    const patch = { is_completed: !doneToday, date: doneToday ? null : day };
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, ...patch } : x));
    const { error } = await supabase.from('tasks').update(patch).eq('id', t.id);
    if (error) { setTasks(prev => prev.map(x => x.id === t.id ? t : x)); showToast('Não foi possível salvar. Tente de novo.', 'error'); }
  };

  const toggleStar = async (t: Avulsa) => {
    const priority = t.priority === 1 ? 2 : 1;
    setTasks(prev => prev.map(x => x.id === t.id ? { ...x, priority } : x));
    const { error } = await supabase.from('tasks').update({ priority }).eq('id', t.id);
    if (error) { setTasks(prev => prev.map(x => x.id === t.id ? t : x)); showToast('Não foi possível salvar. Tente de novo.', 'error'); }
  };

  const saveTask = async (form: { title: string; day: number; time: string }, editing: Avulsa | null) => {
    const data: Record<string, unknown> = { title: form.title.trim(), type: 'extra', day_of_week: form.day, days_of_week: null };
    // Só envia o horário quando há o que gravar, para não travar antes do SQL.
    if (form.time || editing?.time) data.time = form.time || null;
    if (!editing) data.sort_order = Math.max(0, ...activities.map(a => a.sort_order), ...tasks.map(avulsaOrd).filter(o => o < 1000)) + 10;
    const { error } = editing
      ? await supabase.from('tasks').update(data).eq('id', editing.id)
      : await supabase.from('tasks').insert([data]);
    if (error) { showToast(editing ? 'Erro ao atualizar a tarefa.' : 'Erro ao criar a tarefa.', 'error'); return false; }
    showToast(editing ? 'Tarefa atualizada!' : 'Tarefa adicionada!');
    loadTasks();
    return true;
  };

  // Arrastou um item do dia para outra posição. As posições do dia são redistribuídas nos mesmos
  // lugares da lista geral e tudo é renumerado de 10 em 10, para não bagunçar os outros dias.
  const reorder = async (day: string, activeKey: string, overKey: string) => {
    const dayList = dayItems(day, activities, tasks, marcos).filter(i => i.kind !== 'marco');
    const from = dayList.findIndex(i => i.key === activeKey);
    const to = dayList.findIndex(i => i.key === overKey);
    if (from < 0 || to < 0 || from === to) return;
    const moved = [...dayList];
    const [item] = moved.splice(from, 1);
    moved.splice(to, 0, item);

    const all = [
      ...activities.filter(a => a.active).map(a => ({ key: 'a' + a.id, kind: 'rotina' as const, id: a.id, ord: a.sort_order })),
      ...tasks.map(t => ({ key: 't' + t.id, kind: 'avulsa' as const, id: t.id, ord: avulsaOrd(t) })),
    ].sort((x, y) => x.ord - y.ord || (x.kind === y.kind ? 0 : x.kind === 'rotina' ? -1 : 1));
    const byKey = new Map(all.map(g => [g.key, g]));
    const dayKeys = new Set(moved.map(i => i.key));
    let n = 0;
    const arranged = all.map(g => (dayKeys.has(g.key) ? byKey.get(moved[n++].key)! : g));
    const renumbered = arranged.map((g, i) => ({ ...g, next: (i + 1) * 10 }));
    const changed = renumbered.filter(g => g.next !== g.ord);

    const prevA = activities, prevT = tasks;
    const nextOf = new Map(renumbered.map(g => [g.key, g.next]));
    setActivities(prev => prev.map(a => nextOf.has('a' + a.id) ? { ...a, sort_order: nextOf.get('a' + a.id)! } : a));
    setTasks(prev => prev.map(t => nextOf.has('t' + t.id) ? { ...t, sort_order: nextOf.get('t' + t.id)! } : t));

    const results = await Promise.all(changed.map(g =>
      supabase.from(g.kind === 'rotina' ? 'march_activities' : 'tasks').update({ sort_order: g.next }).eq('id', g.id)));
    if (results.some(r => r.error)) {
      setActivities(prevA); setTasks(prevT);
      showToast('Não foi possível reordenar. Tente de novo.', 'error');
    }
  };

  const deleteTask = async (t: Avulsa) => {
    const ok = await confirmAction({ title: 'Apagar tarefa?', message: `"${t.title}" será removida.`, confirmLabel: 'Apagar', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('tasks').delete().eq('id', t.id);
    if (error) showToast('Erro ao apagar.', 'error'); else showToast('Tarefa removida.', 'info');
    loadTasks();
  };

  const clearAvulsas = async () => {
    const n = tasks.filter(t => t.type === 'extra').length;
    if (!n) { showToast('Nenhuma tarefa avulsa para remover.', 'info'); return; }
    const ok = await confirmAction({ title: 'Zerar as avulsas?', message: `Remove ${n} tarefa(s) avulsa(s). A rotina continua. Isso também acontece sozinho todo domingo às 00h.`, confirmLabel: 'Zerar', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('tasks').delete().eq('type', 'extra');
    if (error) showToast('Erro ao zerar.', 'error'); else showToast(`${n} tarefa(s) avulsa(s) removida(s).`, 'info');
    loadTasks();
  };

  if (loading) return <div className="page-loading">Carregando a Rotina...</div>;

  if (missingTable) {
    return (
      <div className={styles.container}>
        <h1 className="h2">Rotina</h1>
        <div className={`${styles.setupBox} glass-panel`}>
          <strong>Falta criar as tabelas no Supabase.</strong>
          <p>Abra o SQL Editor, cole o conteúdo de <code>supabase/marcha.sql</code> e rode uma vez. Depois recarregue esta página.</p>
        </div>
      </div>
    );
  }

  const phase = phaseFor(phases, date);
  const openTask = (task: Avulsa | null, day: number | null = null) => setModal({ task, day });

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <h1 className="h2">Rotina</h1>
          <p className={styles.phaseLine}>
            {phase ? <>Fase: <strong>{phase.name}</strong>{phase.mode === 'viagem' ? ' · pisos da viagem' : ''}</> : 'Fora das fases cadastradas'}
          </p>
        </div>
        <div className={styles.segment} role="tablist" aria-label="Seções da Rotina">
          {tabs.map(t => (
            <button key={t.value} role="tab" aria-selected={tab === t.value}
              className={`${styles.segBtn} ${tab === t.value ? styles.segActive : ''}`} onClick={() => setTab(t.value)}>
              {t.label}
            </button>
          ))}
        </div>
      </header>

      {needsTimeSql && (
        <div className={`${styles.setupBox} glass-panel`}>
          <strong>Falta um passo no Supabase.</strong>
          <p>Rode <code>supabase/rotina_unica.sql</code> no SQL Editor para ativar os horários e juntar a "Quarta da virada" à rotina.</p>
        </div>
      )}

      {tab === 'hoje' && (
        <Hoje activities={activities} logs={logs} phases={phases} tasks={tasks} marcos={marcos} date={date} setDate={setDate}
          saveLog={saveLog} toggleTask={toggleTask} toggleStar={toggleStar} openTask={openTask} deleteTask={deleteTask} reorder={reorder} />
      )}
      {tab === 'semana' && (
        <Semana activities={activities} tasks={tasks} marcos={marcos} weekStart={weekStart} dates={weekDates(weekStart)}
          goWeek={n => setDate(addDays(weekStart, n * 7))} openTask={openTask} clearAvulsas={clearAvulsas}
          goDay={d => { setDate(d); setTab('hoje'); }} />
      )}
      {tab === 'revisao' && (
        <Revisao activities={activities} logs={logs} phases={phases} weekStart={weekStart} dates={weekDates(weekStart)}
          goWeek={n => setDate(addDays(weekStart, n * 7))} />
      )}
      {tab === 'config' && (
        <Config activities={activities} phases={phases} reload={loadBase} />
      )}

      <AvulsaModal state={modal} onClose={() => setModal(null)} onSave={saveTask} defaultDay={new Date(date + 'T12:00:00').getDay()} />
    </div>
  );
}
