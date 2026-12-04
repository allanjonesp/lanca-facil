-- Lança Fácil: tabela de dados do usuário, com regras para cada pessoa ver só os próprios dados.
-- Cole este texto em Supabase > SQL Editor e clique em Run.

create table if not exists public.dados (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  conteudo jsonb not null default '{}'::jsonb,
  versao integer not null default 1,
  atualizado_em timestamptz not null default now(),
  constraint tamanho_maximo check (pg_column_size(conteudo) < 3000000)
);

alter table public.dados enable row level security;

drop policy if exists "ver os proprios dados" on public.dados;
drop policy if exists "criar os proprios dados" on public.dados;
drop policy if exists "atualizar os proprios dados" on public.dados;
drop policy if exists "apagar os proprios dados" on public.dados;

create policy "ver os proprios dados" on public.dados
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "criar os proprios dados" on public.dados
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "atualizar os proprios dados" on public.dados
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "apagar os proprios dados" on public.dados
  for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.dados from anon;
grant select, insert, update, delete on public.dados to authenticated;

-- Exclusão de conta pelo próprio usuário (LGPD). Rode este trecho no SQL Editor do Supabase.
create or replace function public.excluir_minha_conta()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  delete from public.dados where user_id = auth.uid();
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.excluir_minha_conta() from public, anon;
grant execute on function public.excluir_minha_conta() to authenticated;
