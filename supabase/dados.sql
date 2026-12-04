-- Tabela usada pela nuvem do Lança Fácil (projeto Supabase "Lanca Facil").
-- Esta tabela JÁ EXISTE no projeto, com esta estrutura. O arquivo documenta o que o app espera.
-- Só execute se estiver recriando o projeto do zero. Use "if not exists" para não duplicar.

create table if not exists public.dados (
  user_id      uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  conteudo     jsonb not null default '{}'::jsonb,   -- cópia já criptografada no aparelho: { v, salt, iv, ct }
  versao       integer not null default 1,           -- formato do conteúdo (o app grava 2)
  atualizado_em timestamptz not null default now(),  -- hora da última alteração feita no aparelho
  constraint tamanho_maximo check (pg_column_size(conteudo) < 3000000)
);

alter table public.dados enable row level security;

-- Cada pessoa só enxerga e altera a própria linha.
create policy "ver os proprios dados"       on public.dados for select to authenticated using ((select auth.uid()) = user_id);
create policy "criar os proprios dados"     on public.dados for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "atualizar os proprios dados" on public.dados for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "apagar os proprios dados"    on public.dados for delete to authenticated using ((select auth.uid()) = user_id);
