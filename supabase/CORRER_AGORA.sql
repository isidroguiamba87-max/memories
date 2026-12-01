-- Memória — PASSO 9: correr no SQL Editor do Supabase (mensagens do mural aparecem logo).
-- Os passos 6, 7 e 8 já foram corridos. Pode ser corrido mais do que uma vez.
-- No fim deve mostrar: moderar_mural = 1, gatilho = 1, politica = 1.

-- =====================================================================
-- Memória — mural: as mensagens aparecem logo
--   eventos.moderar_mural : false (por omissão) = a mensagem aparece logo no mural;
--                           true = fica pendente até a organização a publicar
--   votos_estado()        : quem escreve não escolhe o estado; o servidor decide pelo evento
--   política de escrita   : aceita 'pendente' ou 'publicado' (o gatilho é que decide)
-- As mensagens que já estão pendentes continuam pendentes: publicam-se no painel (separador Mural).
-- Pode ser corrido mais do que uma vez.
-- =====================================================================

alter table public.eventos add column if not exists moderar_mural boolean not null default false;

create or replace function public.votos_estado()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.e_admin() then return new; end if;
  new.estado := case when coalesce((select e.moderar_mural from public.partes p
                                      join public.eventos e on e.id = p.evento_id
                                     where p.id = new.parte_id), true)
                     then 'pendente' else 'publicado' end;
  return new;
end $$;
drop trigger if exists votos_estado on public.votos;
create trigger votos_estado before insert on public.votos
  for each row execute function public.votos_estado();

drop policy if exists "votos: escrever pendente" on public.votos;
drop policy if exists "votos: escrever"          on public.votos;
create policy "votos: escrever" on public.votos for insert
  with check (estado in ('pendente','publicado') and exists
         (select 1 from public.partes p join public.eventos e on e.id = p.evento_id where p.id = parte_id and e.publico));

notify pgrst, 'reload schema';

-- verificação
select (select count(*) from information_schema.columns where table_name='eventos' and column_name='moderar_mural') as moderar_mural,
       (select count(*) from pg_trigger where tgname = 'votos_estado') as gatilho,
       (select count(*) from pg_policies where tablename = 'votos' and policyname = 'votos: escrever') as politica;
