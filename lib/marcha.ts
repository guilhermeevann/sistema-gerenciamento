// Marcha das 20 Milhas: tipos e regras puras da rotina da temporada.
export type Area = 'espiritual' | 'saude' | 'casal' | 'empresa' | 'pessoal';

export const AREAS: { value: Area; label: string; color: string }[] = [
  { value: 'espiritual', label: 'Espiritual', color: 'var(--c-violet)' },
  { value: 'saude', label: 'Saúde', color: 'var(--c-green)' },
  { value: 'casal', label: 'Casal', color: 'var(--c-pink)' },
  { value: 'empresa', label: 'Empresa', color: 'var(--c-blue)' },
  { value: 'pessoal', label: 'Pessoal', color: 'var(--c-amber)' },
];
export const areaOf = (v: string) => AREAS.find(a => a.value === v) ?? AREAS[3];

export interface Phase { id: string; name: string; start_date: string; end_date: string | null; mode: 'normal' | 'viagem'; notes: string | null }
export interface Activity {
  id: string; area: Area; title: string; days: number[]; window_text: string | null; unit: string | null;
  per: 'dia' | 'semana'; floor_v: number | null; ceil_v: number | null; floor_trip: number | null; ceil_trip: number | null;
  sort_order: number; active: boolean;
}
export interface Log { id: string; activity_id: string; date: string; floor_met: boolean; amount: number | null; minutes: number | null; note: string | null }

export const dayNames = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
export const dayShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const pad = (n: number) => String(n).padStart(2, '0');
export const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => new Date(s + 'T12:00:00');
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return fmt(d); };
export const weekdayOf = (s: string) => parse(s).getDay();
// Semana de segunda a domingo (a rotina começa a semana planejando na segunda).
export const weekStartOf = (s: string) => addDays(s, -((weekdayOf(s) + 6) % 7));
export const weekDates = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export const dateLabel = (s: string) => parse(s).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' });

export const phaseFor = (phases: Phase[], date: string): Phase | null =>
  phases.find(p => p.start_date <= date && (!p.end_date || date <= p.end_date)) ?? null;

// Piso e teto valem pela fase. Na viagem entram os valores da viagem; sem número = sem medida.
export const limitsFor = (a: Activity, phase: Phase | null) => {
  const trip = phase?.mode === 'viagem';
  return { floor: trip ? a.floor_trip : a.floor_v, ceil: trip ? a.ceil_trip : a.ceil_v };
};

export const limitText = (a: Activity, phase: Phase | null) => {
  const { floor, ceil } = limitsFor(a, phase);
  if (floor == null && ceil == null) return phase?.mode === 'viagem' && (a.floor_v != null || a.ceil_v != null) ? 'sem número na viagem' : '';
  const u = a.unit ? ` ${a.unit}` : '';
  const per = a.per === 'semana' ? ' por semana' : '';
  return [floor != null ? `piso ${floor}` : null, ceil != null ? `teto ${ceil}` : null].filter(Boolean).join(' · ') + u + per;
};

export const scheduledOn = (a: Activity, date: string) => a.active && a.days.includes(weekdayOf(date));
