# Segurança do Lança Fácil

Revisão feita em 06/12/2026.

## Já protegido
- **Dados por conta:** a tabela `dados` só deixa cada pessoa ver, gravar e apagar a própria linha (RLS). Tamanho máximo de 3 MB por conta.
- **Cobrança no banco:** as tabelas de assinatura não têm acesso direto; tudo passa por funções que conferem quem está chamando. Funções de administrador recusam quem não é administrador.
- **Chaves:** o app só usa a chave pública do Supabase. A chave `service_role` e a chave da Anthropic ficam fora do repositório.
- **Senha:** mínimo de 8 caracteres, confirmação de e-mail, troca de senha exige login recente.
- **Servidor de IA:** código de acesso comparado de forma segura, limite diário, origem permitida configurável.
- **Textos do usuário:** todo texto mostrado na tela passa por `esc()` (escape de HTML).

## Corrigido nesta revisão
1. **PDF malicioso (CVE-2024-4367):** o leitor de PDF (pdf.js 3.39) podia executar código de um PDF montado de propósito. Agora a leitura roda com `isEvalSupported: false`, a mitigação oficial.
2. **Política de segurança (CSP):** a lógica foi para `app.js` e a página só aceita script do próprio endereço. Se algum texto malicioso chegar à tela, o navegador não executa. Também bloqueia plugins, `<base>` e envio de formulários para fora.
3. **Dados de backup, importação ou nuvem:** ids viram texto seguro e datas, valores, tipos e dias de cartão são conferidos antes do uso.
4. **Clickjacking:** o app não abre dentro de moldura (iframe) de outro site.
5. **Servidor de IA:** o endereço precisa começar com `https://` (ou ser localhost), para o código de acesso não ir em texto aberto.
6. **Referrer:** o app não envia o endereço de origem ao abrir links.
7. **Banco:** a função `hoje_br` agora tem `search_path` fixo.

## Ainda recomendado
- **E-mail próprio (SMTP):** veja `EMAIL.md`. Sem isso, só 2 e-mails por hora.
- **Captcha no cadastro:** em Authentication, Attack Protection, ligue o Cloudflare Turnstile ou hCaptcha. Evita robôs criando contas de teste. Exige alterar o formulário de cadastro do app, e eu faço quando você quiser.
- **Senha vazada:** "Prevent use of leaked passwords" só existe no plano Pro do Supabase.
- **Backups do banco:** o plano grátis do Supabase não faz backup diário. Com clientes pagando, avalie o plano Pro.
- **Atualizar o leitor de PDF:** a versão 3.39 é antiga. Atualizar para a 4.x exige testar a leitura de documentos.
- **Fontes do Google:** o app carrega fontes de fonts.googleapis.com, o que informa o IP do cliente ao Google. Para evitar, baixe as fontes para a pasta `vendor` (não consegui baixar daqui).
- **Dados no aparelho:** no modo nuvem, uma cópia fica no armazenamento do navegador, sem criptografia, para funcionar sem internet. Em aparelho emprestado, saia da conta.
- **Termos de uso e política de privacidade (LGPD)** antes de cobrar de terceiros.
- Se usar servidor de IA em outro domínio que não seja HTTPS padrão, confira o campo `connect-src` da CSP em `index.html`.
