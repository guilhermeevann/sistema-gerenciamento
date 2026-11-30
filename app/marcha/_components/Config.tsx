"use client";

import { useState } from 'react';
import { supabase } from '@/lib/supabase';
import Modal from '@/components/Modal';
import { showToast } from '@/components/Toast';
import { confirmAction } from '@/components/ConfirmDialog';
import { Activity, Phase, AREAS, areaOf, dayShort, dateLabel } from '@/lib/marcha';
import styles from '../marcha.module.css';

const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));
const str = (n: number | null | undefined) => (n == null ? '' : String(n));

interface ActForm { title: string; area: string; days: number[]; time: string; window_text: string; unit: string; per: 'dia' | 'semana'; floor_v: string; ceil_v: string; floor_trip: string; ceil_trip: string; active: boolean }
const emptyAct: ActForm = { title: '', area: 'empresa', days: [1, 2, 3, 4, 5], time: '', window_text: '', unit: '', per: 'dia', floor_v: '', ceil_v: '', floor_trip: '', ceil_trip: '', active: true };

interface PhaseForm { name: string; start_date: string; end_date: string; mode: 'normal' | 'viagem'; notes: string }
const emptyPhase: PhaseForm = { name: '', start_date: '', end_date: '', mode: 'normal', notes: '' };

export default function Config({ activities, phases, reload }: { activities: Activity[]; phases: Phase[]; reload: () => Promise<void> }) {
  const [actModal, setActModal] = useState(false);
  const [phaseModal, setPhaseModal] = useState(false);
  const [editAct, setEditAct] = useState<string | null>(null);
  const [editPhase, setEditPhase] = useState<string | null>(null);
  const [af, setAf] = useState<ActForm>(emptyAct);
  const [pf, setPf] = useState<PhaseForm>(emptyPhase);
  const [saving, setSaving] = useState(false);

  const openAct = (a?: Activity) => {
    setEditAct(a?.id ?? null);
    setAf(a ? { title: a.title, area: a.area, days: a.days, time: a.time ?? '', window_text: a.window_text ?? '', unit: a.unit ?? '', per: a.per,
      floor_v: str(a.floor_v), ceil_v: str(a.ceil_v), floor_trip: str(a.floor_trip), ceil_trip: str(a.ceil_trip), active: a.active } : emptyAct);
    setActModal(true);
  };

  const a_hadTime = () => !!activities.find(x => x.id === editAct)?.time;

  const saveAct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!af.title.trim()) return;
    const nums = [af.floor_v, af.ceil_v, af.floor_trip, af.ceil_trip].map(num);
    if (nums.some(n => Number.isNaN(n))) { showToast('Piso e teto precisam ser números.', 'error'); return; }
    const [floor_v, ceil_v, floor_trip, ceil_trip] = nums;
    if (floor_v != null && ceil_v != null && floor_v > ceil_v) { showToast('O piso não pode passar do teto.', 'error'); return; }
    if (floor_trip != null && ceil_trip != null && floor_trip > ceil_trip) { showToast('Na viagem, o piso não pode passar do teto.', 'error'); return; }
    setSaving(true);
    const payload = { title: af.title.trim(), area: af.area, days: [...af.days].sort(), ...(af.time || a_hadTime() ? { time: af.time || null } : {}), window_text: af.window_text.trim() || null,
      unit: af.unit.trim() || null, per: af.per, floor_v, ceil_v, floor_trip, ceil_trip, active: af.active };
    const { error } = editAct
      ? await supabase.from('march_activities').update(payload).eq('id', editAct)
      : await supabase.from('march_activities').insert([{ ...payload, sort_order: Math.max(0, ...activities.map(a => a.sort_order)) + 10 }]);
    setSaving(false);
    if (error) { showToast('Não foi possível salvar a atividade.', 'error'); return; }
    showToast('Atividade salva!');
    setActModal(false);
    reload();
  };

  const deleteAct = async (a: Activity) => {
    const ok = await confirmAction({ title: 'Apagar atividade?', message: `"${a.title}" e todas as marcas dela serão apagadas. Para só tirar da rotina, desative a atividade.`, confirmLabel: 'Apagar', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('march_activities').delete().eq('id', a.id);
    if (error) showToast('Erro ao apagar.', 'error'); else showToast('Atividade apagada.', 'info');
    reload();
  };

  const openPhase = (p?: Phase) => {
    setEditPhase(p?.id ?? null);
    setPf(p ? { name: p.name, start_date: p.start_date, end_date: p.end_date ?? '', mode: p.mode, notes: p.notes ?? '' } : emptyPhase);
    setPhaseModal(true);
  };

  const savePhase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pf.name.trim() || !pf.start_date) return;
    if (pf.end_date && pf.end_date < pf.start_date) { showToast('O fim não pode ser antes do início.', 'error'); return; }
    setSaving(true);
    const payload = { name: pf.name.trim(), start_date: pf.start_date, end_date: pf.end_date || null, mode: pf.mode, notes: pf.notes.trim() || null };
    const { error } = editPhase
      ? await supabase.from('march_phases').update(payload).eq('id', editPhase)
      : await supabase.from('march_phases').insert([payload]);
    setSaving(false);
    if (error) { showToast('Não foi possível salvar a fase.', 'error'); return; }
    showToast('Fase salva!');
    setPhaseModal(false);
    reload();
  };

  const deletePhase = async (p: Phase) => {
    const ok = await confirmAction({ title: 'Apagar fase?', message: `"${p.name}" será removida. As marcas dos dias continuam.`, confirmLabel: 'Apagar', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('march_phases').delete().eq('id', p.id);
    if (error) showToast('Erro ao apagar.', 'error'); else showToast('Fase apagada.', 'info');
    reload();
  };

  const toggleDay = (d: number) => setAf(f => ({ ...f, days: f.days.includes(d) ? f.days.filter(x => x !== d) : [...f.days, d] }));

  return (
    <section className={styles.section}>
      <div className={`${styles.areaBlock} glass-panel`}>
        <div className={styles.areaHead}>
          <h2 className={styles.areaTitle}>Fases</h2>
          <button className="btn btn-secondary btn-sm" onClick={() => openPhase()}>+ Fase</button>
        </div>
        <ul className={styles.list}>
          {phases.map(p => (
            <li key={p.id} className={styles.reviewRow}>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>{p.name}{p.mode === 'viagem' && <span className="badge badge-amber" style={{ marginLeft: 8 }}>pisos da viagem</span>}</span>
                <span className={styles.rowMeta}>{dateLabel(p.start_date)}{p.start_date.slice(0, 4) !== new Date().getFullYear().toString() ? ` ${p.start_date.slice(0, 4)}` : ''} até {p.end_date ? `${dateLabel(p.end_date)} ${p.end_date.slice(0, 4)}` : 'sem fim definido'}{p.notes ? ` · ${p.notes}` : ''}</span>
              </div>
              <div className={styles.rowActions}>
                <button className="btn btn-secondary btn-sm" onClick={() => openPhase(p)}>Editar</button>
                <button className="btn btn-danger btn-sm" onClick={() => deletePhase(p)}>Apagar</button>
              </div>
            </li>
          ))}
        </ul>
        <p className={styles.hint}>A fase em vigor decide qual piso e teto valem: nas fases de viagem entram os valores da coluna viagem de cada atividade.</p>
      </div>

      <div className={styles.areaHead}>
        <h2 className="h3">Atividades · piso e teto</h2>
        <button className="btn btn-primary btn-sm" onClick={() => openAct()}>+ Atividade</button>
      </div>

      {AREAS.map(area => {
        const items = activities.filter(a => a.area === area.value);
        if (!items.length) return null;
        return (
          <div key={area.value} className={`${styles.areaBlock} glass-panel`} style={{ borderLeft: `3px solid ${area.color}` }}>
            <h2 className={styles.areaTitle} style={{ color: area.color }}>{area.label}</h2>
            <ul className={styles.list}>
              {items.map(a => (
                <li key={a.id} className={`${styles.reviewRow} ${!a.active ? styles.inactive : ''}`}>
                  <div className={styles.rowText}>
                    <span className={styles.rowTitle}>{a.title}{!a.active && <span className="badge" style={{ marginLeft: 8 }}>desativada</span>}</span>
                    <span className={styles.rowMeta}>
                      {a.days.length === 7 ? 'todo dia' : a.days.map(d => dayShort[d]).join(', ')}
                      {a.time ? ` · ${a.time}` : ''}
                      {a.window_text ? ` · ${a.window_text}` : ''}
                      {a.floor_v != null || a.ceil_v != null ? ` · piso ${a.floor_v ?? '—'} · teto ${a.ceil_v ?? '—'}${a.unit ? ` ${a.unit}` : ''}${a.per === 'semana' ? ' por semana' : ''}` : ' · sem número'}
                      {a.floor_trip != null || a.ceil_trip != null ? ` · viagem: piso ${a.floor_trip ?? '—'} · teto ${a.ceil_trip ?? '—'}` : ''}
                    </span>
                  </div>
                  <div className={styles.rowActions}>
                    <button className="btn btn-secondary btn-sm" onClick={() => openAct(a)}>Editar</button>
                    <button className="btn btn-danger btn-sm" onClick={() => deleteAct(a)}>Apagar</button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}

      <Modal isOpen={actModal} onClose={() => setActModal(false)} title={editAct ? 'Editar atividade' : 'Nova atividade'}>
        <form onSubmit={saveAct} className={styles.form}>
          <label className={styles.field}><span>Atividade *</span>
            <input value={af.title} onChange={e => setAf({ ...af, title: e.target.value })} required autoFocus /></label>
          <div className={styles.formRow}>
            <label className={styles.field}><span>Área</span>
              <select value={af.area} onChange={e => setAf({ ...af, area: e.target.value })}>
                {AREAS.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
              </select></label>
            <label className={styles.field}><span>Horário (opcional)</span>
              <input type="time" value={af.time} onChange={e => setAf({ ...af, time: e.target.value })} /></label>
            <label className={styles.field}><span>Janela (texto opcional)</span>
              <input value={af.window_text} onChange={e => setAf({ ...af, window_text: e.target.value })} placeholder="Ex.: 8h30 às 12h30" /></label>
          </div>
          <div className={styles.field}><span>Dias</span>
            <div className={styles.dayPicker}>
              {dayShort.map((d, i) => (
                <button key={i} type="button" aria-pressed={af.days.includes(i)}
                  className={`${styles.dayBtn} ${af.days.includes(i) ? styles.dayBtnOn : ''}`} onClick={() => toggleDay(i)}>{d}</button>
              ))}
            </div>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}><span>Unidade (vazio = só marca feito)</span>
              <input value={af.unit} onChange={e => setAf({ ...af, unit: e.target.value })} placeholder="aberturas, horas, posts..." /></label>
            <label className={styles.field}><span>Piso e teto valem por</span>
              <select value={af.per} onChange={e => setAf({ ...af, per: e.target.value as 'dia' | 'semana' })}>
                <option value="dia">Dia</option><option value="semana">Semana</option>
              </select></label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}><span>Piso</span>
              <input inputMode="decimal" value={af.floor_v} onChange={e => setAf({ ...af, floor_v: e.target.value })} placeholder="sem número" /></label>
            <label className={styles.field}><span>Teto</span>
              <input inputMode="decimal" value={af.ceil_v} onChange={e => setAf({ ...af, ceil_v: e.target.value })} placeholder="sem número" /></label>
          </div>
          <div className={styles.formRow}>
            <label className={styles.field}><span>Piso na viagem</span>
              <input inputMode="decimal" value={af.floor_trip} onChange={e => setAf({ ...af, floor_trip: e.target.value })} placeholder="sem número" /></label>
            <label className={styles.field}><span>Teto na viagem</span>
              <input inputMode="decimal" value={af.ceil_trip} onChange={e => setAf({ ...af, ceil_trip: e.target.value })} placeholder="sem número" /></label>
          </div>
          <label className={styles.checkRow}><input type="checkbox" checked={af.active} onChange={e => setAf({ ...af, active: e.target.checked })} /> Ativa na rotina</label>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</button>
        </form>
      </Modal>

      <Modal isOpen={phaseModal} onClose={() => setPhaseModal(false)} title={editPhase ? 'Editar fase' : 'Nova fase'}>
        <form onSubmit={savePhase} className={styles.form}>
          <label className={styles.field}><span>Nome *</span>
            <input value={pf.name} onChange={e => setPf({ ...pf, name: e.target.value })} required autoFocus /></label>
          <div className={styles.formRow}>
            <label className={styles.field}><span>Início *</span>
              <input type="date" value={pf.start_date} onChange={e => setPf({ ...pf, start_date: e.target.value })} required /></label>
            <label className={styles.field}><span>Fim (vazio = sem fim)</span>
              <input type="date" value={pf.end_date} onChange={e => setPf({ ...pf, end_date: e.target.value })} /></label>
          </div>
          <label className={styles.field}><span>Pisos e tetos</span>
            <select value={pf.mode} onChange={e => setPf({ ...pf, mode: e.target.value as 'normal' | 'viagem' })}>
              <option value="normal">Normais</option><option value="viagem">Da viagem (reduzidos)</option>
            </select></label>
          <label className={styles.field}><span>Nota</span>
            <input value={pf.notes} onChange={e => setPf({ ...pf, notes: e.target.value })} /></label>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Salvando...' : 'Salvar'}</button>
        </form>
      </Modal>
    </section>
  );
}
