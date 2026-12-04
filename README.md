# Lança Fácil

App de celular para lançar receitas e despesas e ver o saldo do mês.

## Como usar
Abra o endereço do GitHub Pages no celular e escolha "Adicionar à tela inicial".

## Arquivos
- `index.html`: o app inteiro (tela e lógica)
- `manifest.webmanifest`: nome, cores e ícones para instalar no celular
- `sw.js`: faz o app abrir sem internet
- `icons/`: ícones do app
- `netlify/functions/claude.mjs`, `netlify.toml`, `package.json`: servidor do assistente Claude (veja `SERVIDOR.md`)

## Hoje
- Senha de acesso, dados criptografados no aparelho, backup em arquivo.
- Gráficos, orçamento, recorrentes, importação de CSV, voz, dicas.
- Assistente Claude e foto de nota: prontos no código, dependem do servidor (`SERVIDOR.md`).

## Falta para vender
1. Conta de usuário (login), dados guardados em servidor e cobrança do uso do Claude por usuário, para não perder ao trocar de celular.
2. Pagamento e assinatura (cobrança recorrente, teste grátis, cancelamento).
3. Política de privacidade e termos de uso, e cuidado com a LGPD (são dados financeiros).
4. Nome, marca e domínio próprios.
5. Suporte, avisos de erro e backup automático.
6. Opcional: publicar nas lojas de aplicativos.
