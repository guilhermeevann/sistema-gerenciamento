-- Rotina única: Tarefas e Marcha viram uma lista só. Rodar uma vez no SQL Editor do Supabase.
-- 1) horário de início de cada atividade (ordena o dia); vazio = sem horário.
alter table march_activities add column if not exists time text;

update march_activities set time = '06:00' where time is null and title in ('Devocional', 'Treino');
update march_activities set time = '08:30' where time is null and title = 'Prospecção';
update march_activities set time = '19:00' where time is null and title = 'Noite do casal';
update march_activities set time = '19:30' where time is null and title = 'Culto';
update march_activities set time = '20:00' where time is null and title = 'Célula';

-- 2) a tarefa semanal "Quarta da virada" passa a ser uma atividade da rotina (só de quarta).
insert into march_activities (area, title, days, per, sort_order)
select 'pessoal', t.title, '{3}'::int[], 'dia', 260
from tasks t
where t.title = 'Quarta da virada' and t.type = 'weekly'
  and not exists (select 1 from march_activities where title = 'Quarta da virada');

delete from tasks where title = 'Quarta da virada' and type = 'weekly'
  and exists (select 1 from march_activities where title = 'Quarta da virada');
