"use client";

import { useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';
import styles from './tarefas.module.css';
import Modal from '@/components/Modal';
import { showToast } from '@/components/Toast';
import { confirmAction } from '@/components/ConfirmDialog';
import Link from 'next/link';
import { weekRangeLocal, weekdayOf } from '@/lib/date';

const daysOfWeek = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const daysShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

export default function Tarefas() {
  const [tasks, setTasks] = useState<any[]>([]);
  const [milestones, setMilestones] = useState<{ id: string; title: string; date: string; done: boolean }[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [type, setType] = useState('recurring');
  const [dayOfWeek, setDayOfWeek] = useState<number | ''>('');
  const [selectedDays, setSelectedDays] = useState<number[]>([]);
  const [time, setTime] = useState('');
  const [hadTime, setHadTime] = useState(false);
  const [isEditing, setIsEditing] = useState<string | null>(null);

  const todayIndex = new Date().getDay();

  const fetchTasks = async () => {
    const { data, error } = await supabase
      .from('tasks')
      .select('*')
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) showToast('Erro ao carregar tarefas.', 'error');
    else if (data) setTasks(data);
    setLoading(false);
  };

  // Marcos com data exata que caem nesta semana viram o primeiro item do dia.
  // Se a tabela ainda não existe, simplesmente não aparecem.
  const fetchMilestones = async () => {
    const { start, end } = weekRangeLocal();
    const { data } = await supabase
      .from('milestones')
      .select('id,title,date,done')
      .eq('approximate', false)
      .gte('date', start)
      .lte('date', end)
      .order('date', { ascending: true });
    setMilestones(data ?? []);
  };

  useEffect(() => { fetchTasks(); fetchMilestones(); }, []);

  const toggleDay = (idx: number) => {
    setSelectedDays(prev =>
      prev.includes(idx) ? prev.filter(d => d !== idx) : [...prev, idx]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (type === 'weekly' && selectedDays.length === 0) {
      showToast('Selecione pelo menos um dia da semana.', 'error');
      return;
    }
    setSaving(true);

    const taskData: any = {
      title: title.trim(),
      type,
      day_of_week: type === 'extra' && dayOfWeek !== '' ? Number(dayOfWeek) : null,
      days_of_week: type === 'weekly' ? [...selectedDays].sort((a, b) => a - b) : null,
    };

    // Só envia o horário quando há o que gravar: assim o app segue salvando mesmo antes do SQL.
    if (time || hadTime) taskData.time = time || null;

    if (!isEditing) {
      // New task gets sort_order = max + 1
      const maxOrder = tasks.length > 0 ? Math.max(...tasks.map(t => t.sort_order ?? 0)) : 0;
      taskData.sort_order = maxOrder + 1;
    }

    const { error } = isEditing
      ? await supabase.from('tasks').update(taskData).eq('id', isEditing)
      : await supabase.from('tasks').insert([taskData]);

    setSaving(false);
    // Em caso de erro o modal fica aberto, para não perder o que foi digitado.
    if (error?.code === 'PGRST204' || error?.message?.includes('time')) { showToast('Falta rodar supabase/tarefas_horario.sql no Supabase.', 'error'); return; }
    if (error) { showToast(isEditing ? 'Erro ao atualizar tarefa.' : 'Erro ao criar tarefa.', 'error'); return; }
    showToast(isEditing ? 'Tarefa atualizada!' : 'Tarefa adicionada!');
    resetForm();
    fetchTasks();
  };

  // Move a tarefa dentro da lista do dia: uma posição, ou direto para o topo / o fim.
  const handleMove = async (dayIndex: number, taskId: string, direction: 'up' | 'down' | 'top' | 'bottom') => {
    const dayTasks = getTasksForDay(dayIndex);
    const idx = dayTasks.findIndex(t => t.id === taskId);
    const target =
      direction === 'top' ? 0 :
      direction === 'bottom' ? dayTasks.length - 1 :
      direction === 'up' ? idx - 1 : idx + 1;

    if (target < 0 || target >= dayTasks.length || target === idx) return;

    const newDayOrder = [...dayTasks];
    const [moved] = newDayOrder.splice(idx, 1);
    newDayOrder.splice(target, 0, moved);

    // As tarefas do dia ocupam certas posições na lista global; elas são
    // redistribuídas nessas mesmas posições na nova ordem, e tudo é renumerado
    // 1..n (sort_order iguais ou nulos não travam a reordenação).
    const previous = tasks;
    const dayIds = new Set(dayTasks.map(t => t.id));
    let next = 0;
    const ordered = tasks.map(t => (dayIds.has(t.id) ? newDayOrder[next++] : t));
    const renumbered = ordered.map((t, i) => ({ ...t, sort_order: i + 1 }));
    const originalOrder = new Map(tasks.map(t => [t.id, t.sort_order]));
    const changed = renumbered.filter(t => originalOrder.get(t.id) !== t.sort_order);

    setTasks(renumbered);

    const results = await Promise.all(
      changed.map(t => supabase.from('tasks').update({ sort_order: t.sort_order }).eq('id', t.id))
    );
    if (results.some(r => r.error)) {
      setTasks(previous);
      showToast('Não foi possível reordenar. Tente de novo.', 'error');
    }
  };

  // priority = 1 marca a tarefa como destaque (aparece em primeiro na Home); 2 é o normal.
  const togglePriority = async (task: any) => {
    const priority = task.priority === 1 ? 2 : 1;
    setTasks(prev => prev.map(t => t.id === task.id ? { ...t, priority } : t));
    const { error } = await supabase.from('tasks').update({ priority }).eq('id', task.id);
    if (error) {
      setTasks(prev => prev.map(t => t.id === task.id ? task : t));
      showToast('Não foi possível salvar. Tente de novo.', 'error');
    } else if (priority === 1) showToast('Tarefa destacada como prioridade ★');
  };

  const handleEdit = (task: any) => {
    setTitle(task.title);
    setType(task.type);
    setDayOfWeek(task.day_of_week !== null ? task.day_of_week : '');
    setSelectedDays(task.days_of_week || []);
    setTime(task.time || '');
    setHadTime(!!task.time);
    setIsEditing(task.id);
    setIsModalOpen(true);
  };

  const handleDelete = async (task: any) => {
    const ok = await confirmAction({ title: 'Deletar tarefa?', message: `"${task.title}" será removida de todos os dias em que aparece.`, confirmLabel: 'Deletar', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('tasks').delete().eq('id', task.id);
    if (error) showToast('Erro ao deletar.', 'error');
    else showToast('Tarefa removida.', 'info');
    fetchTasks();
  };

  const handleClearAll = async () => {
    const ok = await confirmAction({
      title: 'Deletar todas as tarefas?',
      message: `As ${tasks.length} tarefas, incluindo rotinas diárias e fixas semanais, serão apagadas. Não dá para desfazer.`,
      confirmLabel: 'Apagar tudo',
      danger: true,
      requireText: 'APAGAR',
    });
    if (!ok) return;
    const { error } = await supabase.from('tasks').delete().neq('id', '00000000-0000-0000-0000-000000000000');
    if (error) showToast('Erro ao limpar.', 'error');
    else showToast('Todas as tarefas foram removidas.', 'info');
    fetchTasks();
  };

  const handleResetWeek = async () => {
    const extras = tasks.filter(t => t.type === 'extra');
    if (extras.length === 0) {
      showToast('Nenhuma tarefa avulsa para remover.', 'info');
      return;
    }
    const ok = await confirmAction({
      title: 'Zerar a semana?',
      message: `Remove ${extras.length} tarefa(s) avulsa(s). Rotinas diárias e fixas semanais continuam.`,
      confirmLabel: 'Zerar semana',
      danger: true,
    });
    if (!ok) return;
    const { error } = await supabase.from('tasks').delete().eq('type', 'extra');
    if (error) showToast('Erro ao zerar semana.', 'error');
    else showToast(`${extras.length} tarefa(s) avulsa(s) removida(s).`, 'info');
    fetchTasks();
  };

  const openNew = (day?: number) => {
    resetForm();
    if (day !== undefined) { setType('extra'); setDayOfWeek(day); }
    setIsModalOpen(true);
  };

  const resetForm = () => {
    setTitle('');
    setType('recurring');
    setDayOfWeek('');
    setSelectedDays([]);
    setTime('');
    setHadTime(false);
    setIsEditing(null);
    setIsModalOpen(false);
  };

  const getTasksForDay = (dayIndex: number) => {
    return tasks.filter(t => {
      if (t.type === 'recurring') return true;
      if (t.type === 'weekly') return Array.isArray(t.days_of_week) && t.days_of_week.includes(dayIndex);
      if (t.type === 'extra') return t.day_of_week === dayIndex;
      return false;
    });
  };

  const getTypeStyle = (task: any) => {
    if (task.type === 'recurring') return { label: 'Diário',  color: 'var(--c-blue)' };
    if (task.type === 'weekly')    return { label: 'Semanal', color: 'var(--c-green)' };
    return                                { label: 'Avulso',  color: 'var(--c-violet)'  };
  };

  return (
    <div className={styles.container}>
      <header className={styles.header}>
        <div>
          <h1 className="h2">Rotina & Tarefas</h1>
        </div>
        <div className={styles.headerActions}>
          {tasks.some(t => t.type === 'extra') && (
            <button className="btn btn-secondary" onClick={handleResetWeek} style={{ fontSize: '0.85rem' }}
              title="Remove apenas tarefas avulsas, mantendo rotinas e semanais fixas">
              🗑 Zerar Semana
            </button>
          )}
          {tasks.length > 0 && (
            <button className="btn btn-danger" onClick={handleClearAll} style={{ fontSize: '0.85rem' }}>
              Limpar Tudo
            </button>
          )}
          <button className="btn btn-primary" onClick={() => openNew()}>
            + Nova Tarefa
          </button>
        </div>
      </header>

      <div className={styles.content}>
        {loading ? (
          <div className={styles.loadingState}>
            <div className={styles.spinner}></div>
            <span className="text-secondary">Carregando...</span>
          </div>
        ) : tasks.length === 0 && milestones.length === 0 ? (
          <div className={`${styles.emptyState} glass-panel`}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.3 }}>
              <rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>
            </svg>
            <p>Nenhuma tarefa criada ainda.</p>
            <button className="btn btn-primary" onClick={() => openNew()}>
              Criar primeira tarefa
            </button>
          </div>
        ) : (
          <div className={styles.weekBoard}>
            {daysOfWeek.map((dayName, dayIdx) => {
              const isToday = dayIdx === todayIndex;
              const dayTasks = getTasksForDay(dayIdx);

              return (
                <div key={dayIdx} className={`${styles.dayColumn} ${isToday ? styles.today : ''}`}>
                  <div className={styles.dayHeader}>
                    <span>
                      {dayName}
                      {isToday && <span className={styles.todayBadge}>Hoje</span>}
                    </span>
                    <button className={styles.dayAddBtn} onClick={() => openNew(dayIdx)} title={`Nova tarefa avulsa para ${dayName}`} aria-label={`Nova tarefa para ${dayName}`}>+</button>
                  </div>

                  <div className={styles.taskList}>
                    {milestones.filter(m => weekdayOf(m.date) === dayIdx).map(m => (
                      <Link key={m.id} href="/marcos" className={`${styles.milestoneCard} ${m.done ? styles.milestoneDone : ''}`}>
                        <span className={styles.milestoneTag}>◆ Marco</span>
                        <span className={styles.taskTitle}>{m.title}</span>
                      </Link>
                    ))}
                    {dayTasks.length === 0 && !milestones.some(m => weekdayOf(m.date) === dayIdx) ? (
                      <div className={styles.emptyDay}>Livre</div>
                    ) : (
                      dayTasks.map((task, taskIdx) => {
                        const typeStyle = getTypeStyle(task);
                        const isFirst = taskIdx === 0;
                        const isLast = taskIdx === dayTasks.length - 1;

                        return (
                          <div
                            key={task.id}
                            className={`${styles.taskCard} ${task.priority === 1 ? styles.starredCard : ''}`}
                            style={{ borderLeftColor: typeStyle.color }}
                          >
                            {/* Reorder controls */}
                            <div className={styles.reorderBtns}>
                              <button
                                className={styles.reorderBtn}
                                onClick={() => handleMove(dayIdx, task.id, 'top')}
                                disabled={isFirst}
                                title="Mover para o topo"
                                aria-label="Mover para o topo"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <line x1="6" y1="4" x2="18" y2="4"></line><polyline points="18 16 12 10 6 16"></polyline>
                                </svg>
                              </button>
                              <button
                                className={styles.reorderBtn}
                                onClick={() => handleMove(dayIdx, task.id, 'up')}
                                disabled={isFirst}
                                title="Mover para cima"
                                aria-label="Mover para cima"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="18 15 12 9 6 15"></polyline>
                                </svg>
                              </button>
                              <button
                                className={styles.reorderBtn}
                                onClick={() => handleMove(dayIdx, task.id, 'down')}
                                disabled={isLast}
                                title="Mover para baixo"
                                aria-label="Mover para baixo"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="6 9 12 15 18 9"></polyline>
                                </svg>
                              </button>
                              <button
                                className={styles.reorderBtn}
                                onClick={() => handleMove(dayIdx, task.id, 'bottom')}
                                disabled={isLast}
                                title="Mover para o fim"
                                aria-label="Mover para o fim"
                              >
                                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                  <polyline points="6 8 12 14 18 8"></polyline><line x1="6" y1="20" x2="18" y2="20"></line>
                                </svg>
                              </button>
                            </div>

                            <span className={styles.taskTitle}>
                              {task.time && <span className={styles.taskTime}>{task.time}</span>}
                              {task.title}
                            </span>

                            <div className={styles.taskFooter}>
                              <span className={styles.taskTypeBadge} style={{ color: typeStyle.color }}>
                                {typeStyle.label}
                              </span>
                              <div className={styles.taskActions}>
                                <button
                                  className={`${styles.iconBtn} ${styles.starIcon} ${task.priority === 1 ? styles.starIconOn : ''}`}
                                  onClick={() => togglePriority(task)}
                                  aria-pressed={task.priority === 1}
                                  title={task.priority === 1 ? 'Tirar destaque' : 'Destacar como prioridade'}
                                  aria-label={task.priority === 1 ? 'Tirar destaque' : 'Destacar como prioridade'}
                                >
                                  {task.priority === 1 ? '★' : '☆'}
                                </button>
                                <button className={styles.iconBtn} onClick={() => handleEdit(task)} title="Editar">
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/>
                                    <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/>
                                  </svg>
                                </button>
                                <button className={`${styles.iconBtn} ${styles.deleteIcon}`} onClick={() => handleDelete(task)} title="Deletar">
                                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                    <polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/>
                                  </svg>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <Modal isOpen={isModalOpen} onClose={resetForm} title={isEditing ? 'Editar Tarefa' : 'Nova Tarefa'}>
        <form onSubmit={handleSave} className={styles.form}>
          <div className={styles.formGroup}>
            <label>Título *</label>
            <input
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="Ex: Devocional matinal"
              required
              autoFocus
            />
          </div>

          <div className={styles.formGroup}>
            <label>Tipo de Compromisso</label>
            <select value={type} onChange={e => {
              setType(e.target.value);
              setDayOfWeek('');
              setSelectedDays([]);
            }}>
              <option value="recurring">🔄 Rotina Diária — aparece todo dia</option>
              <option value="weekly">📆 Fixo Semanal — dias específicos toda semana</option>
              <option value="extra">📅 Avulso — um único dia</option>
            </select>
          </div>

          {type === 'weekly' && (
            <div className={styles.formGroup}>
              <label>Dias da semana *</label>
              <div className={styles.dayPicker}>
                {daysShort.map((day, idx) => (
                  <button
                    key={idx}
                    type="button"
                    className={`${styles.dayPickerBtn} ${selectedDays.includes(idx) ? styles.dayPickerActive : ''}`}
                    onClick={() => toggleDay(idx)}
                  >
                    {day}
                  </button>
                ))}
              </div>
              {selectedDays.length > 0 && (
                <p style={{ fontSize: '0.8rem', color: 'var(--accent-text)', marginTop: '4px' }}>
                  ✓ {selectedDays.sort().map(d => daysOfWeek[d]).join(', ')}
                </p>
              )}
            </div>
          )}

          {type === 'extra' && (
            <div className={styles.formGroup}>
              <label>Dia da Semana *</label>
              <select
                value={dayOfWeek}
                onChange={e => setDayOfWeek(e.target.value !== '' ? Number(e.target.value) : '')}
                required
              >
                <option value="">Selecione um dia...</option>
                {daysOfWeek.map((day, idx) => (
                  <option key={idx} value={idx}>{day}</option>
                ))}
              </select>
            </div>
          )}

          <div className={styles.formGroup}>
            <label htmlFor="task-time">Horário (opcional)</label>
            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <input id="task-time" type="time" value={time} onChange={e => setTime(e.target.value)} style={{ maxWidth: '160px' }} />
              {time && <button type="button" className="btn btn-secondary btn-sm" onClick={() => setTime('')}>Sem horário</button>}
            </div>
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '8px' }} disabled={saving}>
            {saving ? 'Salvando...' : isEditing ? 'Atualizar Tarefa' : 'Adicionar Tarefa'}
          </button>
        </form>
      </Modal>
    </div>
  );
}
