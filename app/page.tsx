"use client";

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { supabase } from '@/lib/supabase';
import { todayLocal } from '@/lib/date';
import styles from './page.module.css';
import Modal from '@/components/Modal';
import { showToast } from '@/components/Toast';
import { confirmAction } from '@/components/ConfirmDialog';
import { Activity, Avulsa, Log, MarcoDia, areaOf as rotinaArea, dayItems } from '@/lib/marcha';
import { YearGoal, YearMeasure, areaOf, goalProgress } from './ano/types';

const CheckMark = () => (
  <svg width="12" height="12" viewBox="0 0 12 12" fill="none">
    <path d="M10 3L4.5 8.5L2 6" stroke="var(--bg-surface)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>
);

export default function Home() {
  // Foco Principal = objetivos do ano corrente no planejamento anual (a antiga página Metas foi incorporada).
  const [todayMilestones, setTodayMilestones] = useState<MarcoDia[]>([]);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [todayLogs, setTodayLogs] = useState<Log[]>([]);
  const [goals, setGoals] = useState<YearGoal[]>([]);
  const [goalMeasures, setGoalMeasures] = useState<YearMeasure[]>([]);
  const [allGoals, setAllGoals] = useState<YearGoal[]>([]);
  const [weeklyWords, setWeeklyWords] = useState<any[]>([]);
  const [tasksAll, setTasksAll] = useState<Avulsa[]>([]);
  const [loading, setLoading] = useState(true);
  const [nextMilestone, setNextMilestone] = useState<{ title: string; date: string } | null>(null);

  // Word Modal State
  const [isWordModalOpen, setIsWordModalOpen] = useState(false);
  const [editingWordId, setEditingWordId] = useState<string | null>(null);
  const [editWord, setEditWord] = useState('');
  const [editWordDesc, setEditWordDesc] = useState('');
  const [savingWord, setSavingWord] = useState(false);

  const fetchWords = async () => {
    const { data, error } = await supabase
      .from('weekly_words')
      .select('*')
      .order('week_start', { ascending: false });
    if (error) showToast('Erro ao carregar palavras.', 'error');
    else setWeeklyWords(data ?? []);
  };

  // Marcos exatos de hoje: primeiro item da Rotina de Hoje.
  const fetchTodayMilestones = async () => {
    const { data } = await supabase.from('milestones').select('id,title,date,done').eq('approximate', false).eq('date', todayLocal());
    setTodayMilestones(data ?? []);
  };

  const fetchDashboardData = async () => {
    const [goalsRes, tasksRes] = await Promise.all([
      supabase
        .from('year_goals')
        .select('*')
        .eq('year', new Date().getFullYear())
        .neq('status', 'pausado')
        .order('sort_order', { ascending: true, nullsFirst: false })
        .order('created_at', { ascending: true }),
      supabase
        .from('tasks')
        .select('*')
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      fetchWords(),
      // Próximo marco da linha do tempo; se a tabela ainda não existe, só não aparece.
      supabase
        .from('milestones')
        .select('title,date')
        .eq('done', false)
        .gte('date', todayLocal())
        .order('date', { ascending: true })
        .limit(1)
        .then(({ data }) => setNextMilestone(data?.[0] ?? null)),
    ]);

    if (goalsRes.error || tasksRes.error) showToast('Erro ao carregar o painel.', 'error');
    const allYearGoals = (goalsRes.data ?? []) as YearGoal[];
    setAllGoals(allYearGoals);
    // Foco Principal mostra só as metas; submetas entram no progresso delas.
    const yearGoals = allYearGoals.filter(g => !g.parent_id);
    // Em andamento primeiro; concluídos ficam no fim, apagados.
    setGoals([...yearGoals].sort((a, b) => Number(a.status === 'concluido') - Number(b.status === 'concluido')));
    if (yearGoals.length) {
      const { data: measuresData } = await supabase.from('year_measures').select('*').in('goal_id', allYearGoals.map(g => g.id));
      setGoalMeasures(measuresData ?? []);
    } else {
      setGoalMeasures([]);
    }

    setTasksAll((tasksRes.data ?? []) as Avulsa[]);
    // Rotina (Marcha): se as tabelas ainda não existem, a lista mostra só as avulsas.
    const [actRes, logRes] = await Promise.all([
      supabase.from('march_activities').select('*').order('sort_order', { ascending: true }),
      supabase.from('march_logs').select('*').eq('date', todayLocal()),
    ]);
    setActivities(actRes.error ? [] : (actRes.data ?? []) as Activity[]);
    setTodayLogs(logRes.error ? [] : (logRes.data ?? []) as Log[]);

    setLoading(false);
  };

  useEffect(() => { fetchDashboardData(); fetchTodayMilestones(); }, []);

  const openNewWordModal = () => {
    setEditingWordId(null);
    setEditWord('');
    setEditWordDesc('');
    setIsWordModalOpen(true);
  };

  const openEditWordModal = (word: any) => {
    setEditingWordId(word.id);
    setEditWord(word.word || '');
    setEditWordDesc(word.description || '');
    setIsWordModalOpen(true);
  };

  const handleSaveWord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editWord.trim()) return;
    setSavingWord(true);

    const payload = { word: editWord.trim(), description: editWordDesc.trim() || null };
    const { error } = editingWordId
      ? await supabase.from('weekly_words').update(payload).eq('id', editingWordId)
      : await supabase.from('weekly_words').insert([{ ...payload, week_start: todayLocal() }]);

    setSavingWord(false);

    if (error) {
      showToast(`Erro: ${error.message}`, 'error');
      return;
    }

    showToast(editingWordId ? 'Palavra atualizada!' : 'Nova palavra adicionada!');
    setIsWordModalOpen(false);
    fetchWords();
  };

  const handleDeleteWord = async (word: any) => {
    const ok = await confirmAction({
      title: 'Deletar palavra?',
      message: `"${word.word}" será removida.`,
      confirmLabel: 'Deletar',
      danger: true,
    });
    if (!ok) return;
    const { error } = await supabase.from('weekly_words').delete().eq('id', word.id);
    if (error) showToast(`Erro: ${error.message}`, 'error');
    else { showToast('Palavra removida.', 'info'); fetchWords(); }
  };

  const toggleTaskCompletion = async (task: any) => {
    const todayStr = todayLocal();
    const isCompletedToday = task.date === todayStr && task.is_completed;
    const newStatus = !isCompletedToday;
    const newDate = newStatus ? todayStr : null;

    setTasksAll(prev => prev.map(t =>
      t.id === task.id ? { ...t, is_completed: newStatus, date: newDate } : t
    ));

    const { error } = await supabase
      .from('tasks')
      .update({ is_completed: newStatus, date: newDate })
      .eq('id', task.id);

    if (error) {
      setTasksAll(prev => prev.map(t => t.id === task.id ? task : t));
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    }
  };

  // priority = 1 marca a tarefa como destaque do dia; 2 é o normal.
  const togglePriority = async (task: any) => {
    const priority = task.priority === 1 ? 2 : 1;
    setTasksAll(prev => prev.map(t => t.id === task.id ? { ...t, priority } : t));
    const { error } = await supabase.from('tasks').update({ priority }).eq('id', task.id);
    if (error) {
      setTasksAll(prev => prev.map(t => t.id === task.id ? task : t));
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    }
  };

  const toggleRotina = async (a: Activity) => {
    const day = todayLocal();
    const cur = todayLogs.find(l => l.activity_id === a.id);
    const floor_met = !cur?.floor_met;
    const payload = { amount: null, minutes: null, note: null, ...cur, activity_id: a.id, date: day, floor_met } as Partial<Log>;
    delete payload.id;
    setTodayLogs(prev => cur ? prev.map(l => l.activity_id === a.id ? { ...l, floor_met } : l) : [...prev, { ...(payload as Log), id: 'tmp' + a.id }]);
    const { data, error } = await supabase.from('march_logs').upsert(payload, { onConflict: 'activity_id,date' }).select().single();
    if (error) {
      setTodayLogs(prev => cur ? prev.map(l => l.activity_id === a.id ? cur : l) : prev.filter(l => l.activity_id !== a.id));
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    } else setTodayLogs(prev => prev.map(l => l.activity_id === a.id ? (data as Log) : l));
  };

  const toggleGoal = async (goal: YearGoal) => {
    const status = goal.status === 'concluido' ? 'ativo' : 'concluido';
    setGoals(prev => prev.map(g => g.id === goal.id ? { ...g, status } : g));
    const { error } = await supabase.from('year_goals').update({ status }).eq('id', goal.id);
    if (error) {
      setGoals(prev => prev.map(g => g.id === goal.id ? goal : g));
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    } else if (status === 'concluido') {
      showToast('Objetivo concluído! 🎉');
    }
  };

  if (loading) {
    return <div className="page-loading">Carregando painel...</div>;
  }

  const todayStr = todayLocal();
  const dayList = dayItems(todayStr, activities, tasksAll, todayMilestones);
  const checkable = dayList.filter(i => i.kind !== 'marco');
  const isDone = (i: (typeof dayList)[number]) =>
    i.kind === 'rotina' ? !!todayLogs.find(l => l.activity_id === i.a.id)?.floor_met : i.kind === 'avulsa' ? i.t.is_completed && i.t.date === todayStr : false;
  const doneCount = checkable.filter(isDone).length;
  const progress = checkable.length ? Math.round((doneCount / checkable.length) * 100) : 0;
  const todayLabel = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className={styles.container}>
      <header className={`${styles.header} ${styles.hero} glass-panel`}>
        <p className={styles.dateLabel}>{todayLabel}</p>
        <h1 className="h2">Olá, Guilherme.</h1>
        {nextMilestone && (() => {
          const days = Math.round((new Date(nextMilestone.date + 'T12:00:00').getTime() - new Date(todayLocal() + 'T12:00:00').getTime()) / 86_400_000);
          return (
            <Link href="/marcos" className={styles.nextMilestone}>
              ◆ Próximo marco: <strong>{nextMilestone.title}</strong> · {days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `em ${days} dias`}
            </Link>
          );
        })()}
      </header>

      {/* Palavras da Semana */}
      <section className={styles.wordsSection}>
        <div className={styles.wordsSectionHeader}>
          <div>
            <h2 className={styles.sectionTitle}>Palavras da Semana</h2>
          </div>
          <button className="btn btn-primary btn-sm" onClick={openNewWordModal}>
            + Nova Palavra
          </button>
        </div>

        {weeklyWords.length === 0 ? (
          <div className={`${styles.weeklyWord} glass-panel`}>
            <p className="text-muted" style={{ fontSize: '0.9rem' }}>Nenhuma palavra adicionada ainda.</p>
          </div>
        ) : (
          <div className={styles.wordsGrid}>
            {weeklyWords.map(word => (
              <div key={word.id} className={`${styles.weeklyWord} glass-panel`}>
                <p className={styles.wordContent}>&ldquo;{word.word}&rdquo;</p>
                {word.description && (
                  <p className="text-secondary" style={{ fontSize: '0.9rem' }}>{word.description}</p>
                )}
                <div className={styles.wordActions}>
                  <button className={styles.wordActionBtn} onClick={() => openEditWordModal(word)} title="Editar">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                    </svg>
                    Editar
                  </button>
                  <button className={`${styles.wordActionBtn} ${styles.wordDeleteBtn}`} onClick={() => handleDeleteWord(word)} title="Deletar">
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                    </svg>
                    Deletar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className={styles.grid}>
        {/* Checklist Diário */}
        <section className={styles.routineSection}>
          <div className={`${styles.routineCard} glass-panel`}>
            <div className={styles.sectionHeader}>
              <div>
                <h2 className="h3">Rotina de Hoje</h2>
              </div>
              <Link href="/marcha" className={styles.sectionLink}>Abrir rotina →</Link>
            </div>

            <div className={styles.checklist}>
              {dayList.length === 0 ? (
                <p className="text-muted" style={{ fontSize: '0.9rem' }}>
                  Nada programado para hoje. <Link href="/marcha" className={styles.sectionLink}>Adicionar tarefa</Link>
                </p>
              ) : (
                dayList.map(item => {
                  if (item.kind === 'marco') {
                    return (
                      <Link key={item.key} href="/marcos" className={styles.milestoneRow}>
                        <span className={styles.milestoneTag}>◆ Marco</span>
                        <span className={styles.checkText}>{item.marco.title}</span>
                      </Link>
                    );
                  }
                  const done = isDone(item);
                  const title = item.kind === 'rotina' ? item.a.title : item.t.title;
                  const starred = item.kind === 'avulsa' && item.t.priority === 1;
                  return (
                    <div key={item.key} className={`${styles.checkRow} ${starred ? styles.starredRow : ''}`}>
                      <button
                        type="button"
                        role="checkbox"
                        aria-checked={done}
                        className={`${styles.checkItem} ${done ? styles.completed : ''}`}
                        onClick={() => (item.kind === 'rotina' ? toggleRotina(item.a) : toggleTaskCompletion(item.t))}
                      >
                        <span className={styles.checkbox} style={item.kind === 'rotina' ? { borderColor: rotinaArea(item.a.area).color } : undefined}>{done && <CheckMark />}</span>
                        <span className={styles.checkText}>
                          {item.time && <span className={styles.checkTime}>{item.time}</span>}
                          {title}
                        </span>
                      </button>
                      {item.kind === 'avulsa' && (
                        <button
                          type="button"
                          className={`${styles.starBtn} ${starred ? styles.starOn : ''}`}
                          onClick={() => togglePriority(item.t)}
                          aria-pressed={starred}
                          aria-label={starred ? `Tirar destaque de ${title}` : `Destacar ${title} como prioridade`}
                          title={starred ? 'Tirar destaque' : 'Destacar como prioridade'}
                        >
                          {starred ? '★' : '☆'}
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {checkable.length > 0 && (
              <div className={styles.progressContainer}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem' }}>
                  <span>{doneCount} de {checkable.length} feitas</span>
                  <span>{progress}%{progress === 100 ? ' 🎉' : ''}</span>
                </div>
                <div className={styles.progressBar}>
                  <div className={styles.progressFill} style={{ width: `${progress}%` }}></div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Foco Principal: objetivos do ano corrente */}
        <section className={styles.goalsSection}>
          <div className={styles.sectionHeader}>
            <h2 className="h3">Foco Principal</h2>
            <Link href={`/ano?ano=${new Date().getFullYear()}`} className={styles.sectionLink}>Ver {new Date().getFullYear()} →</Link>
          </div>

          <div className={styles.goalsList}>
            {goals.length === 0 ? (
              <p className={`${styles.emptyCard} glass-panel`}>
                Nenhum objetivo para {new Date().getFullYear()}. <Link href={`/ano?ano=${new Date().getFullYear()}`} className={styles.sectionLink}>Planejar o ano</Link>
              </p>
            ) : (
              goals.map(goal => {
                const done = goal.status === 'concluido';
                const area = areaOf(goal.area);
                const progress = goalProgress(goal, goalMeasures, allGoals);
                const subs = allGoals.filter(g => g.parent_id === goal.id);
                const subsDone = subs.filter(g => g.status === 'concluido').length;
                return (
                  <div key={goal.id} className={`${styles.goalCard} glass-panel ${done ? styles.goalCompleted : ''}`} style={{ borderLeft: `3px solid ${area.color}` }}>
                    <div className={styles.goalHeader}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={done}
                          aria-label={`Concluir objetivo ${goal.title}`}
                          className={`${styles.checkbox} ${done ? styles.checkboxActive : ''}`}
                          onClick={() => toggleGoal(goal)}
                        >
                          {done && <CheckMark />}
                        </button>
                        <h3 className={styles.goalTitle}>{goal.title}</h3>
                      </div>
                      {goal.quarter && <span className="badge badge-amber">T{goal.quarter}</span>}
                    </div>
                    <span className={styles.goalArea} style={{ color: area.color }}>{area.label}{subs.length ? ` · ${subsDone}/${subs.length} submetas` : ''}</span>
                    {progress !== null && (
                      <div className={styles.goalProgress}>
                        <span className={styles.goalProgressBar}><span style={{ width: `${Math.round(progress * 100)}%`, background: area.color }} /></span>
                        <span className={styles.goalProgressValue}>{Math.round(progress * 100)}%</span>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      {/* Modal de Palavra */}
      <Modal
        isOpen={isWordModalOpen}
        onClose={() => setIsWordModalOpen(false)}
        title={editingWordId ? 'Editar Palavra' : 'Nova Palavra da Semana'}
      >
        <form onSubmit={handleSaveWord} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Palavra / Frase *</label>
            <textarea
              value={editWord}
              onChange={e => setEditWord(e.target.value)}
              placeholder="Ex: Tudo posso naquele que me fortalece."
              required
              rows={3}
              autoFocus
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <label style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>Referência / Descrição</label>
            <input
              type="text"
              value={editWordDesc}
              onChange={e => setEditWordDesc(e.target.value)}
              placeholder="Ex: Filipenses 4:13"
            />
          </div>
          <button type="submit" className="btn btn-primary" style={{ marginTop: '8px' }} disabled={savingWord}>
            {savingWord ? 'Salvando...' : editingWordId ? 'Atualizar Palavra' : 'Adicionar Palavra'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
