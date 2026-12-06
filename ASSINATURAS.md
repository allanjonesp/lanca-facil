# Cobrança mensal do Lança Fácil

Este guia explica como oferecer o app a outras pessoas e cobrar uma mensalidade. A cobrança funciona só no **modo nuvem** (com login). No modo local (sem Supabase) não existe conta e, portanto, não há como bloquear.

## Como funciona

| Situação | O que acontece |
| --- | --- |
| **Teste** | Conta nova ganha 14 dias grátis. Um aviso aparece nos últimos 7 dias. |
| **Ativo** | Mensalidade paga até uma data. Aviso nos últimos 5 dias. |
| **Carência** | Venceu, mas o app ainda funciona por 5 dias, com aviso vermelho. |
| **Bloqueado** | Passou da carência: o app não deixa gravar nada. O cliente vê a tela de pagamento e pode **baixar os próprios dados** (JSON e CSV). |
| **Isento** | Contas suas ou de pessoas que você não quer cobrar. Nunca bloqueiam. |

Valores padrão: R$ 29,90 por mês, 14 dias de teste, 5 dias de carência. Tudo isso você muda dentro do app, em **Mais → Clientes → Valor e pagamento**.

O bloqueio é feito no banco (Supabase), não só na tela: mesmo que alguém altere o app no navegador, o banco recusa a gravação. Ler e apagar os próprios dados continua liberado (exportação e LGPD).

## Ligar a cobrança (uma vez)

1. No Supabase, abra **SQL Editor** e rode o arquivo `supabase/assinaturas.sql` inteiro. Ele pode ser rodado de novo sem problema.
2. Todas as contas que **já existem** viram **isentas** (a sua inclusive). Só contas criadas depois disso entram no teste de 14 dias.
3. Torne a sua conta administradora, trocando o e-mail e rodando:

   ```sql
   insert into public.admins (user_id)
   select id from auth.users where lower(email) = lower('seu@email.com')
   on conflict do nothing;
   ```

4. Publique a nova versão do app. Abra o app, vá em **Mais → Clientes** e preencha a **chave Pix**, o **WhatsApp** para comprovantes e confira o valor.

Enquanto o SQL não for rodado, o app funciona normalmente, sem avisos e sem bloqueio.

## Rotina do dia a dia (modo manual)

1. O cliente paga por Pix para a sua chave e manda o comprovante pelo WhatsApp (o botão já abre a conversa com o e-mail dele).
2. Em **Mais → Clientes**, toque em **Registrar pagamento (+1 mês)** na conta dele. Ele toca em "Já paguei, verificar" e volta a usar.
3. Quem paga dentro da carência mantém o dia de vencimento original. Quem paga depois de bloqueado começa um mês novo a partir de hoje.

Outras ações na mesma lista: **+7 dias de teste**, **Bloquear** (pede um segundo toque para confirmar), **Desbloquear**, **Isentar** e **Voltar a cobrar**. Sua conta de administrador não pode ser bloqueada.

## Fase 2: confirmação automática do Pix

O banco já tem a função `pagamento_confirmado(email, meses)`, que só o `service_role` pode chamar. Para automatizar, crie uma função serverless (por exemplo no Netlify, junto de `netlify/functions`) que receba o aviso do Pix do provedor (Mercado Pago, Asaas, Efí etc.), confira a assinatura do aviso e chame essa função com a chave `service_role`. Essa chave nunca deve ir para o app nem para o repositório.

## Cuidados antes de cobrar de terceiros

- **Termos e privacidade (LGPD):** publique termos de uso e política de privacidade e coloque o link na tela de cadastro. Você passa a ser o responsável pelos dados dessas pessoas.
- **Custos:** a leitura de documentos por IA no servidor (`netlify/functions/claude.mjs`) é paga por você e usa um código de acesso único. Não passe esse código a clientes sem limitar o uso. A leitura local (OCR) é gratuita.
- **Imposto e nota fiscal:** receber mensalidade de várias pessoas costuma exigir CNPJ (por exemplo MEI) e emissão de nota. Confirme com um contador.
- **Suporte e cancelamento:** combine como o cliente cancela e se há reembolso. Pelo app ele já consegue baixar os dados e excluir a conta em **Mais → Ajustes**.
- **Limite do Supabase gratuito:** acompanhe o uso do banco conforme o número de clientes crescer.
- **Aparelhos que já tinham o app instalado** podem precisar abrir o app duas vezes para pegar a versão nova.
