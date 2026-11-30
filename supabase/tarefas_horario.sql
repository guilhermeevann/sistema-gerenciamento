-- Horário opcional da tarefa (ex.: culto às 07:30). Formato "HH:MM"; vazio = sem horário.
alter table tasks add column if not exists time text;
