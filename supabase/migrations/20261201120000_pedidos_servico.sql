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

-- verificação: deve mostrar servico = 1 e detalhes = 1
select (select count(*) from pg_constraint where conname = 'pedidos_tipo_check'
          and pg_get_constraintdef(oid) like '%servico%') as servico,
       (select count(*) from information_schema.columns
          where table_schema = 'public' and table_name = 'pedidos' and column_name = 'detalhes') as detalhes;
