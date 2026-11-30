// Data de hoje no fuso local (YYYY-MM-DD). `toISOString()` usa UTC e, no Brasil,
// vira o dia seguinte a partir das 21h — marcava tarefa no dia errado.
export const todayLocal = () => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Domingo a sábado da semana atual (YYYY-MM-DD), igual ao quadro de Tarefas.
export const weekRangeLocal = () => {
  const pad = (n: number) => String(n).padStart(2, '0');
  const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const start = new Date();
  start.setDate(start.getDate() - start.getDay());
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: fmt(start), end: fmt(end) };
};

// Dia da semana (0 = domingo) de uma data YYYY-MM-DD.
export const weekdayOf = (date: string) => new Date(date + 'T12:00:00').getDay();
