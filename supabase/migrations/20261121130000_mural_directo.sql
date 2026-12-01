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
