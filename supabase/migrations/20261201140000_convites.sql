-- =====================================================================
-- Memories — convites electrónicos, convidados e entrada com QR Code
--   convites   : um convite por evento/pedido. tema (slug do modelo), conteudo (textos, datas, local,
--                programa, cores…), opcoes ({"qr":true,"autoRegisto":true}), estado rascunho|publicado|encerrado
--   convidados : cada convidado tem um código único (o do link pessoal e o do QR do bilhete)
--   convite_publico()  : o convidado abre o convite (sem conta); com o código, vem o nome dele
--   convite_registar() : se o convite o permitir, o convidado escreve o nome e recebe o seu bilhete
--   convite_entrada()  : no dia do evento, a equipa lê o QR e marca a presença (só administradores)
-- Pode ser corrido mais do que uma vez.
-- =====================================================================

create table if not exists public.convites (
  id             uuid primary key default gen_random_uuid(),
  pedido_id      uuid references public.pedidos(id) on delete set null,
  slug           text not null unique check (slug ~ '^[a-z0-9-]{4,60}$'),
  tema           text not null check (tema ~ '^[a-z0-9-]{2,40}$'),
  conteudo       jsonb not null default '{}' check (jsonb_typeof(conteudo) = 'object' and pg_column_size(conteudo) < 64000),
  opcoes         jsonb not null default '{}' check (jsonb_typeof(opcoes) = 'object' and pg_column_size(opcoes) < 2000),
  estado         text not null default 'rascunho' check (estado in ('rascunho','publicado','encerrado')),
  criado_em      timestamptz not null default now(),
  actualizado_em timestamptz not null default now()
);
create index if not exists convites_pedido_idx on public.convites (pedido_id);

create table if not exists public.convidados (
  id            uuid primary key default gen_random_uuid(),
  convite_id    uuid not null references public.convites(id) on delete cascade,
  nome          text not null check (char_length(trim(nome)) between 1 and 120),
  telefone      text check (telefone is null or char_length(telefone) <= 40),
  grupo         text check (grupo is null or char_length(grupo) <= 60),
  acompanhantes int  not null default 0 check (acompanhantes between 0 and 20),
  codigo        text not null unique check (codigo ~ '^[A-Z0-9]{6,12}$'),
  origem        text not null default 'lista' check (origem in ('lista','auto')),
  aberto_em     timestamptz,
  presente_em   timestamptz,
  criado_em     timestamptz not null default now()
);
create index if not exists convidados_convite_idx on public.convidados (convite_id);

alter table public.convites   enable row level security;
alter table public.convidados enable row level security;
drop policy if exists "convites: admin"   on public.convites;
drop policy if exists "convidados: admin" on public.convidados;
create policy "convites: admin"   on public.convites   for all using (public.e_admin()) with check (public.e_admin());
create policy "convidados: admin" on public.convidados for all using (public.e_admin()) with check (public.e_admin());
revoke all on public.convites, public.convidados from anon;
grant select, insert, update, delete on public.convites, public.convidados to authenticated;

-- o convidado abre o convite (publicado); com o código, recebe também o seu nome e marca-se "aberto"
create or replace function public.convite_publico(p_slug text, p_codigo text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c public.convites; g public.convidados;
begin
  select * into c from public.convites where slug = p_slug;
  if not found or (c.estado <> 'publicado' and not public.e_admin()) then return null; end if;
  if p_codigo is not null then
    select * into g from public.convidados where codigo = upper(p_codigo) and convite_id = c.id;
    if found and g.aberto_em is null then update public.convidados set aberto_em = now() where id = g.id; end if;
  end if;
  return jsonb_build_object('slug', c.slug, 'tema', c.tema, 'conteudo', c.conteudo, 'opcoes', c.opcoes, 'estado', c.estado,
    'convidado', case when g.id is null then null else jsonb_build_object('nome', g.nome, 'codigo', g.codigo, 'acompanhantes', g.acompanhantes) end);
end $$;

-- o convidado escreve o nome e recebe o bilhete (só se o convite o permitir)
create or replace function public.convite_registar(p_slug text, p_nome text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c public.convites; cod text; n text := trim(coalesce(p_nome,''));
begin
  if to_regprocedure('public.dentro_do_limite(text,integer,integer,boolean)') is not null
     and not public.dentro_do_limite('convite-registo', 20, 60) then
    raise exception 'Demasiados registos seguidos. Tente de novo mais tarde.' using errcode = 'P0001';
  end if;
  select * into c from public.convites where slug = p_slug and estado = 'publicado';
  if not found or coalesce((c.opcoes->>'autoRegisto')::boolean, false) is not true then
    raise exception 'Este convite não aceita registos.' using errcode = 'P0001'; end if;
  if char_length(n) < 2 or char_length(n) > 120 then raise exception 'Escreva o seu nome.' using errcode = 'P0001'; end if;
  loop
    cod := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    exit when not exists (select 1 from public.convidados where codigo = cod);
  end loop;
  insert into public.convidados (convite_id, nome, codigo, origem) values (c.id, n, cod, 'auto');
  return jsonb_build_object('nome', n, 'codigo', cod, 'acompanhantes', 0);
end $$;

-- entrada no dia do evento: só a equipa (administradores) marca presenças
create or replace function public.convite_entrada(p_codigo text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare g public.convidados; c public.convites; antes timestamptz;
begin
  if not public.e_admin() then raise exception 'Só a equipa pode validar entradas.' using errcode = 'P0001'; end if;
  select * into g from public.convidados where codigo = upper(trim(p_codigo));
  if not found then return jsonb_build_object('ok', false); end if;
  select * into c from public.convites where id = g.convite_id;
  antes := g.presente_em;
  if antes is null then update public.convidados set presente_em = now() where id = g.id returning presente_em into g.presente_em; end if;
  return jsonb_build_object('ok', true, 'nome', g.nome, 'acompanhantes', g.acompanhantes, 'convite', c.slug,
    'jaEntrou', antes is not null, 'presente_em', g.presente_em);
end $$;

grant execute on function public.convite_publico(text, text) to anon, authenticated;
grant execute on function public.convite_registar(text, text) to anon, authenticated;
grant execute on function public.convite_entrada(text) to authenticated;
revoke execute on function public.convite_entrada(text) from anon, public;

notify pgrst, 'reload schema';

-- verificação: deve mostrar tabelas = 2 e funcoes = 3
select (select count(*) from information_schema.tables where table_schema='public' and table_name in ('convites','convidados')) as tabelas,
       (select count(*) from pg_proc where proname in ('convite_publico','convite_registar','convite_entrada')) as funcoes;
