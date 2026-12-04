# Entrar com e-mail e senha (Supabase): passo a passo

Com isso o app passa a ter conta por e-mail e senha, recuperação de senha por e-mail e dados guardados na nuvem.
Cada pessoa só vê os próprios dados, por regra do banco de dados.

**Você só passa para a Claude duas coisas: o endereço do projeto e a chave pública. Nunca a chave secreta (`service_role`) nem a senha do banco.**

## 1. Criar o projeto
1. Entre em supabase.com e crie uma conta (pode ser com o GitHub).
2. New project: dê um nome (ex.: `lanca-facil`), escolha a região **South America (São Paulo)** e crie uma senha do banco. Guarde a senha do banco em um gerenciador de senhas. O plano gratuito serve para começar. Projetos gratuitos podem ser pausados se ficarem um tempo sem uso, e é possível reativar no painel.

## 2. Criar a tabela e as regras
1. No menu, abra **SQL Editor** e clique em New query.
2. Cole o conteúdo do arquivo `supabase/schema.sql` e clique em Run. Deve aparecer "Success".
Isso cria a tabela `dados` e as regras que deixam cada pessoa ler e alterar somente a própria linha.

## 3. Configurar o login
1. **Authentication > Providers > Email:** deixe ligado, com "Confirm email" ligado (recomendado).
2. **Authentication > URL Configuration:**
   - Site URL: `https://allanjonesp.github.io/lanca-facil/`
   - Redirect URLs: adicione o mesmo endereço, `https://allanjonesp.github.io/lanca-facil/`
   Sem isso, o link de confirmação e de recuperação de senha não volta para o app.
3. (Opcional) **Authentication > Email Templates:** traduza as mensagens para português.

## 4. Pegar o endereço e a chave pública
Em **Project Settings > API** (ou "API Keys"):
- **Project URL**, algo como `https://xxxx.supabase.co`
- A chave **anon** ou **publishable**. Essa pode ir para o app, foi feita para isso. As regras do passo 2 é que protegem os dados.
- **Não envie** a `service_role` nem a secret key.

Envie para a Claude o Project URL e a chave pública. Ela coloca no arquivo `config.js` e publica.

## E-mail de confirmação e recuperação
O serviço de e-mail padrão do Supabase serve para testes: tem limite baixo de envios por hora e, pelas regras atuais, só entrega para os e-mails dos membros da sua equipe no projeto (confira na documentação). Para você usar, funciona. Para clientes, será preciso ligar um serviço de e-mail próprio (SMTP) em Authentication > SMTP Settings.

## Primeiro acesso
Ao entrar pela primeira vez com a conta, se houver dados antigos neste aparelho, o app oferece enviar para a conta (pede a senha antiga, se ela existia). Depois, o PIN opcional de bloqueio de tela fica em Ajustes.

## Limites desta primeira versão
- Todos os lançamentos ficam em um único registro por pessoa, com controle de versão. Funciona bem para uso pessoal. Para muitos clientes e histórico grande, vale separar em tabelas.
- Se duas pessoas ou dois aparelhos alterarem ao mesmo tempo, o app junta as mudanças. Uma exclusão feita em um aparelho é lembrada e aplicada no outro.
- Quem administra o projeto no Supabase tem acesso técnico aos dados. Para vender, será preciso política de privacidade e termos de uso.
