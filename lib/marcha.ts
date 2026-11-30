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
  sort_order: number; active: boolean; time: string | null;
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

// ---- Lista única do dia: marcos, rotina e avulsas juntos ----
export interface Avulsa {
  id: string; title: string; type: string; day_of_week: number | null; days_of_week: number[] | null;
  is_completed: boolean; date: string | null; priority: number | null; time: string | null; sort_order: number | null;
}
export interface MarcoDia { id: string; title: string; date: string; done: boolean }

export type DayItem =
  | { key: string; kind: 'marco'; time: null; marco: MarcoDia }
  | { key: string; kind: 'rotina'; time: string | null; a: Activity }
  | { key: string; kind: 'avulsa'; time: string | null; t: Avulsa };

export const avulsaOn = (t: Avulsa, date: string) => {
  const wd = weekdayOf(date);
  if (t.type === 'recurring') return true;
  if (t.type === 'weekly') return Array.isArray(t.days_of_week) && t.days_of_week.includes(wd);
  return t.day_of_week === wd;
};

// Posição manual: rotina e avulsas dividem o mesmo número. Avulsas antigas (1, 2, 3...) vêm depois da rotina.
export const avulsaOrd = (t: Avulsa) => ((t.sort_order ?? 0) >= 10 ? (t.sort_order as number) : 1000 + (t.sort_order ?? 0));

// Ordem: marcos primeiro; o resto na ordem que ele arrumou (arrastando). O horário é só uma etiqueta.
export const dayItems = (date: string, activities: Activity[], tasks: Avulsa[], marcos: MarcoDia[]): DayItem[] => {
  const items: DayItem[] = [
    ...marcos.filter(m => m.date === date).map(m => ({ key: 'm' + m.id, kind: 'marco' as const, time: null, marco: m })),
    ...activities.filter(a => scheduledOn(a, date)).map(a => ({ key: 'a' + a.id, kind: 'rotina' as const, time: a.time, a })),
    ...tasks.filter(t => avulsaOn(t, date)).map(t => ({ key: 't' + t.id, kind: 'avulsa' as const, time: t.time, t })),
  ];
  const rank = (i: DayItem) => (i.kind === 'marco' ? 0 : 1);
  const order = (i: DayItem) => (i.kind === 'rotina' ? i.a.sort_order : i.kind === 'avulsa' ? avulsaOrd(i.t) : 0);
  return items.sort((x, y) => rank(x) - rank(y) || order(x) - order(y) || (x.kind === y.kind ? 0 : x.kind === 'rotina' ? -1 : 1));
};
