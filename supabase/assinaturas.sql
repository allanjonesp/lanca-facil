-- Lança Fácil: assinatura mensal (teste grátis, cobrança manual, bloqueio com exportação dos dados).
-- Cole este texto em Supabase > SQL Editor e clique em Run. Pode rodar de novo sem estragar nada.
-- Antes: o arquivo schema.sql já precisa ter sido executado (tabela "dados").
--
-- Como funciona:
--  * cada conta nova ganha um teste grátis (padrão 14 dias);
--  * depois do teste, ou depois do fim do mês pago, há uma carência (padrão 5 dias) só com aviso;
--  * passada a carência, o banco recusa novas gravações em "dados". Ler, baixar e apagar os próprios dados continua liberado;
--  * contas que já existiam hoje ficam ISENTAS (não pagam), assim você não se tranca para fora;
--  * você (administrador) registra os pagamentos pelo app, em Mais > Clientes.

-- ---------- tabelas ----------
create table if not exists public.assinatura_config (
  id integer primary key default 1 check (id = 1),
  valor_centavos integer not null default 2990 check (valor_centavos >= 0),
  teste_dias integer not null default 14 check (teste_dias between 0 and 90),
  carencia_dias integer not null default 5 check (carencia_dias between 0 and 30),
  pix_chave text,
  whatsapp text,
  mensagem text
);
insert into public.assinatura_config (id) values (1) on conflict (id) do nothing;

create table if not exists public.assinaturas (
  user_id uuid primary key references auth.users (id) on delete cascade,
  status text not null default 'teste' check (status in ('teste', 'ativo', 'isento', 'bloqueado')),
  teste_ate date not null default ((now() at time zone 'America/Fortaleza')::date + 14),
  pago_ate date,
  obs text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

-- ninguém acessa as tabelas direto: tudo passa pelas funções abaixo
alter table public.assinatura_config enable row level security;
alter table public.assinaturas enable row level security;
alter table public.admins enable row level security;
revoke all on public.assinatura_config, public.assinaturas, public.admins from anon, authenticated;

-- ---------- regras de cálculo ----------
create or replace function public.hoje_br() returns date
language sql stable set search_path = pg_catalog as $$ select (now() at time zone 'America/Fortaleza')::date $$;

create or replace function public.eh_admin(uid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = uid)
$$;

-- situação: isento | teste | ativo | carencia | bloqueado
create or replace function public.situacao_assinatura(uid uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare a public.assinaturas; c public.assinatura_config; venc date; hoje date := public.hoje_br();
begin
  if uid is null then return 'bloqueado'; end if;
  if public.eh_admin(uid) then return 'isento'; end if;
  select * into a from public.assinaturas where user_id = uid;
  if not found then return 'teste'; end if;
  if a.status = 'isento' then return 'isento'; end if;
  if a.status = 'bloqueado' then return 'bloqueado'; end if;
  select * into c from public.assinatura_config where id = 1;
  venc := case when a.status = 'ativo' then coalesce(a.pago_ate, a.teste_ate) else a.teste_ate end;
  if hoje <= venc then return case when a.status = 'ativo' then 'ativo' else 'teste' end; end if;
  if hoje <= venc + c.carencia_dias then return 'carencia'; end if;
  return 'bloqueado';
end $$;

create or replace function public.acesso_liberado() returns boolean
language sql stable security definer set search_path = public as $$
  select public.situacao_assinatura(auth.uid()) <> 'bloqueado'
$$;

-- ---------- novos cadastros ganham teste grátis ----------
create or replace function public.nova_assinatura() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.assinatura_config;
begin
  select * into c from public.assinatura_config where id = 1;
  insert into public.assinaturas (user_id, status, teste_ate)
  values (new.id, 'teste', public.hoje_br() + coalesce(c.teste_dias, 14))
  on conflict (user_id) do nothing;
  return new;
end $$;
drop trigger if exists ao_criar_usuario_assinatura on auth.users;
create trigger ao_criar_usuario_assinatura after insert on auth.users
  for each row execute function public.nova_assinatura();

-- contas que já existem hoje ficam isentas (uma vez só: não mexe em quem já tem registro)
insert into public.assinaturas (user_id, status, obs)
select id, 'isento', 'conta anterior à cobrança' from auth.users
on conflict (user_id) do nothing;

-- ---------- bloqueio: sem assinatura em dia, o banco recusa gravar ----------
drop policy if exists "criar os proprios dados" on public.dados;
drop policy if exists "atualizar os proprios dados" on public.dados;
create policy "criar os proprios dados" on public.dados
  for insert to authenticated with check ((select auth.uid()) = user_id and public.acesso_liberado());
create policy "atualizar os proprios dados" on public.dados
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and public.acesso_liberado());

-- ---------- o que o app do cliente enxerga ----------
create or replace function public.minha_assinatura() returns jsonb
language plpgsql stable security definer set search_path = public, auth as $$
declare a public.assinaturas; c public.assinatura_config; sit text; venc date; hoje date := public.hoje_br(); uid uuid := auth.uid();
begin
  if uid is null then raise exception 'não autenticado'; end if;
  select * into a from public.assinaturas where user_id = uid;
  select * into c from public.assinatura_config where id = 1;
  sit := public.situacao_assinatura(uid);
  venc := case when a.status = 'ativo' then coalesce(a.pago_ate, a.teste_ate) else a.teste_ate end;
  return jsonb_build_object(
    'situacao', sit, 'admin', public.eh_admin(uid), 'status', a.status,
    'vence_em', venc, 'dias', case when sit in ('isento', 'bloqueado') then null else venc - hoje end,
    'bloqueia_em', venc + c.carencia_dias, 'valor_centavos', c.valor_centavos,
    'pix_chave', c.pix_chave, 'whatsapp', c.whatsapp, 'mensagem', c.mensagem, 'carencia_dias', c.carencia_dias, 'teste_dias', c.teste_dias);
end $$;

-- condições públicas (mostradas na tela de criar conta)
create or replace function public.condicoes() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('teste_dias', teste_dias, 'valor_centavos', valor_centavos) from public.assinatura_config where id = 1
$$;

-- ---------- painel do administrador ----------
create or replace function public._exige_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin if not public.eh_admin(auth.uid()) then raise exception 'sem permissão'; end if; end $$;

create or replace function public.admin_listar() returns table (
  user_id uuid, email text, status text, situacao text, teste_ate date, pago_ate date, vence_em date, obs text, criado_em timestamptz, ultimo_acesso timestamptz, admin boolean)
language plpgsql stable security definer set search_path = public, auth as $$
begin
  perform public._exige_admin();
  return query
    select a.user_id, u.email::text, a.status, public.situacao_assinatura(a.user_id), a.teste_ate, a.pago_ate,
           case when a.status = 'ativo' then coalesce(a.pago_ate, a.teste_ate) else a.teste_ate end,
           a.obs, a.criado_em, u.last_sign_in_at, public.eh_admin(a.user_id)
    from public.assinaturas a join auth.users u on u.id = a.user_id
    order by case public.situacao_assinatura(a.user_id) when 'bloqueado' then 0 when 'carencia' then 1 when 'teste' then 2 when 'ativo' then 3 else 4 end, u.email;
end $$;

-- registra o pagamento de N meses; quem paga dentro da carência mantém o ciclo de cobrança
create or replace function public.admin_registrar_pagamento(p_user uuid, p_meses integer default 1) returns jsonb
language plpgsql security definer set search_path = public as $$
declare a public.assinaturas; c public.assinatura_config; base date; hoje date := public.hoje_br();
begin
  perform public._exige_admin();
  if p_meses < 1 or p_meses > 24 then raise exception 'meses inválidos'; end if;
  select * into a from public.assinaturas where user_id = p_user for update;
  if not found then raise exception 'cliente não encontrado'; end if;
  select * into c from public.assinatura_config where id = 1;
  base := case when a.status = 'ativo' and a.pago_ate is not null and a.pago_ate + c.carencia_dias >= hoje then a.pago_ate else hoje end;
  update public.assinaturas set status = 'ativo', pago_ate = (base + make_interval(months => p_meses))::date, atualizado_em = now() where user_id = p_user;
  return public.situacao_admin(p_user);
end $$;

create or replace function public.situacao_admin(p_user uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('situacao', public.situacao_assinatura(p_user), 'pago_ate', pago_ate, 'teste_ate', teste_ate) from public.assinaturas where user_id = p_user
$$;

create or replace function public.admin_estender_teste(p_user uuid, p_dias integer) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._exige_admin();
  if p_dias < 1 or p_dias > 90 then raise exception 'dias inválidos'; end if;
  update public.assinaturas set teste_ate = greatest(teste_ate, public.hoje_br()) + p_dias,
         status = case when status = 'bloqueado' then 'teste' else status end, atualizado_em = now() where user_id = p_user;
  return public.situacao_admin(p_user);
end $$;

-- acao: 'bloqueado' | 'isento' | 'normal' (normal volta a cobrar: ativo se já pagou alguma vez, senão teste)
create or replace function public.admin_definir_status(p_user uuid, p_acao text, p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._exige_admin();
  if p_acao not in ('bloqueado', 'isento', 'normal') then raise exception 'ação inválida'; end if;
  if p_acao = 'bloqueado' and public.eh_admin(p_user) then raise exception 'não bloqueie a conta do administrador'; end if;
  update public.assinaturas set status = case p_acao when 'normal' then (case when pago_ate is not null then 'ativo' else 'teste' end) else p_acao end,
         obs = coalesce(p_obs, obs), atualizado_em = now() where user_id = p_user;
  return public.situacao_admin(p_user);
end $$;

create or replace function public.admin_salvar_obs(p_user uuid, p_obs text) returns void
language plpgsql security definer set search_path = public as $$
begin perform public._exige_admin(); update public.assinaturas set obs = left(p_obs, 300), atualizado_em = now() where user_id = p_user; end $$;

create or replace function public.admin_config(p_valor_centavos integer, p_teste_dias integer, p_carencia_dias integer, p_pix text, p_whatsapp text, p_mensagem text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._exige_admin();
  update public.assinatura_config set valor_centavos = p_valor_centavos, teste_dias = p_teste_dias, carencia_dias = p_carencia_dias,
         pix_chave = nullif(left(trim(p_pix), 140), ''), whatsapp = nullif(regexp_replace(coalesce(p_whatsapp, ''), '\D', '', 'g'), ''), mensagem = nullif(left(trim(p_mensagem), 300), '') where id = 1;
end $$;

-- gancho para a cobrança automática (fase 2): só o servidor (service_role) chama, por e-mail
create or replace function public.pagamento_confirmado(p_email text, p_meses integer default 1) returns jsonb
language plpgsql security definer set search_path = public, auth as $$
declare uid uuid; a public.assinaturas; c public.assinatura_config; base date; hoje date := public.hoje_br();
begin
  select id into uid from auth.users where lower(email) = lower(p_email);
  if uid is null then raise exception 'e-mail não encontrado'; end if;
  select * into a from public.assinaturas where user_id = uid for update;
  select * into c from public.assinatura_config where id = 1;
  base := case when a.status = 'ativo' and a.pago_ate is not null and a.pago_ate + c.carencia_dias >= hoje then a.pago_ate else hoje end;
  update public.assinaturas set status = 'ativo', pago_ate = (base + make_interval(months => greatest(p_meses, 1)))::date, atualizado_em = now() where user_id = uid;
  return public.situacao_admin(uid);
end $$;

-- ---------- permissões das funções ----------
revoke all on function public.hoje_br(), public.eh_admin(uuid), public.situacao_assinatura(uuid), public.acesso_liberado(), public.nova_assinatura(),
  public.minha_assinatura(), public.condicoes(), public._exige_admin(), public.admin_listar(), public.admin_registrar_pagamento(uuid, integer), public.situacao_admin(uuid),
  public.admin_estender_teste(uuid, integer), public.admin_definir_status(uuid, text, text), public.admin_salvar_obs(uuid, text),
  public.admin_config(integer, integer, integer, text, text, text), public.pagamento_confirmado(text, integer) from public, anon, authenticated;
grant execute on function public.acesso_liberado(), public.minha_assinatura(), public.admin_listar(), public.admin_registrar_pagamento(uuid, integer),
  public.admin_estender_teste(uuid, integer), public.admin_definir_status(uuid, text, text), public.admin_salvar_obs(uuid, text),
  public.admin_config(integer, integer, integer, text, text, text) to authenticated;
grant execute on function public.condicoes() to anon, authenticated;
grant execute on function public.pagamento_confirmado(text, integer) to service_role;
-- (hoje_br, eh_admin, situacao_assinatura, situacao_admin e _exige_admin são internas: só as outras funções as chamam)

-- ---------- como se tornar administrador (rode UMA vez, trocando pelo seu e-mail) ----------
-- insert into public.admins (user_id) select id from auth.users where lower(email) = lower('seu@email.com') on conflict do nothing;
