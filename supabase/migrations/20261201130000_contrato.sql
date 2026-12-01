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

-- verificação: deve mostrar colunas = 7 e funcoes = 2
select (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'pedidos'
          and column_name in ('cotacao','contrato_token','contrato_estado','assinatura','enviado_em','assinado_em','validado_em')) as colunas,
       (select count(*) from pg_proc where proname in ('contrato_ver','contrato_assinar')) as funcoes;
