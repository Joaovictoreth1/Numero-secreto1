# Número Secreto — Observatório de intervalos

Jogo estático em português feito para explorar como palpites e pistas
eliminam candidatos. Não requer cadastro, servidor de aplicação ou CDNs.

## Rode localmente

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Abra <http://127.0.0.1:8080/>. O jogo usa JavaScript; o
[guia de busca](guia.html) também pode ser lido sem ele.

| Dificuldade | Segredo | Palpites | Pistas |
| --- | --- | ---: | ---: |
| Clássico | 1 a 10 | 4 | 1 |
| Órbita | 1 a 40 | 6 | 2 |
| Eclipse | 1 a 100 | 7 | 2 |

A tecla **Enter** envia o palpite. **↑/↓** percorrem os candidatos no campo
de palpite, sem controlar a página inteira. Palpite inválido, repetido ou
já descartado não reduz o orçamento. Pistas de paridade e metade do
intervalo são opcionais e não contam como palpites.

O jogo livre sorteia sem repetir dentro de um ciclo por dificuldade.
O desafio diário é determinístico por dia
**UTC** e dificuldade; não é um modo competitivo nem esconde a resposta
de quem inspeciona o computador. O diário e o jogo em andamento ficam no
`localStorage` do navegador. O diário preserva as 150 rodadas mais recentes
e permite rever as etapas com **←/→** e fechar com **Esc**. O JSON inclui
as rodadas completas, com segredos, para a restauração; o CSV registra
apenas as estatísticas do recorte e o cartão do desafio não inclui
palpites ou segredo. Sem acesso ao armazenamento, a sessão continua
funcionando na aba, mas não persiste após recarregar.

No laboratório você pode simular estratégias com todos os segredos do
alcance. O guia contém exercícios corrigidos no navegador e um caderno
de evidências que compara ações hipotéticas. O progresso do treino é
separado do diário e distingue soluções independentes de prática com
ajuda. Essas ferramentas não leem nem alteram a rodada em andamento.

## Testes e Lighthouse

Com Node 24, Python 3 e Chromium:

```sh
npm ci
npm run check
npm test
npx playwright install chromium
npm run test:e2e
```

O teste de navegador usa o prefixo `/Numero-secreto1/`, como no GitHub
Pages. O workflow `.github/workflows/game.yml` roda as mesmas verificações.
Lighthouse usa a emulação mobile por padrão. Com a página local aberta
e Chrome ou Chromium disponível:

```sh
npm run lighthouse -- http://127.0.0.1:8080/ --only-categories=performance,accessibility
npm run lighthouse -- http://127.0.0.1:8080/guia.html --only-categories=performance,accessibility
```

`index.html` e `guia.html` são páginas escritas à mão. Não há um build nem
HTML estático gerado. Os arquivos em `img/` são cópias e recursos históricos
do projeto original; não são dependências do jogo atual.
