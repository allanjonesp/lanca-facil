# E-mail de cadastro (Supabase)

## O problema
O Supabase novo vem com envio de e-mail embutido, limitado a **2 e-mails por hora para o projeto todo**. Como o cadastro exige confirmação por e-mail (e a recuperação de senha também), só duas pessoas por hora conseguem se cadastrar ou recuperar a senha. Para vender o app, é preciso um serviço de envio próprio (SMTP).

## O que já está certo no projeto (conferido em 06/12/2026)
- Confirmação de e-mail ligada, login anônimo desligado, senha mínima de 8 caracteres.
- Endereço do app na lista de redirecionamento: `https://allanjonesp.github.io/lanca-facil/`.

## Passo a passo
1. Escolha um serviço de envio. Opções com plano grátis: Resend (100 e-mails por dia, precisa de um domínio seu), Brevo (300 por dia, aceita verificar só um e-mail remetente) ou o SMTP de um e-mail seu com domínio próprio. Evite remetente @gmail.com: muitos provedores mandam para o spam.
2. No serviço, verifique o remetente ou o domínio (ele pede para colocar alguns registros no seu provedor de domínio) e gere as credenciais SMTP.
3. No Supabase: Authentication, Emails, **SMTP Settings**. Ligue "Enable custom SMTP" e preencha remetente, nome (Lança Fácil), servidor, porta, usuário e senha do serviço. Salve.
4. Em Authentication, **Rate Limits**, suba "emails/h" para um valor compatível com o plano (por exemplo 30).
5. Em Authentication, Emails, **Templates**, cole os textos abaixo (só dá para editar depois de ligar o SMTP).
6. Teste: crie uma conta com outro e-mail, confirme, e use "Esqueci a senha".

## Textos em português

**Confirmar cadastro**
- Assunto: `Confirme seu e-mail no Lança Fácil`
- Corpo:
```html
<h2>Bem-vindo ao Lança Fácil</h2>
<p>Confirme seu e-mail para começar o seu teste grátis:</p>
<p><a href="{{ .ConfirmationURL }}">Confirmar meu e-mail</a></p>
<p>Se você não criou uma conta, pode ignorar esta mensagem.</p>
```

**Recuperar senha**
- Assunto: `Crie uma nova senha no Lança Fácil`
- Corpo:
```html
<h2>Nova senha</h2>
<p>Recebemos um pedido para criar uma nova senha:</p>
<p><a href="{{ .ConfirmationURL }}">Criar nova senha</a></p>
<p>Se não foi você, ignore esta mensagem. Sua senha atual continua valendo.</p>
```

**Senha alterada** (em Security)
- Assunto: `Sua senha do Lança Fácil foi alterada`
- Corpo:
```html
<p>A senha da sua conta {{ .Email }} foi alterada. Se não foi você, recupere o acesso agora pelo "Esqueci a senha" e fale com a gente.</p>
```
