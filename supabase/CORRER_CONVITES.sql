-- =====================================================================
-- Memories — CORRER NO SQL EDITOR DO SUPABASE (um só ficheiro, pela ordem certa)
--   1. Pedido de serviço   2. Cotação e contrato   3. Convites e convidados   4. Respostas ao convite
-- Pode ser corrido mais do que uma vez. No fim deve mostrar:
--   servico = 1, detalhes = 1, colunas_contrato = 7, funcoes_contrato = 2, tabelas_convites = 2, funcoes_convites = 3, colunas_respostas = 6, responder = 1
-- =====================================================================


-- ##### migrations/20261201120000_pedidos_servico.sql #####
-- =====================================================================
-- Memories — pedido de serviço (formulário "Pedir serviços" da página inicial)
--   pedidos.tipo      : passa a aceitar 'servico'
--   pedidos.detalhes  : o que o cliente escolheu (JSON), por exemplo
--     { "email": "…", "local": "…", "convidados": 150, "anfitrioes": "…",
--       "servicos": { "convite": {"identidade":"crimson-rose","quantidade":150},
--                     "galeria": {"fotos":100 | "todas"},
--                     "fotografo": {"cobertura":"…"}, "qr": {}, "video": {}, "extras": {} },
--       "tudo": false, "aceita_tabela": false }
-- Sem preços: a equipa envia a cotação depois. Pode ser corrido mais do que uma vez.
-- =====================================================================

alter table public.pedidos drop constraint if exists pedidos_tipo_check;
alter table public.pedidos add constraint pedidos_tipo_check
  check (tipo in ('galeria','fotografo','informacao','servico'));

alter table public.pedidos add column if not exists detalhes jsonb;
do $$ begin
  alter table public.pedidos add constraint pedidos_detalhes_tamanho
    check (detalhes is null or (jsonb_typeof(detalhes) = 'object' and pg_column_size(detalhes) < 16000));
exception when duplicate_object then null; end $$;

notify pgrst, 'reload schema';


-- ##### migrations/20261201130000_contrato.sql #####
-- =====================================================================
-- Memories — cotação e contrato do pedido de serviço
--   1. O cliente faz o pedido (sem preços).
--   2. A equipa põe os preços no painel (pedidos.cotacao) e envia o link do contrato pelo WhatsApp
--      (pedidos.contrato_token; contrato_estado = 'enviado').
--   3. O cliente abre o link (#contrato/<token>) e assina digitalmente ('assinado')
--      ou escolhe assinar em papel ('papel'; a equipa vai ter com ele).
--   4. A equipa valida ('validado').
--   contrato_ver()    : o cliente lê o seu contrato só com o token (sem conta, sem acesso à tabela)
--   contrato_assinar(): grava a assinatura, a hora e um código de verificação do conteúdo assinado
-- Pode ser corrido mais do que uma vez.
-- =====================================================================

alter table public.pedidos add column if not exists cotacao         jsonb;
alter table public.pedidos add column if not exists contrato_token  text;
alter table public.pedidos add column if not exists contrato_estado text not null default 'rascunho';
alter table public.pedidos add column if not exists assinatura      jsonb;
alter table public.pedidos add column if not exists enviado_em      timestamptz;
alter table public.pedidos add column if not exists assinado_em     timestamptz;
alter table public.pedidos add column if not exists validado_em     timestamptz;

do $$ begin
  alter table public.pedidos add constraint pedidos_contrato_estado
    check (contrato_estado in ('rascunho','enviado','assinado','papel','validado'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.pedidos add constraint pedidos_cotacao_tamanho
    check (cotacao is null or (jsonb_typeof(cotacao) = 'object' and pg_column_size(cotacao) < 32000));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.pedidos add constraint pedidos_token_formato
    check (contrato_token is null or contrato_token ~ '^[A-Za-z0-9-]{20,64}$');
exception when duplicate_object then null; end $$;
create unique index if not exists pedidos_contrato_token_idx on public.pedidos (contrato_token) where contrato_token is not null;

-- código de verificação: impressão do que foi assinado (dados do pedido + cotação)
create or replace function public.contrato_codigo(p public.pedidos)
returns text language sql immutable set search_path = public as $$
  select upper(substr(md5(coalesce(p.nome,'') || '|' || coalesce(p.contacto,'') || '|' || coalesce(p.tipo_evento,'') || '|' ||
         coalesce(p.data_evento::text,'') || '|' || coalesce(p.detalhes::text,'') || '|' || coalesce(p.cotacao::text,'')), 1, 12));
$$;

create or replace function public.contrato_ver(p_token text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare r public.pedidos;
begin
  select * into r from public.pedidos where contrato_token = p_token and contrato_estado <> 'rascunho';
  if not found then return null; end if;
  return jsonb_build_object('id', r.id, 'nome', r.nome, 'contacto', r.contacto, 'tipo_evento', r.tipo_evento,
    'data_evento', r.data_evento, 'mensagem', r.mensagem, 'detalhes', r.detalhes, 'cotacao', r.cotacao,
    'criado_em', r.criado_em, 'contrato_estado', r.contrato_estado, 'assinatura', r.assinatura,
    'enviado_em', r.enviado_em, 'assinado_em', r.assinado_em, 'validado_em', r.validado_em,
    'codigo', public.contrato_codigo(r));
end $$;

create or replace function public.contrato_assinar(p_token text, p_nome text, p_modo text, p_imagem text default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare r public.pedidos;
begin
  if to_regprocedure('public.dentro_do_limite(text,integer,integer,boolean)') is not null
     and not public.dentro_do_limite('contrato', 20, 60) then
    raise exception 'Demasiadas tentativas. Tente de novo dentro de uma hora.' using errcode = 'P0001';
  end if;
  select * into r from public.pedidos where contrato_token = p_token for update;
  if not found then raise exception 'Contrato não encontrado.' using errcode = 'P0001'; end if;
  if r.contrato_estado <> 'enviado' then raise exception 'Este contrato já foi respondido.' using errcode = 'P0001'; end if;
  if p_modo not in ('digital','papel') then raise exception 'Modo de assinatura inválido.' using errcode = 'P0001'; end if;
  if char_length(trim(coalesce(p_nome,''))) < 3 or char_length(p_nome) > 120 then
    raise exception 'Escreva o nome completo.' using errcode = 'P0001'; end if;
  if p_modo = 'digital' and (p_imagem is null or p_imagem !~ '^data:image/png;base64,[A-Za-z0-9+/=]+$' or char_length(p_imagem) > 400000) then
    raise exception 'A assinatura não é válida. Desenhe-a de novo.' using errcode = 'P0001'; end if;
  update public.pedidos set
    contrato_estado = case when p_modo = 'digital' then 'assinado' else 'papel' end,
    assinado_em = now(),
    assinatura = jsonb_build_object('modo', p_modo, 'nome', trim(p_nome),
      'imagem', case when p_modo = 'digital' then p_imagem end,
      'codigo', public.contrato_codigo(r), 'em', now(),
      'ip', case when to_regprocedure('public.ip_cliente()') is not null then md5(public.ip_cliente()) end)
  where id = r.id;
  return public.contrato_ver(p_token);
end $$;

revoke execute on function public.contrato_codigo(public.pedidos) from public, anon, authenticated;
grant execute on function public.contrato_ver(text) to anon, authenticated;
grant execute on function public.contrato_assinar(text, text, text, text) to anon, authenticated;

notify pgrst, 'reload schema';


-- ##### migrations/20261201140000_convites.sql #####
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


-- ##### migrations/20261201150000_respostas_convite.sql #####
-- =====================================================================
-- Memories — confirmação de presença guardada no sistema
--   Quem define quantas pessoas cabem em cada convite é a equipa (convidados.acompanhantes = pessoas - 1;
--   no link geral, convites.opcoes.pessoas). O convidado escreve o nome de cada pessoa ao confirmar.
--   convidados.resposta ('sim'|'nao'), nomes (lista), restricoes, mensagem, dias, respondido_em
--   convite_responder() : o convidado responde com o seu código (sem conta)
--   convite_publico() / convite_registar() / convite_entrada() passam a devolver os nomes e a resposta
-- Pode ser corrido mais do que uma vez. Precisa do passo 20261201140000_convites.sql.
-- =====================================================================

alter table public.convidados add column if not exists resposta      text;
alter table public.convidados add column if not exists nomes         jsonb;
alter table public.convidados add column if not exists restricoes    text;
alter table public.convidados add column if not exists mensagem      text;
alter table public.convidados add column if not exists dias          jsonb;
alter table public.convidados add column if not exists respondido_em timestamptz;
do $$ begin
  alter table public.convidados add constraint convidados_resposta check (resposta is null or resposta in ('sim','nao'));
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.convidados add constraint convidados_textos check (
    (nomes is null or (jsonb_typeof(nomes) = 'array' and pg_column_size(nomes) < 4000)) and
    (dias is null or (jsonb_typeof(dias) = 'array' and pg_column_size(dias) < 1000)) and
    (restricoes is null or char_length(restricoes) <= 300) and (mensagem is null or char_length(mensagem) <= 1000));
exception when duplicate_object then null; end $$;

create or replace function public.convidado_json(g public.convidados)
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object('nome', g.nome, 'codigo', g.codigo, 'acompanhantes', g.acompanhantes,
    'resposta', g.resposta, 'nomes', coalesce(g.nomes, '[]'::jsonb), 'respondido_em', g.respondido_em);
$$;
revoke execute on function public.convidado_json(public.convidados) from public, anon, authenticated;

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
    'convidado', case when g.id is null then null else public.convidado_json(g) end);
end $$;

create or replace function public.convite_registar(p_slug text, p_nome text)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare c public.convites; g public.convidados; cod text; n text := trim(coalesce(p_nome,'')); pes int;
begin
  if to_regprocedure('public.dentro_do_limite(text,integer,integer,boolean)') is not null
     and not public.dentro_do_limite('convite-registo', 20, 60) then
    raise exception 'Demasiados registos seguidos. Tente de novo mais tarde.' using errcode = 'P0001';
  end if;
  select * into c from public.convites where slug = p_slug and estado = 'publicado';
  if not found or coalesce((c.opcoes->>'autoRegisto')::boolean, false) is not true then
    raise exception 'Este convite não aceita registos.' using errcode = 'P0001'; end if;
  if char_length(n) < 2 or char_length(n) > 120 then raise exception 'Escreva o seu nome.' using errcode = 'P0001'; end if;
  pes := greatest(1, least(21, coalesce((c.opcoes->>'pessoas')::int, 1)));
  loop
    cod := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
    exit when not exists (select 1 from public.convidados where codigo = cod);
  end loop;
  insert into public.convidados (convite_id, nome, codigo, origem, acompanhantes) values (c.id, n, cod, 'auto', pes - 1) returning * into g;
  return public.convidado_json(g);
end $$;

-- o convidado confirma: vem ou não, e o nome de cada pessoa (no máximo as que a equipa definiu)
create or replace function public.convite_responder(p_slug text, p_codigo text, p_vem boolean, p_nomes jsonb,
  p_restricoes text default null, p_mensagem text default null, p_dias jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare g public.convidados; v_nomes jsonb;
begin
  if to_regprocedure('public.dentro_do_limite(text,integer,integer,boolean)') is not null
     and not public.dentro_do_limite('convite-resposta', 30, 60) then
    raise exception 'Demasiadas respostas seguidas. Tente de novo mais tarde.' using errcode = 'P0001';
  end if;
  select g2.* into g from public.convidados g2 join public.convites c on c.id = g2.convite_id
   where g2.codigo = upper(p_codigo) and c.slug = p_slug and c.estado = 'publicado';
  if not found then raise exception 'Convite não encontrado.' using errcode = 'P0001'; end if;
  select coalesce(jsonb_agg(left(trim(x), 120)), '[]'::jsonb) into v_nomes
    from jsonb_array_elements_text(case when jsonb_typeof(p_nomes) = 'array' then p_nomes else '[]'::jsonb end) x where trim(x) <> '';
  if p_vem and jsonb_array_length(v_nomes) = 0 then raise exception 'Escreva pelo menos um nome.' using errcode = 'P0001'; end if;
  if jsonb_array_length(v_nomes) > g.acompanhantes + 1 then
    raise exception 'Este convite é para % pessoa(s).', g.acompanhantes + 1 using errcode = 'P0001'; end if;
  update public.convidados set resposta = case when p_vem then 'sim' else 'nao' end, nomes = v_nomes,
    restricoes = nullif(left(trim(coalesce(p_restricoes,'')), 300), ''), mensagem = nullif(left(trim(coalesce(p_mensagem,'')), 1000), ''),
    dias = case when jsonb_typeof(p_dias) = 'array' then p_dias end, respondido_em = now()
   where id = g.id returning * into g;
  return public.convidado_json(g);
end $$;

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
  return jsonb_build_object('ok', true, 'nome', g.nome, 'acompanhantes', g.acompanhantes, 'nomes', coalesce(g.nomes,'[]'::jsonb),
    'resposta', g.resposta, 'convite', c.slug, 'jaEntrou', antes is not null, 'presente_em', g.presente_em);
end $$;

grant execute on function public.convite_publico(text, text) to anon, authenticated;
grant execute on function public.convite_registar(text, text) to anon, authenticated;
grant execute on function public.convite_responder(text, text, boolean, jsonb, text, text, jsonb) to anon, authenticated;
grant execute on function public.convite_entrada(text) to authenticated;
revoke execute on function public.convite_entrada(text) from anon, public;

notify pgrst, 'reload schema';


-- ##### verificação final #####
select
  (select count(*) from pg_constraint where conname = 'pedidos_tipo_check' and pg_get_constraintdef(oid) like '%servico%') as servico,
  (select count(*) from information_schema.columns where table_schema='public' and table_name='pedidos' and column_name='detalhes') as detalhes,
  (select count(*) from information_schema.columns where table_schema='public' and table_name='pedidos'
     and column_name in ('cotacao','contrato_token','contrato_estado','assinatura','enviado_em','assinado_em','validado_em')) as colunas_contrato,
  (select count(*) from pg_proc where proname in ('contrato_ver','contrato_assinar')) as funcoes_contrato,
  (select count(*) from information_schema.tables where table_schema='public' and table_name in ('convites','convidados')) as tabelas_convites,
  (select count(*) from pg_proc where proname in ('convite_publico','convite_registar','convite_entrada')) as funcoes_convites,
  (select count(*) from information_schema.columns where table_schema='public' and table_name='convidados'
     and column_name in ('resposta','nomes','restricoes','mensagem','dias','respondido_em')) as colunas_respostas,
  (select count(*) from pg_proc where proname = 'convite_responder') as responder;
