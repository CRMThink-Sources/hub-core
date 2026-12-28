---
category: config
audience: dev
summary: A instalação do app Genesys parou porque falta o endereço da aba no card.
---
# genesys.config.missing_placement_url

## Direção (dev)
- **Causa provável:** nem `FRONT_URL` nem `APP_URL` estão definidas no ambiente da API. As abas do card são montadas a partir delas (`/widgets/genesys` e `/widgets/genesys/whatsapp`). Sem ela não há `HANDLER` para o `placement.bind`, e o app instalaria sem aba nenhuma no card — estado que só apareceria depois, como "o Genesys não mostra nada".
- **Investigar:** Conferir a variável no ambiente da API que atendeu a instalação (o erro é por ambiente, não por portal: se um portal falha e outro não, são deploys diferentes). O valor é o endereço público do front, sem caminho.
- **Resolver:** Definir `APP_URL` (ou `FRONT_URL`, se front e API estão em hosts diferentes), subir a API e reinstalar o app no portal. A instalação é fail-fast: o portal não fica meio configurado, então basta reinstalar.
