-- Marcha das 20 Milhas · rotina da temporada. Rodar uma vez no SQL Editor do Supabase.
-- Piso = o que se cumpre até no pior dia. Teto = máximo do dia bom (não se compensa dia perdido).
-- Quem define piso e teto é o Guilherme: edite na aba Atividades da página /marcha.

create table if not exists march_phases (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  start_date date not null,
  end_date date,                       -- vazio = sem fim definido
  mode text not null default 'normal' check (mode in ('normal', 'viagem')),
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists march_activities (
  id uuid primary key default gen_random_uuid(),
  area text not null,                  -- espiritual | saude | casal | empresa | pessoal
  title text not null,
  days int[] not null default '{0,1,2,3,4,5,6}',  -- 0 = domingo
  window_text text,                    -- ex.: "6h", "8h30 às 12h30"
  unit text,                           -- ex.: "aberturas", "horas"; vazio = só marca feito/não
  per text not null default 'dia' check (per in ('dia', 'semana')),
  floor_v numeric,                     -- piso (vazio = sem número)
  ceil_v numeric,                      -- teto (vazio = sem número)
  floor_trip numeric,                  -- piso na fase de viagem
  ceil_trip numeric,                   -- teto na fase de viagem
  sort_order int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists march_logs (
  id uuid primary key default gen_random_uuid(),
  activity_id uuid not null references march_activities(id) on delete cascade,
  date date not null,
  floor_met boolean not null default false,  -- piso cumprido: sim ou não
  amount numeric,                            -- quanto fez (aberturas, horas, posts...)
  minutes int,                               -- tempo real gasto, para medir os blocos
  note text,
  unique (activity_id, date)
);

create index if not exists march_logs_date_idx on march_logs (date);

alter table march_phases enable row level security;
alter table march_activities enable row level security;
alter table march_logs enable row level security;
drop policy if exists "march_phases_all" on march_phases;
drop policy if exists "march_activities_all" on march_activities;
drop policy if exists "march_logs_all" on march_logs;
create policy "march_phases_all" on march_phases for all using (true) with check (true);
create policy "march_activities_all" on march_activities for all using (true) with check (true);
create policy "march_logs_all" on march_logs for all using (true) with check (true);

-- Fases (datas dele). Só entram se a tabela estiver vazia.
insert into march_phases (name, start_date, end_date, mode, notes)
select * from (values
  ('1 · Intensa', date '2026-11-30', date '2026-12-08', 'normal', 'Termina com o estoque pronto para a viagem'),
  ('2 · Viagem a Salvador', date '2026-12-09', date '2027-01-04', 'viagem', 'Sem rigidez; o ponteiro é treino, devocional e prospecção'),
  ('3 · 2027', date '2027-01-05', null, 'normal', 'Base da fase 1, a revisar depois das metas de 2027')
) v(name, start_date, end_date, mode, notes)
where not exists (select 1 from march_phases);

-- Atividades. Só números que ele já decidiu; o resto fica sem piso/teto.
insert into march_activities (area, title, days, window_text, unit, per, floor_v, ceil_v, floor_trip, ceil_trip, sort_order)
select * from (values
  ('espiritual', 'Devocional', '{0,1,2,3,4,5,6}'::int[], '6h', null::text, 'dia', null::numeric, null::numeric, null::numeric, null::numeric, 10),
  ('saude', 'Treino', '{0,1,2,3,4,5,6}'::int[], '6h', null, 'dia', null, null, null, null, 20),
  ('casal', 'Presença com ela (um momento sem tela)', '{0,1,2,3,4,5,6}'::int[], null, null, 'dia', null, null, null, null, 30),
  ('saude', 'Sono', '{0,1,2,3,4,5,6}'::int[], null, 'horas', 'dia', 5, 8, null, null, 40),
  ('empresa', 'Prospecção', '{1,2,3,4,5}'::int[], '8h30 às 12h30', 'aberturas', 'dia', 10, 15, 5, 7, 50),
  ('empresa', 'Quem respondeu (2 janelas de 15 a 20 min)', '{1,2,3,4,5}'::int[], 'manhã e tarde', null, 'dia', null, null, null, null, 60),
  ('empresa', 'Postagens institucionais', '{0,1,2,3,4,5,6}'::int[], 'LinkedIn sai às 16h', 'posts por canal', 'dia', 1, 4, null, null, 70),
  ('empresa', 'Planejar a semana no CRM', '{1}'::int[], 'segunda à tarde', null, 'dia', null, null, null, null, 80),
  ('empresa', 'Estudo bíblico', '{1}'::int[], 'segunda à tarde', null, 'dia', null, null, null, null, 90),
  ('empresa', 'Atualizar o CRM', '{2}'::int[], 'terça à tarde', null, 'dia', null, null, null, null, 100),
  ('empresa', 'Estudo empresarial', '{2}'::int[], 'terça à tarde', null, 'dia', null, null, null, null, 110),
  ('empresa', 'Dia de conteúdo pessoal (gravar e revisar a edição)', '{3}'::int[], 'quarta à tarde', null, 'dia', null, null, null, null, 120),
  ('empresa', 'Gravação YouTube', '{3}'::int[], 'quarta à tarde', 'gravações', 'semana', 1, 2, null, null, 130),
  ('empresa', 'Gravação Instagram (extra, além dos cortes do YouTube)', '{3}'::int[], 'quarta à tarde', 'gravações', 'semana', 1, 3, null, null, 140),
  ('empresa', 'CRM e revisão da semana (placar)', '{5}'::int[], 'sexta à tarde', null, 'dia', null, null, null, null, 150),
  ('empresa', 'Dia institucional (pauta, capas, aprovar o lote)', '{6}'::int[], 'sábado de manhã', null, 'dia', null, null, null, null, 160),
  ('empresa', 'Conferir a fila de segunda', '{0}'::int[], 'domingo à noite', null, 'dia', null, null, null, null, 170),
  ('espiritual', 'Culto', '{3,6}'::int[], '19h30', null, 'dia', null, null, null, null, 180),
  ('espiritual', 'Culto de domingo', '{0}'::int[], '10h ou 18h', null, 'dia', null, null, null, null, 190),
  ('espiritual', 'Célula', '{5}'::int[], '20h', null, 'dia', null, null, null, null, 200),
  ('casal', 'Noite do casal', '{4}'::int[], 'a partir das 19h', null, 'dia', null, null, null, null, 210),
  ('saude', 'Comida da semana', '{0}'::int[], 'domingo', null, 'dia', null, null, null, null, 220),
  ('pessoal', 'Leitura densa', '{0}'::int[], 'domingo', null, 'dia', null, null, null, null, 230),
  ('pessoal', 'Barba', '{0}'::int[], 'domingo', null, 'dia', null, null, null, null, 240),
  ('pessoal', 'Reflexão postada', '{0}'::int[], 'domingo', null, 'dia', null, null, null, null, 250)
) v(area, title, days, window_text, unit, per, floor_v, ceil_v, floor_trip, ceil_trip, sort_order)
where not exists (select 1 from march_activities);
