# Correção do atualizador de resultados — 31/12/2026

Base: main `9265282afa80cf4da3358f2b8390e22e9aa06493`, código Android 5.1.1 (55). Release publicada mais recente: 5.1.0. Esta mudança é exclusivamente na manutenção dos dados/CI; não altera o aplicativo instalado nem reutiliza uma versão para um APK novo.

## Diagnóstico

No run 52927153311, a CAIXA retornou HTTP 403. Sete modalidades obtiveram um concurso novo via espelho, mas a Dupla Sena retornou do espelho 12 dezenas sem separação reconhecida. O guarda detectou atraso e saiu com código 2 antes do commit. O workflow não publicou nenhum dos resultados. O último commit de dados da main era de 23/11/2026.

## Alterações

- A busca por concurso exato e a reposição de lacunas preferem CAIXA, depois o espelho Guidi e o endereço antigo já utilizados pelo próprio LotoLab. Somente um resultado cujo número corresponde ao pedido é aceito.
- Validação do número do concurso, data, cardinalidade, unicidade e faixa das dezenas antes de inserir registros. Preservação da origem oficial ou de espelho. Um acervo ilegível não é uma base vazia.
- Se uma modalidade falhar ou ficar atrasada, a rotina conserva a base indisponível, segue para as validações existentes, publica somente o avanço válido e por último sinaliza alerta vermelho. Código 1 (falha total/fatal) ou qualquer código inesperado impede a publicação.
- O segundo sorteio da Dupla Sena continua separado. Uma lista de 12 dezenas sem atribuição explícita não será dividida por suposição.
- A reposição continua limitada por execução. Nenhum resultado histórico foi fabricado ou regravado nesta branch.

## Verificação local

`node --test ferramentas/testar-fontes-resultados.mjs`: 12 cenários com fontes simuladas, incluindo falha total, sete modalidades avançando, base ilegível, número divergente, formatos inválidos e tratamento do código de saída pelo workflow.

`node --test ferramentas/testar-complementos.mjs`: 10 cenários existentes aprovados.

A rede real e a CI completa precisam ser verificadas pelo GitHub. Não houve publicação, alteração da chave permanente, versão Android, geração de jogos, protocolos, jogos salvos ou backups. Dados de espelhos não equivalem a uma confirmação oficial.
