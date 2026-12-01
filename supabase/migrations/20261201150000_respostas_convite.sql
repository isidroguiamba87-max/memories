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

-- verificação: deve mostrar colunas = 6 e responder = 1
select (select count(*) from information_schema.columns where table_schema='public' and table_name='convidados'
          and column_name in ('resposta','nomes','restricoes','mensagem','dias','respondido_em')) as colunas,
       (select count(*) from pg_proc where proname = 'convite_responder') as responder;
