"use client";

import { useEffect, useState } from 'react';
import Modal from '@/components/Modal';
import { Avulsa, dayNames } from '@/lib/marcha';
import styles from '../marcha.module.css';

interface Props {
  state: { task: Avulsa | null; day: number | null } | null;
  onClose: () => void;
  onSave: (form: { title: string; day: number; time: string }, editing: Avulsa | null) => Promise<boolean>;
  defaultDay: number;
}

export default function AvulsaModal({ state, onClose, onSave, defaultDay }: Props) {
  const [title, setTitle] = useState('');
  const [day, setDay] = useState(defaultDay);
  const [time, setTime] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!state) return;
    setTitle(state.task?.title ?? '');
    setDay(state.task?.day_of_week ?? state.day ?? defaultDay);
    setTime(state.task?.time ?? '');
  }, [state, defaultDay]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    const ok = await onSave({ title, day, time }, state?.task ?? null);
    setSaving(false);
    if (ok) onClose(); // em erro o modal fica aberto, para não perder o que foi digitado
  };

  return (
    <Modal isOpen={!!state} onClose={onClose} title={state?.task ? 'Editar tarefa avulsa' : 'Nova tarefa avulsa'}>
      <form onSubmit={submit} className={styles.form}>
        <label className={styles.field}><span>Título *</span>
          <input value={title} onChange={e => setTitle(e.target.value)} required autoFocus placeholder="Ex.: Estudar módulo de vendas" /></label>
        <div className={styles.formRow}>
          <label className={styles.field}><span>Dia</span>
            <select value={day} onChange={e => setDay(Number(e.target.value))}>
              {dayNames.map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select></label>
          <label className={styles.field}><span>Horário (opcional)</span>
            <input type="time" value={time} onChange={e => setTime(e.target.value)} /></label>
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</button>
      </form>
    </Modal>
  );
}
