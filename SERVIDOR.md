# Servidor do assistente Claude (passo a passo)

Este servidor é um pequeno programa no Netlify que guarda a sua chave secreta da Anthropic.
O app pede a análise ao servidor, e o servidor fala com o Claude. A chave nunca fica no GitHub nem no app.

**Nunca cole a chave em mensagens, no GitHub ou no código. Só no painel do Netlify.**

## 1. Conta e chave da Anthropic
1. Entre em console.anthropic.com e crie uma conta.
2. Em Billing, adicione um crédito pequeno para começar.
3. Em Settings > Limits, defina um **limite de gasto mensal** baixo. É a sua trava de segurança.
4. Em Settings > API keys, crie uma chave. Ela só aparece uma vez, então guarde em um gerenciador de senhas.

## 2. Netlify
1. Em app.netlify.com: Add new site > Import an existing project > GitHub > escolha `lanca-facil`.
2. Deixe o comando de build em branco e a pasta de publicação como `.`. Clique em Deploy.
3. Em Site configuration > Environment variables, crie (marque como secreto onde houver a opção):
   - `ANTHROPIC_API_KEY`: a chave do passo 1.
   - `ACCESS_CODE`: um código inventado por você, com 16 ou mais caracteres. Só você deve saber.
   - `ALLOWED_ORIGIN`: `https://allanjonesp.github.io,https://SEU-SITE.netlify.app` (troque pelo endereço real do site no Netlify).
   - `DAILY_LIMIT` (opcional): máximo de usos por dia. Se não colocar, são 30.
   - `MODEL_ANALISE` e `MODEL_NOTA` (opcionais): modelo usado. Um modelo menor custa menos.
4. Faça um novo deploy (Deploys > Trigger deploy) para as variáveis valerem.

## 3. No app
Ajustes > Assistente Claude: coloque o endereço do site do Netlify e o código de acesso (`ACCESS_CODE`). Toque em Salvar conexão.
Na aba Dicas aparece "Analisar meu mês com o Claude", e, na aba Lançar e na tela de novo lançamento, "Ler documento" (PDF ou foto de comprovante, boleto, nota ou fatura).

## O que sai do aparelho
- Análise: só o resumo mostrado na tela antes do envio (totais por categoria e por mês, sem descrição dos lançamentos).
- Documento: o PDF, a foto reduzida ou o texto, só depois de você tocar em "Ler com o Claude". Ele não é guardado no app. Sem o servidor, "Ler neste aparelho" lê PDFs, fotos e PDFs escaneados sem enviar nada para fora (leitura mais simples).

## Proteções do servidor
- Só aceita pedidos de quem tem o código de acesso e vem do endereço permitido.
- Limite diário de usos e limite de tamanho dos pedidos.
- A trava final é o limite de gasto mensal da Anthropic.

## Para vender no futuro
O código único de acesso serve para uso pessoal. Para clientes será preciso login por pessoa, contagem de usos por pessoa e limite por plano, no servidor.
