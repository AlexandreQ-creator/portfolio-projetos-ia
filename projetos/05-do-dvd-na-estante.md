# O que um projeto "simples" me ensinou

Sou o filho mais velho de uma família de cinco.

Nunca tivemos grandes oportunidades de fazer coisas gigantes nos fins de semana, mas um prazer sempre nos foi permitido: buscar filmes na locadora do bairro e assistir a eles todos juntos.

Esse hábito criou em mim uma verdadeira paixão por contar histórias e conhecer novas.

Ao longo dos anos, minha família formou uma boa coleção de DVDs. Com a chegada do streaming, ela acabou parada na estante.

Entrei na área de dados e automação e continuei com a vontade de unir essa paixão a novas habilidades: redes, servidores, IA e automação.

Em setembro de 2026, comecei timidamente, com um antigo computador i3 da minha esposa. A ideia era guardar os backups dos aparelhos da família e dar nova vida aos DVDs.

Aconteceu de tudo: garimpo em lojas de usados, bazares e internet, erro no Windows, sistema que não ligava e a mudança para o Linux. Troquei a placa-mãe no caminho, e a BIOS da segunda chegou a se corromper, até a própria placa recuperá-la pela cópia de reserva.

Peças paradas ganharam função, como a placa de vídeo do antigo computador do meu sobrinho.

Pouco mais de dois meses depois, o servidor guarda nossos filmes e fotos, e estou criando um painel pensado para quem não tem conhecimento técnico.

O maior aprendizado foi saber onde a IA ajuda e onde um script simples resolve melhor. A IA pode sugerir, mas é a conferência que decide.

---

## Veja o painel funcionando

**[Abrir a demonstração do Painel DVD](https://alexandreq-creator.github.io/portfolio-projetos-ia/demo/painel-dvd/)**

É a tela do painel que estou criando, com filmes inventados. Os botões só simulam: nenhum disco é lido, copiado ou convertido, e o código que faz isso não está neste repositório. Recarregue a página para recomeçar.

## IA onde precisa, script onde basta

Para catalogar os DVDs, fotografo capa e contracapa. A primeira tentativa foi com IA (Gemini), e numa contracapa ela escreveu um formato de áudio diferente do impresso. Depois testei, em 14 discos, o que não usa IA:

| Método sem IA | Resultado nos 14 discos |
|---|---|
| Leitura do código de barras (registra a edição, não identifica o filme) | 9 |
| Leitura da duração impressa no verso (OCR) | 8 |
| Comparação da capa com o pôster do filme | 8, sem falso acerto |

Por isso, a IA propõe e a conferência decide.

## Tecnologias

Linux (Debian) · Jellyfin · Immich · Samba · Python · OCR (Tesseract) · comparação de imagens (OpenCV) · interface web em HTML, CSS e JavaScript · agentes de IA no desenvolvimento, com testes

Detalhes do servidor: [Servidor caseiro em Linux operado com agentes de IA](./04-servidor-caseiro-linux-ia.md).
