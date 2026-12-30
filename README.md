# Consultório

App da Central do Consultório (versão para navegador/celular). Este repositório guarda só o código do app: nenhum dado de paciente fica aqui. Os dados ficam no aparelho, criptografados com a senha.

## App do paciente (`/paciente/`)

App que o paciente instala na tela inicial (gf. nutri): dieta com opções e trocas, evolução, lista de compras, anotações para o nutricionista e lembretes. Entra com celular + data de nascimento; tudo chega criptografado do Firebase (plano Spark, grátis). Plano congelado na Central = acesso bloqueado na hora.

`notificacoes/` + `.github/workflows/lembretes.yml`: lembretes que o paciente escolhe em Ajustes › Lembretes: refeições (nos horários da dieta), água (2 em 2 h, 8h–20h), plano perto de vencer, consulta (2 dias antes, na véspera para quem não confirmou e no dia) e pergunta de quarta às 18h, enviados pelo GitHub Actions. Precisa do secret `FIREBASE_SECRET`.
