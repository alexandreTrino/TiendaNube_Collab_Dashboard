# Paradise Collab Dashboard

🇺🇸 [Read in English](README.md)

Um painel de vendas privado para as marcas que vendem dentro da loja Paradise MX. O dono de cada marca entra com o próprio login e vê, em gráficos e tabelas, como estão vendendo os **produtos dele**, sem precisar pedir relatório à Paradise e sem ver os números de ninguém mais.

![Tela Resumen com dados de demonstração](docs/img/resumen.png)

*As capturas deste arquivo usam dados inventados.*

**Conteúdo:** [O que é o projeto](#o-que-é-o-projeto) · [O que a marca vê](#o-que-a-marca-vê) · [Privacidade](#privacidade-regra-principal) · [Infraestrutura](#infraestrutura) · [Instalação](#instalação) · [Configurações (.env)](#configurações-env) · [Atualizar, backup e logs](#atualizar-backup-e-logs) · [Problemas comuns](#problemas-comuns) · [Rodar localmente](#rodar-localmente-com-dados-de-demonstração) · [Estrutura do código](#estrutura-do-código)

## O que é o projeto

**O contexto.** A Paradise MX é uma marca mexicana de cosméticos veganos com loja própria na [Tienda Nube](https://www.tiendanube.com/mx). Ela também cuida da operação de marcas parceiras: etiqueta, anuncia, vende e envia os produtos delas dentro da mesma loja.

**O problema.** Todas essas vendas caem em um único painel da Tienda Nube. Dar acesso a uma marca parceira mostraria a ela as vendas de todas as outras e os dados pessoais de todos os clientes. A alternativa era montar relatórios à mão.

**A solução.** Este dashboard lê produtos e pedidos da Tienda Nube, descobre a que marca cada produto pertence e mostra a cada uma só a parte dela. A conta da Tienda Nube continua só com a Paradise.

| Quem | O que faz aqui |
|---|---|
| **Dono da marca** (role `brand`) | Acompanha vendas, produtos, estoque, meta e, se a Paradise permitir, clientes. Vê só a própria marca. |
| **Equipe Paradise** (role `admin`) | Cadastra marcas e usuários, decide o que cada marca pode ver, alterna entre marcas e confere a sincronização. |
| **n8n** (sem login, usa uma chave) | Toda segunda pede os números da semana e manda por e-mail a cada marca. |

**Como funciona, da venda ao gráfico:**

1. Alguém compra na loja Paradise MX. O pedido nasce na Tienda Nube, como sempre.
2. A cada 15 minutos o dashboard pergunta à API da Tienda Nube quais produtos e pedidos mudaram.
3. Cada linha do pedido vai para uma marca pelo campo **Marca** do produto. Os dados pessoais que ninguém tem permissão de ver são descartados antes de salvar.
4. O dono da marca abre o painel, escolhe período e filtros, e os números são calculados no servidor, sempre limitados à marca dele.
5. Toda segunda às 9h o n8n envia o resumo da semana por e-mail.

**O que ele não é.** Não vende, não cobra e não altera nada na loja: o acesso à Tienda Nube é só de leitura. Não substitui o painel da Tienda Nube, e a "liquidación estimada" é uma referência para a marca, não um documento contábil.

A interface para as marcas está em **espanhol (México)**. Esta é a versão em português da documentação.

## O que a marca vê

| Tela | Conteúdo |
|---|---|
| **Resumen** | Frase-resumo do período, venta neta e venta bruta com comparação contra o período anterior, gráfico diário/semanal/mensal (venda, unidades ou pedidos, em linha ou em barras) com a linha do período anterior, visão de gastos opcional (veja [abaixo](#visão-de-gastos)), KPIs (pedidos, unidades, ticket médio, unidades por pedido, descontos, produtos vendidos), leituras automáticas ("Gua sha acelera +35%", "sábado é seu melhor dia", alertas de estoque), meta do mês com projeção de fechamento, liquidação estimada (venda − comissão Paradise, opcional por marca), status dos pedidos, top produtos, estados do México e mapa de calor dia × hora. |
| **Productos** | Ranking com venda líquida, participação nas vendas da marca, unidades, variação vs. período anterior e estoque. Busca e ordenação. |
| **Detalle de producto** | KPIs (venda líquida, unidades, pedidos, preço médio pago), evolução, variantes (vendas e estoque), estados que mais compram, produtos da mesma marca comprados juntos e cobertura de estoque em dias. |
| **Ventas** | Lista de pedidos que tiveram produtos da marca: nº do pedido, data, itens da marca (SKU, qtd, preço, desconto rateado, neto), cupom, cidade/estado e status. Exportação CSV. |
| **Clientes** (*opcional, desligado por padrão*) | Clientes novos por período (primeira compra da marca) contra os que voltaram, novos em toda a loja, taxa de recompra, dias até a 2ª compra, insights automáticos ("5 clientes estão no momento de recomprar"), segmentos (fãs, recorrentes, primeira compra, em risco, inativos), produto de entrada, de onde vêm os novos, quanto da venda vem dos melhores clientes e coortes mensais. Filtros por período, estado, produto e grupo, lista com busca, exportação CSV e ficha de cada cliente. |
| **Inventario** | Estoque por variante, ritmo de venda de 30 dias, dias de cobertura e alertas (agotado / stock bajo). |
| **Perfil** | Dados da marca (desde quando está na Paradise, primeira venda, contato, meta, comissão se habilitada) e troca de senha. |

Filtros globais: período (7/30/90 dias, este mês, mês passado, este ano, 12 meses, personalizado), status (pagas, pendentes, canceladas, todas) e estado de envio.

**Admin Paradise** (role `admin`): troca de marca na barra lateral, cadastro de marcas (ligadas pelo campo *Marca* do produto na Tienda Nube), nível de acesso a clientes por marca, se a marca vê os gastos, tarifas da plataforma e dos meios de pagamento, destinatários do relatório semanal por marca, usuários com senha temporária, e tela de sincronização (status, sincronizar agora; webhooks só com a Opção B).

![Tela Clientes com dados de demonstração](docs/img/clientes.png)

### Visão de gastos

O botão **Ventas / Gastos** do cartão principal do Resumen mostra para onde foi a venda bruta do período: quanto cada tipo de gasto levou e quanto sobrou, em lista (**Por tipo**) ou ao longo do tempo (**Por fecha**). O admin sempre vê. A marca só vê se a opção *La marca ve los gastos del período* estiver marcada em *Admin › Marcas* (**desligada por padrão**).

| Tipo | De onde vem o número |
|---|---|
| **Descontos e promoções** | Tienda Nube: cupons, promoções e descontos por forma de pagamento de cada pedido. O preço promocional do produto não conta como desconto. |
| **Frete pago pela loja** | Tienda Nube: o que o envio custou para a loja menos o que o cliente pagou. Pedidos sem custo informado são contados e aparecem como dado faltante, ou são estimados com uma média que você digita. |
| **Custo da Tienda Nube** | Calculado: total do pedido × a tarifa cadastrada. A Tienda Nube não cobra esse custo nas vendas com Pago Nube nem nos pedidos digitados à mão no admin dela. |
| **Comissão do meio de pagamento** | Calculado: (total do pedido × tarifa + valor fixo) + IVA. O custo extra dos meses sem juros não está incluído. |

A API não entrega as comissões cobradas em cada pedido, por isso elas são calculadas com as tarifas de **Admin › Gastos y comisiones**. Um meio de pagamento sem tarifa nunca conta como zero: a tela diz qual está faltando.

![Visão de gastos com dados de demonstração](docs/img/gastos.png)

## Privacidade (regra principal)

- A sincronização é uma **lista branca** (`backend/src/tiendanube/sanitize.ts`): do pedido só se guardam número, datas, status, valores, cupom, meio de pagamento (provedor, tipo e parcelas, nunca o cartão), **estado e cidade** de envio e as linhas de produto. Endereço, documento, notas e IP do cliente são sempre descartados antes de chegar ao banco. Há testes automáticos garantindo isso.
- **O que cada marca vê sobre os clientes é decidido marca por marca**, em *Admin › Marcas › Clientes de la marca*. São dois níveis de acesso, os dois **desligados por padrão**:
  - **Nível 1, insights sem dados pessoais**: abre a tela *Clientes* com métricas, segmentos e sugestões. Não identifica ninguém: cada cliente aparece com um código, diferente em cada marca, para que duas marcas não consigam cruzar as listas.
  - **Nível 2, acesso completo**: inclui o nível 1 e também mostra nome, e-mail e telefone de quem pagou um pedido com produtos daquela marca, em *Clientes*, em *Ventas* e nos arquivos CSV. O endereço nunca é mostrado.
- Nome, e-mail e telefone são guardados **somente** para clientes de marcas com acesso completo. Ao desligar, eles são apagados do banco na hora (um cliente que também é de outra marca com acesso completo continua para ela). Para os demais, o pedido guarda só um código irreversível (HMAC com `JWT_SECRET`), usado para saber que dois pedidos são da mesma pessoa.
- Antes de dar acesso completo, confira se o aviso de privacidade da loja cobre o compartilhamento com a marca. No México, a transferência a terceiros segue os artigos 35 e 36 da [LFPDPPP](https://www.diputados.gob.mx/LeyesBiblio/pdf/LFPDPPP.pdf).
- Todas as consultas do dashboard filtram `brand_id` pelo usuário logado no servidor. Um usuário de marca que tente passar `?brandId=` de outra marca é ignorado (teste automático).
- A marca vê apenas as **linhas dos seus produtos**: nunca o total do pedido nem produtos de outras marcas (o "compram junto" só mostra produtos da mesma marca).

## Regras de negócio

- **Venta bruta** = preço × quantidade, antes do desconto do pedido e **sem frete**. O preço é o que ficou registrado no pedido.
- **Venta neta** = preço × quantidade − desconto do pedido rateado proporcionalmente entre as linhas, **sem frete**.
- **Venta pagada** = pedido não cancelado com pagamento `paid`, `partially_paid` ou `partially_refunded`.
- Os **gastos** contam só pedidos pagos, seja qual for o filtro de status. Quando um pedido mistura marcas, o frete e as comissões são divididos pelo valor dos produtos de cada uma. **O que sobra** = venta bruta − descontos − frete − custo da Tienda Nube − comissão do meio de pagamento; não desconta o custo dos produtos, a publicidade nem a comissão da Paradise.
- Datas no fuso **America/Mexico_City**, pela data de conclusão do checkout (igual ao painel da Tienda Nube).
- A marca de cada produto vem do campo **Marca** do produto na Tienda Nube (hoje: "Paradise" e "We Flow"). Se um produto mudar de marca, o histórico é reatribuído.
- **Cliente** = quem tem um pedido pago com produtos da marca, reconhecido pelo e-mail, depois pelo telefone, depois pelo id de cliente da Tienda Nube. **Novo** = a primeira compra da marca cai no período; **voltou** = já tinha comprado antes.
- Segmentos: última compra há até 90 dias = primeira compra, recorrente (2 pedidos) ou fã (3 ou mais); de 91 a 180 dias = em risco; mais de 180 = inativo. "No momento de recomprar" usa o tempo mediano da própria marca até a 2ª compra e precisa de pelo menos 5 casos.
- Trocar o `JWT_SECRET` muda os códigos dos clientes: o app percebe e recarrega o histórico de pedidos sozinho na próxima sincronização.
- Estoque: alerta "bajo" quando ≤ limite da marca (padrão 5) ou quando dura menos de 14 dias no ritmo atual.

## Infraestrutura

Tudo roda em **uma VPS da Hostinger**, com Docker, ao lado do n8n que a Paradise já usa. Não precisa de nenhum serviço pago além da VPS, do domínio e de uma caixa de e-mail.

```mermaid
flowchart LR
  B["Dono da marca<br/>(navegador)"] -- "HTTPS 443" --> P
  TN["API da Tienda Nube"]
  M["Caixa de e-mail SMTP"]
  subgraph VPS["VPS Hostinger (Docker)"]
    P["Proxy HTTPS<br/>Traefik ou Caddy"] --> A["app<br/>Node 22: API + telas"]
    A --> D[("db<br/>PostgreSQL 16")]
    N["n8n"] -- "segunda, 9h" --> P
  end
  A -- "a cada 15 min, só leitura" --> TN
  N -- "e-mail semanal" --> M
```

### O que cada peça faz

| Peça | Onde roda | Para que serve |
|---|---|---|
| **app** | VPS, contêiner do `Dockerfile` deste repositório | Node 22 + Express 5. Entrega as telas (React) e a API no mesmo contêiner e faz a sincronização com a Tienda Nube. |
| **db** | VPS, contêiner `postgres:16-alpine` | Guarda produtos, pedidos, marcas e usuários no volume Docker `dbdata`. Não tem porta aberta para a internet nem para o host. |
| **Proxy HTTPS** | VPS | Recebe as portas 80 e 443, emite e renova o certificado Let's Encrypt e encaminha para o app. É o **Traefik** que já atende o n8n ou, em uma VPS sem proxy, o **Caddy** incluído aqui. |
| **n8n** | VPS, projeto próprio | Envia o e-mail semanal. Opcional: o dashboard funciona sem ele. |
| **Tienda Nube** | Externo | Origem dos produtos e pedidos. |
| **Cloudflare** | Externo | DNS do domínio: aponta `dashboard.paradisemx.shop` para a VPS. |
| **GitHub** | Externo | Guarda este código. A VPS baixa com `git pull`. |
| **Caixa de e-mail SMTP** | Externo | Envia o relatório semanal (Google Workspace, Hostinger ou outra). |

A hospedagem compartilhada **não** é usada: o dashboard precisa de Docker, PostgreSQL e um processo sempre ligado, e é para isso que serve a VPS.

### O que a VPS precisa ter

| | Mínimo | Por quê |
|---|---|---|
| **Sistema** | Linux com SSH e acesso root (Ubuntu ou Debian recomendados) | Os comandos deste guia usam `apt-get`, `cron` e `nano`. |
| **Programas** | Docker com o plugin `docker compose`, e `git` | Node e PostgreSQL não precisam ser instalados: vêm nos contêineres. |
| **Memória** | Cerca de 2 GB livres, contando o swap, **durante a montagem** | A primeira montagem é o momento mais pesado. Se faltar memória, crie swap (veja [Problemas comuns](#problemas-comuns)). |
| **Disco** | 10 GB livres recomendados | Imagens (cerca de 1 GB), cache da montagem, banco e backups. |
| **Portas** | 80 e 443 abertas para a internet | Certificado e acesso. A porta 3000 só escuta em `127.0.0.1`. |

### Rede e segurança

- A única entrada pública é o proxy HTTPS. O banco só é acessível pelo app, dentro da rede do Docker.
- Com Traefik, o app fica em duas redes: a própria (para falar com o banco) e a do Traefik (para receber visitas).
- Login com cookie httpOnly assinado com `JWT_SECRET`, senhas guardadas com bcrypt, 10 tentativas de login a cada 15 minutos, cabeçalhos de segurança (Helmet/CSP) e proteção CSRF (alterações só com JSON).
- `/api/internal/*`, usado pelo n8n, só responde com a `INTERNAL_API_KEY`.
- Os segredos ficam só no arquivo `.env` da VPS. Este repositório é público e **nunca** deve conter esse arquivo, tokens ou dados reais de clientes.

### Como os dados chegam

- **Primeira carga:** 15 segundos depois de subir, o app traz o histórico desde `TN_BACKFILL_FROM`, mês a mês.
- **Depois disso:** a cada `SYNC_INTERVAL_MINUTES` ele pede só o que mudou.
- **Tempo real (opcional):** com um app do Portal de Socios, a Tienda Nube também envia webhooks `order/*` e `product/*` com assinatura verificada. Veja a [Opção B](#opção-b-app-do-portal-de-socios-tempo-real).
- Se o banco se perder, produtos e pedidos voltam da Tienda Nube. Marcas, usuários, metas e permissões não: para isso existe o [backup](#atualizar-backup-e-logs).

## Instalação

Reserve cerca de uma hora. Você precisa de acesso à VPS (hPanel da Hostinger), ao DNS do domínio (Cloudflare), ao admin da Tienda Nube e, para o e-mail semanal, ao n8n e a uma caixa de e-mail com SMTP.

Os exemplos usam o domínio real, `dashboard.paradisemx.shop`. Para outro, troque no registro DNS e no `.env`. Crie um snapshot da VPS no hPanel antes de começar, para poder voltar atrás.

### 1. Apontar o subdomínio para a VPS

Na Cloudflare, abra o domínio e vá em **DNS › Records › Add record**:

| Type | Name | IPv4 address | Proxy status | TTL |
|---|---|---|---|---|
| A | `dashboard` | o IP da VPS (hPanel › VPS › Visão geral) | **DNS only** (nuvem cinza) | Auto |

A nuvem precisa ficar cinza porque o certificado é emitido na própria VPS. Confira no seu computador se a resposta é o IP da VPS:

```bash
nslookup dashboard.paradisemx.shop 1.1.1.1
```

### 2. Preparar a VPS

Entre por SSH (`ssh root@IP_DA_VPS`) ou pelo terminal do navegador do hPanel e confira o Docker, a memória e o que já está rodando:

```bash
docker --version && docker compose version
free -h
docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Ports}}'
```

- Se faltar o Docker: `curl -fsSL https://get.docker.com | sh`. Se faltar o git: `apt-get update && apt-get install -y git`.
- Se a lista mostrar um contêiner com **traefik** no nome ou na imagem, você vai usar o caminho A no passo 5. Se nada usar as portas 80 e 443, o caminho B.

### 3. Baixar o código

```bash
git clone https://github.com/alexandreTrino/TiendaNube_Collab_Dashboard.git /opt/collab-dashboard
cd /opt/collab-dashboard
```

### 4. Conectar a Tienda Nube e preencher o `.env`

Crie o arquivo e gere os três segredos de uma vez:

```bash
cp .env.example .env
sed -i "s/^JWT_SECRET=$/JWT_SECRET=$(openssl rand -hex 32)/; s/^POSTGRES_PASSWORD=$/POSTGRES_PASSWORD=$(openssl rand -hex 32)/; s/^INTERNAL_API_KEY=$/INTERNAL_API_KEY=$(openssl rand -hex 32)/" .env
chmod 600 .env
```

#### Opção A (recomendada): aplicação a medida

1. No admin da Tienda Nube, abra **Aplicaciones a medida › Crear aplicación a medida** ([ajuda da Tienda Nube](https://ayuda.tiendanube.com/es_ES/aplicaciones-a-medida/como-crear-una-aplicacion-a-medida-y-acceder-al-token-en-mi-tiendanube)).
2. Em *Identificación*, escreva "Paradise Collab Dashboard".
3. Em *Perfiles de acceso*, não use *Acceso total*. Marque só leitura de **Productos** e de **Pedidos/Órdenes**. A leitura de **Clientes** é opcional: traz se cada cliente aceita promoções e ajuda a identificar os clientes caso os pedidos cheguem sem dados de contato.
4. Salve, clique no token, em **Revelar** e copie. Ele só aparece inteiro uma vez: se perder, revogue e crie outro.
5. Abra o arquivo com `nano .env` e preencha `TN_STORE_ID` e `TN_ACCESS_TOKEN`, sem espaços nem aspas (salve com Ctrl+O e Enter, saia com Ctrl+X).

Para conferir o ID da loja e o token antes de seguir (a resposta deve trazer o nome da loja):

```bash
curl -s -H "Authentication: bearer SEU_TOKEN" -H "User-Agent: Paradise Collab Dashboard" \
  https://api.tiendanube.com/2025-03/ID_DA_LOJA/store | head -c 300
```

Esta opção não tem webhooks: as vendas novas aparecem na próxima sincronização, em até 15 minutos.

#### Opção B: app do Portal de Socios (tempo real)

1. No **Portal de Socios da Tienda Nube**, crie um app com **Pedidos: leitura** e **Produtos: leitura** (**Clientes: leitura** é opcional, como na Opção A) e a URL de redirecionamento `https://dashboard.paradisemx.shop/api/tiendanube/callback`.
2. Coloque `TN_CLIENT_ID` e `TN_CLIENT_SECRET` no `.env` e deixe `TN_STORE_ID` e `TN_ACCESS_TOKEN` vazios.
3. Depois do passo 6, vá em **Admin › Sincronización › Conectar Tienda Nube** e autorize. O token fica salvo, os webhooks são registrados e começa a carga do histórico.

### 5. Escolher o proxy HTTPS e subir

**Caminho A: a VPS já tem Traefik** (o normal com o n8n da Hostinger). Descubra que rede e que certificado o n8n usa, trocando `N8N` e `TRAEFIK` pelos nomes dos contêineres do passo 2:

```bash
docker inspect N8N --format '{{range $k,$v := .Config.Labels}}{{println $k "=" $v}}{{end}}' | grep -E 'certresolver|entrypoints'
docker inspect N8N --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}'
docker inspect TRAEFIK --format '{{range $k,$v := .NetworkSettings.Networks}}{{println $k}}{{end}}'
```

Coloque os valores no `.env`. A rede é a que aparece nas duas listas. Se o Traefik mostrar só `host`, use a rede do n8n.

| Variável | Modelo antigo de n8n da Hostinger | Projeto Traefik do Docker Manager |
|---|---|---|
| `TRAEFIK_NETWORK` | `root_default` | `traefik-proxy`, ou a rede do n8n |
| `TRAEFIK_CERTRESOLVER` | `mytlschallenge` | `letsencrypt` |
| `TRAEFIK_ENTRYPOINT` | `websecure` | `websecure` |

Depois ative a linha do Traefik, que vem comentada com um `#`:

```bash
sed -i 's/^# *COMPOSE_FILE=/COMPOSE_FILE=/' .env
grep '^COMPOSE_FILE' .env
```

**Caminho B: a VPS não tem proxy.** Ative o Caddy, que usa as portas 80 e 443 e emite o certificado sozinho:

```bash
sed -i 's/^# *COMPOSE_PROFILES=/COMPOSE_PROFILES=/' .env
```

**Subir (os dois caminhos).** A primeira montagem leva alguns minutos, e o certificado mais um a três:

```bash
docker compose up -d --build
docker compose ps
curl -s https://dashboard.paradisemx.shop/api/health
```

`app` e `db` devem aparecer como *healthy* (o app leva uns 30 segundos), e o último comando deve responder `{"ok":true}`. As tabelas do banco são criadas sozinhas.

### 6. Criar o primeiro admin

A senha precisa de pelo menos 10 caracteres, com letras e números. Mantenha as aspas simples:

```bash
docker compose exec app node backend/dist/scripts/create-admin.js voce@seudominio.com "Seu Nome" 'SuaSenhaForte1'
```

Entre em `https://dashboard.paradisemx.shop` e abra **Admin › Sincronización**. A loja deve aparecer conectada e as contagens de produtos e pedidos devem subir. Se nada aparecer em cinco minutos, use **Recargar todo el histórico** e olhe o log.

Compare um mês fechado com o painel da Tienda Nube: a venta neta daqui desconta os cupons e não inclui o frete, então pode ficar um pouco abaixo.

### 7. Cadastrar as marcas e os usuários

1. Em **Admin › Marcas**, as marcas encontradas na Tienda Nube e ainda não cadastradas aparecem como sugestão. Crie a marca e defina a meta, a comissão (e se a marca pode vê-la), quem recebe o relatório semanal e o que a marca vê sobre os clientes dela (nada, se você não marcar). Cada campo tem um ícone de ajuda.
2. Em **Admin › Gastos y comisiones**, preencha quanto cada meio de pagamento e a Tienda Nube cobram de você. Copie as tarifas do seu plano ou de uma fatura.
3. Em **Admin › Usuarios**, crie o acesso do dono da marca. A senha temporária aparece uma vez; envie por um canal diferente do link. Ele troca em *Perfil*.
4. Abra uma janela anônima, entre como a marca e confira se só aparecem os produtos dela.

> Para uma marca nova entrar no dashboard, preencha o campo **Marca** dos produtos dela na Tienda Nube com o mesmo nome cadastrado aqui.

### 8. Relatório semanal pelo n8n (opcional)

1. No n8n, importe `n8n/relatorio-semanal.workflow.json` (*Import from File*, ou *Import from URL* com o endereço raw do arquivo no GitHub).
2. No nó **Datos de la semana**, troque `PEGA_AQUI_TU_INTERNAL_API_KEY` pelo `INTERNAL_API_KEY` do `.env` (versões novas do n8n bloqueiam `$env` por padrão). Se o seu domínio for outro, troque também a URL.
3. No nó **Enviar correo**, escolha a credencial SMTP. O remetente precisa ser o mesmo endereço da credencial. Para Google Workspace ou Gmail: `smtp.gmail.com`, porta 465, SSL e uma senha de app.
4. Teste sem enviar: desative **Enviar correo**, execute o workflow e veja a saída de **Armar correo por marca**.
5. Reative o nó e ative o workflow. Toda segunda às 9h cada marca recebe a venda da semana vs. a anterior, pedidos, top produtos, meta e alertas de estoque.

Quem recebe: os e-mails da seção **Reporte semanal** em *Admin › Marcas* (não precisam de acesso ao painel) e, se a opção estiver marcada, os usuários ativos da marca. Ninguém recebe duas vezes.

### 9. Conferência final

- [ ] O endereço abre com o cadeado do HTTPS.
- [ ] **Admin › Sincronización** mostra produtos, pedidos e uma última execução recente.
- [ ] Um mês fechado bate com o painel da Tienda Nube, descontados frete e cupons.
- [ ] O login da marca vê só os produtos dela, e dados de clientes só se você ativou.
- [ ] O backup diário está agendado (próxima seção).

## Configurações (.env)

Depois de mudar qualquer uma, rode `docker compose up -d`.

| Variável | Obrigatória | O que é |
|---|---|---|
| `DASHBOARD_DOMAIN`, `APP_URL` | Sim | Domínio público, sem e com `https://`. |
| `JWT_SECRET` | Sim | Assina as sessões e os códigos de cliente. Trocar desconecta todo mundo e recarrega o histórico de pedidos. |
| `POSTGRES_PASSWORD` | Sim | Senha do banco. **Não troque depois do primeiro início**: o banco foi criado com ela. |
| `INTERNAL_API_KEY` | Para o n8n | Chave do relatório semanal, com pelo menos 24 caracteres. |
| `COMPOSE_FILE` ou `COMPOSE_PROFILES` | Uma das duas | Escolhe Traefik ou Caddy (passo 5). |
| `TRAEFIK_NETWORK`, `TRAEFIK_CERTRESOLVER`, `TRAEFIK_ENTRYPOINT` | Com Traefik | Copiados do n8n (passo 5). |
| `TN_STORE_ID`, `TN_ACCESS_TOKEN` | Opção A | ID da loja e token da aplicação a medida. |
| `TN_CLIENT_ID`, `TN_CLIENT_SECRET` | Opção B | Credenciais do app do Portal de Socios. |
| `TN_BACKFILL_FROM` | Não | Data de início do histórico de pedidos (`2024-01-01`). |
| `TN_API_VERSION`, `TN_USER_AGENT` | Não | Versão da API e nome com que o app se apresenta. |
| `SYNC_INTERVAL_MINUTES` | Não | Minutos entre sincronizações (15, mínimo 5). |
| `SESSION_DAYS` | Não | Dias que o login dura (7). |
| `REPORT_TIMEZONE` | Não | Fuso horário das datas (`America/Mexico_City`). |

## Atualizar, backup e logs

Todos os comandos rodam na VPS, dentro de `/opt/collab-dashboard`.

| Tarefa | Comando |
|---|---|
| **Atualizar para a versão nova** | `git pull && docker compose up -d --build` |
| Ver o log do app | `docker compose logs -f app --tail 100` |
| Ver o estado dos contêineres | `docker compose ps` |
| Reiniciar o app | `docker compose restart app` |
| Fazer backup agora | `mkdir -p /opt/backups && docker compose exec -T db pg_dump --clean --if-exists -U collab collab \| gzip > /opt/backups/collab-$(date +%F).sql.gz` |

As migrações do banco rodam sozinhas quando o app sobe.

**Backup diário** às 3h, guardando 14 dias. Rode `mkdir -p /opt/backups`, depois `crontab -e`, e acrescente:

```cron
0 3 * * * cd /opt/collab-dashboard && docker compose exec -T db pg_dump --clean --if-exists -U collab collab | gzip > /opt/backups/collab-$(date +\%F).sql.gz
30 3 * * * find /opt/backups -name '*.sql.gz' -mtime +14 -delete
```

**Restaurar** (substitui os dados atuais):

```bash
gunzip -c /opt/backups/collab-AAAA-MM-DD.sql.gz | docker compose exec -T db psql -U collab collab
```

Os backups ficam na mesma VPS, então copie um para fora de vez em quando. Se alguma marca tiver acesso completo aos clientes, os backups contêm dados de clientes: proteja-os e lembre que um contato apagado hoje continua nos backups antigos até eles vencerem.

## Problemas comuns

Quase todo problema aparece em `docker compose logs app --tail 100`.

| Sintoma | Causa provável | Como resolver |
|---|---|---|
| O navegador avisa que o certificado não é seguro | O DNS não propagou ou a nuvem da Cloudflare está laranja | Deixe a nuvem cinza, confira com `nslookup` e espere cinco minutos. |
| `404 page not found` | O Traefik não enxerga o app | Confira se `COMPOSE_FILE` está sem `#` e se `TRAEFIK_NETWORK` está certo, e rode `docker compose up -d`. |
| A montagem para com `Killed` | Falta memória | Crie swap (abaixo) e monte de novo. |
| `Falta la variable de entorno` no log | `.env` incompleto | Preencha a variável citada e rode `docker compose up -d`. |
| `Tienda Nube no está conectada` | `TN_STORE_ID` ou `TN_ACCESS_TOKEN` vazios | Preencha os dois e rode `docker compose up -d`. |
| `Tienda Nube 401` no log | Token errado ou sem permissão | Crie outro token (passo 4). |
| O Caddy não sobe: porta 80 em uso | A VPS já tem um proxy | Use o caminho A do passo 5. |
| `Demasiados intentos` ao entrar | Mais de 10 tentativas em 15 minutos | Espere 15 minutos. |
| O n8n recebe 401 | O `X-Internal-Key` é diferente do `.env` | Copie de novo o `INTERNAL_API_KEY`. |
| *Gastos* avisa que faltam dados | Um meio de pagamento sem tarifa, ou pedidos em que a Tienda Nube não informa o custo do envio | Preencha a tarifa ou o custo médio por envio em **Admin › Gastos y comisiones**. Logo depois de atualizar, espere alguns minutos: o histórico de pedidos recarrega sozinho. |
| A tela *Clientes* está vazia | Pedidos sem comprador identificado | Veja a contagem em **Admin › Sincronización**. Se ficar em 0, dê à aplicação a medida leitura de **Clientes** e use **Recargar todo el histórico**. |

Para criar 2 GB de swap:

```bash
fallocate -l 2G /swapfile && chmod 600 /swapfile
mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
```

## Rodar localmente (com dados de demonstração)

```bash
# Postgres local (ou docker run -e POSTGRES_PASSWORD=collab -p 5432:5432 postgres:16)
createuser collab -P   # senha: collab
createdb collab -O collab

npm install
npm run seed-demo -w backend   # cria marcas, produtos, ~2.300 pedidos fictícios e usuários
npm run dev:api                # API em :3000
npm run dev:web                # front em http://localhost:5173
```

Usuários demo: `ceo@weflow.demo` (marca) e `admin@demo.local` (admin), senha `demo12345a`.

Testes: `npm test` (com `DATABASE_URL` apontando para o banco com o seed, roda também os testes de isolamento entre marcas, de permissões de clientes e de gastos).

Protótipo sem backend: `npm run build:demo -w frontend` gera `frontend/dist-demo/` com dados fictícios calculados no navegador.

## Estrutura do código

```
backend/
  src/config.ts                  variáveis de ambiente
  src/db/migrations/*.sql        esquema do banco
  src/tiendanube/client.ts       cliente da API (paginação, limite de taxa)
  src/tiendanube/sanitize.ts     lista branca: remove dados pessoais
  src/tiendanube/customer.ts     código do cliente e, com permissão, contato
  src/tiendanube/sync.ts         carga histórica, incremental, webhooks, agendador
  src/services/metrics.ts        métricas de venda, sempre filtradas por marca
  src/services/customers*.ts     métricas, segmentos e insights de clientes
  src/services/costs*.ts         gastos por tipo e tarifas
  src/routes/*.ts                auth, dashboard, admin, webhooks, OAuth, internal (n8n)
  src/scripts/                   create-admin, seed-demo, sync-now
  test/                          testes (privacidade, clientes e permissões, gastos, firma de webhook, isolamento, destinatários do relatório)
frontend/src/
  pages/                         Resumen, Productos, Ventas, Clientes, Inventario, Perfil, admin/*
  components/                    layout, filtros, gráficos
  api/demo.ts                    backend simulado do protótipo
n8n/relatorio-semanal.workflow.json
deploy/                          Caddyfile e override do Traefik
docker-compose.yml, Dockerfile   contêineres de produção
.env.example                     modelo das configurações
docs/img/                        capturas deste arquivo (dados inventados)
```

## Próximos passos sugeridos

- Validar a regra de descontos com alguns pedidos reais logo após a primeira carga (comparar com o painel da Tienda Nube).
- Visitas e conversão por produto (a API pública não entrega page views; dá para trazer do GA4 ou das estatísticas da Tienda Nube).
- Recuperação de senha por e-mail (hoje o admin restabelece).
- Comparativo com a categoria (ex.: "sua marca representa X% da venda de corpo") sem expor números de outras marcas.
- Copiar os backups diários para fora da VPS automaticamente (por exemplo, para o Google Drive com o n8n).
