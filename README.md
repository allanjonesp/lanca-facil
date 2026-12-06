# Lança Fácil

App de celular para lançar receitas e despesas e ver o saldo do mês.

## Como usar
Abra o endereço do GitHub Pages no celular e escolha "Adicionar à tela inicial".

## Arquivos
- `index.html`: a página e o estilo, com a política de segurança (CSP)
- `app.js`: a lógica do app (fica separado para a CSP bloquear script injetado)
- `manifest.webmanifest`: nome, cores e ícones para instalar no celular
- `sw.js`: faz o app abrir sem internet
- `icons/`: ícones do app
- `vendor/supabase.js`, `supabase/dados.sql`: login e nuvem (veja `NUVEM.md`)
- `netlify/functions/claude.mjs`, `netlify.toml`, `package.json`: servidor do assistente Claude (veja `SERVIDOR.md`)

## Hoje
- Senha de acesso, dados criptografados no aparelho, backup em arquivo.
- Gráficos, orçamento, recorrentes, importação de CSV, voz, dicas.
- Conta e nuvem opcionais (Supabase): cópia criptografada, abre em outro aparelho. Veja `NUVEM.md`.
- Lançar por documento: PDF com texto é lido no próprio aparelho (pdf.js em `vendor/pdfjs`); fotos e PDFs escaneados são lidos por OCR local (tesseract.js em `vendor/ocr`, baixa ~5 MB na primeira vez). O servidor Claude (`SERVIDOR.md`) é opcional e lê melhor. Sempre abre o lançamento preenchido para conferir.
- Assistente Claude: pronto no código, depende do servidor (`SERVIDOR.md`).
- Cartão: a compra conta como despesa no mês da fatura (compra depois do fechamento vai para o mês seguinte), e o mês seguinte já mostra essas compras. Contas recorrentes marcadas como previsão aparecem nos próximos 3 meses.
- Avisos: conta que veio em 2 dos últimos 3 meses e ainda não foi lançada neste mês (a partir de 2 dias depois do dia habitual), com atalhos para lançar, repetir todo mês ou dispensar.
- Segurança e e-mail de cadastro: `SEGURANCA.md` e `EMAIL.md`.
- Cobrança mensal para outras pessoas (teste grátis, carência, bloqueio e painel de clientes): `supabase/assinaturas.sql` e `ASSINATURAS.md`. Só funciona no modo nuvem e só vale depois de rodar o SQL.

## Falta para vender
1. Cobrança do uso do Claude por usuário e limite por plano (login e dados na nuvem já existem, veja `NUVEM.md`).
2. Pagamento e assinatura (cobrança recorrente, teste grátis, cancelamento).
3. Política de privacidade e termos de uso, e cuidado com a LGPD (são dados financeiros).
4. Nome, marca e domínio próprios.
5. Suporte, avisos de erro e backup automático.
6. Opcional: publicar nas lojas de aplicativos.
