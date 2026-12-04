# Desempenho e contraste dos temas web

## O que custa caro no celular

| Técnica | Por quê | No lugar |
|---|---|---|
| Animar `top`, `width`, `background-position`, `box-shadow` | Repinta a camada a cada quadro | Animar só `transform` e `opacity` |
| `filter`, `mask`, `clip-path`, `mix-blend-mode` em algo que se move | Cada um abre uma passada extra fora da tela | Arte pronta em webp (`scripts/themes/bake-theme-art.mjs`) |
| `backdrop-filter` em barra fixa | Relê e desfoca o fundo a cada quadro da rolagem | Cor opaca quando o ponteiro é de toque |
| Animar `opacity` de um grupo de elementos distantes | O grupo vira várias camadas e precisa de uma passada própria | Cada elemento com a própria animação, sem grupo |
| Camada estática por cima de uma animada | Ganha uma camada de tela cheia só dela | Tudo que é estático em um só fundo, embaixo |
| SVG animado | É rasterizado na CPU a cada quadro | Imagem pronta movida por `transform` |
| `requestAnimationFrame` contínuo com `getBoundingClientRect` | Força layout e mantém a CPU acordada | Calcular a posição pelo tempo da animação |
| Curva contínua em movimento lento | Gera 60 quadros por segundo de diferença invisível | `steps()` em uma grade de 50 ms |

## Regras dos temas

- `ThemeScene` põe `data-scene="still"` no `<html>` e pausa todo o fundo durante a rolagem, 400 ms depois
  dela, abaixo de 1,2 tela, com a aba oculta, com movimento reduzido ou com economia de dados.
- Durações, atrasos e trechos de keyframe das cenas são múltiplos de 50 ms. O número de `steps()` é a duração
  do trecho dividida por 50 ms. Fora da grade, os elementos se revezam e o ganho some.
- Um cartão precisa de razão 1,1 ou mais contra o fundo do tema. Texto precisa de 4,5. Texto grande e ícone, de 3.
- Sem faixa colorida em um lado do cartão, texto em gradiente ou etiqueta em pílula.
- A superfície do cartão é `--surface-card`: cor chapada, opaca ou translúcida, e no máximo uma faixa de luz de 72 px.
  Gradiente no cartão inteiro dobrou o raster na rolagem. `--bg-2` é a cor opaca equivalente, usada no teste de contraste.
- Sombra preta atrás de cartão em fundo quase preto não aparece e custa raster: use só o contorno.
- Botão principal (`--button-*`), contorno do voto (`--choice-*`) e medalha (`--medal-*`) vêm do tema; o componente não muda.
- Resposta ao toque usa curva ease-out, sem mola.

| Tema | Fundo |
|---|---|
| Clube Neon, Deluxe, Retro Tech | Padrão estático discreto |
| Ilha Pacífica | Praia desfocada em um webp de 5 KB (`scripts/themes/bake-island-scene.mjs`) |
| Bosque Luminoso | Floresta estática e seis vaga-lumes azuis nas bordas |
| Fogueira Cósmica | Arte pronta; chamas, brasas e planetas movidos por `transform` e `opacity` |

## Medição

Página de teste com o CSS e a marcação das cenas, 393×851, densidade 2,75, CPU 4× mais lenta, Chromium sem placa
de vídeo. Os tempos só servem para comparar; nenhum celular foi medido. Cada célula é antes → depois.

| Tema | Camadas | Quadros em 4 s parado | Idem, abaixo da dobra | Quadros na rolagem | Passadas por quadro na rolagem | ms por quadro na rolagem | Pintura ao abrir (ms) | Raster na rolagem (ms) |
|---|---|---|---|---|---|---|---|---|
| Clube Neon | 8 → 8 | 0 → 0 | 0 → 0 | 180 → 180 | 3 → 1 | 4,66 → 1,34 | 9 → 15 | 12 → 13 |
| Deluxe | 8 → 8 | 0 → 0 | 0 → 0 | 180 → 180 | 3 → 1 | 4,17 → 1,36 | 7 → 6 | 51 → 58 |
| Retro Tech | 8 → 8 | 0 → 0 | 0 → 0 | 180 → 180 | 3 → 1 | 4,06 → 1,14 | 9 → 7 | 8 → 8 |
| Ilha Pacífica | 8 → 8 | 0 → 0 | 0 → 0 | 180 → 180 | 1 → 1 | 1,06 → 1,72 | 7 → 6 | 33 → 15 |
| Bosque Luminoso | 17 → 14 | 240 → 80 | 240 → 0 | 358 → 182 | 1 → 1 | 1 → 2,31 | 9 → 8 | 79 → 17 |
| Cósmica, fogueira | 28 → 23 | 240 → 80 | 240 → 0 | 360 → 183 | 5 → 1 | 3,77 → 1,61 | 9 → 12 | 78 → 17 |
| Cósmica, espaço | 22 → 14 | 240 → 80 | 239 → 0 | 360 → 182 | 4 → 1 | 5,83 → 3,63 | 9 → 5 | 81 → 17 |

Ilha e Bosque gastam mais por quadro na rolagem do que antes, porque o fundo agora é uma imagem de tela cheia. No
Bosque isso quase anula a redução de quadros durante a rolagem; o ganho está com a página parada.

### Superfícies, botões e medalhas da 2.2

Galeria com os componentes reais repetidos quatro vezes, mesmas condições, melhor de cinco rolagens de 180 quadros,
com outros processos na máquina. O tempo por quadro ficou dentro do ruído (1 a 2,5 ms antes e depois). O raster da
rolagem inteira subiu cerca de 0,03 ms por quadro. A maior parte é a faixa de luz dos cartões; sem ela, o raster da
Fogueira volta ao valor de antes.

| Tema | Raster na rolagem (ms) |
|---|---|
| Deluxe | 8 → 10 |
| Bosque Luminoso | 7 → 14 |
| Fogueira Cósmica | 8 → 13 |

## Conferir o contraste

`scripts/themes/contrast-audit.mts` abre as telas reais em cada tema e compara texto, ícones e cartões com os pixels
atrás deles. Ele só lê: bloqueia gravações no banco e nas rotas `/api`.

```sh
AUDIT_EMAIL=… AUDIT_PASSWORD=… npx tsx scripts/themes/contrast-audit.mts --url http://127.0.0.1:3103 --themes deluxe
```
