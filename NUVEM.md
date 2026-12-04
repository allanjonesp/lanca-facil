# Conta e nuvem (Supabase)

O app continua funcionando só no aparelho. A nuvem é opcional e serve para abrir os mesmos dados em outro celular.

## Como funciona
1. Em **Ajustes > Conta e nuvem**, crie uma conta com e-mail e uma senha da conta (mínimo 6 caracteres). Ela é diferente da senha do app.
2. Depois de entrar, o app envia para o Supabase uma cópia dos dados **já criptografada com a senha do app**. O servidor guarda só o texto cifrado e não consegue ler os lançamentos.
3. A cada alteração o app reenvia a cópia sozinho (após uns 4 segundos). Ao abrir o app e ao voltar para ele, ele confere se há algo mais novo na nuvem.
4. Em um aparelho novo: crie a senha do app, entre na conta e toque em **Restaurar dados da nuvem**, digitando a senha do app que protegia aqueles dados.

## Conflitos
Se a nuvem tiver dados mais novos que os do aparelho, o app **para de enviar** e mostra um aviso. Você escolhe:
- **Restaurar dados da nuvem** (substitui os do aparelho), ou
- **Manter os deste aparelho** (substitui a nuvem).

## Segurança
- A chave `sb_publishable_...` que está no `index.html` é pública por desenho. Quem protege os dados são as regras de segurança por usuário (RLS) da tabela `dados`: cada conta só lê e grava a própria linha.
- **Nunca coloque no GitHub a chave secreta (`service_role` / `sb_secret_...`).**
- Esquecer a senha do app significa perder o acesso aos dados, inclusive os da nuvem.

## Arquivos
- `vendor/supabase.js`: biblioteca oficial `@supabase/supabase-js` 2.119.0, guardada no repositório para o app abrir offline.
- `supabase/dados.sql`: estrutura da tabela `dados`, que já existe no projeto.

## No painel do Supabase
- Authentication > URL Configuration > Redirect URLs deve conter `https://allanjonesp.github.io/lanca-facil/` (já está).
- Se quiser entrar sem confirmar o e-mail, desligue "Confirm email" em Authentication > Sign In / Providers > Email.
