# Paradise Collab Dashboard

🇺🇸 [Read in English](README.md)

Dashboard com login para que cada marca parceira veja as vendas **dos seus próprios produtos** dentro da loja Paradise MX (Tienda Nube), sem nunca ver dados dos clientes finais nem de outras marcas.

A interface para as marcas está em **espanhol (México)**. Esta é a versão em português da documentação.

## O que a marca vê

| Tela | Conteúdo |
|---|---|
| **Resumen** | Frase-resumo do período, venta neta com comparação contra o período anterior, gráfico diário/semanal/mensal (venda, unidades ou pedidos) com a linha do período anterior, KPIs (pedidos, unidades, ticket médio, unidades por pedido, descontos, produtos vendidos), leituras automáticas ("Gua sha acelera +35%", "sábado é seu melhor dia", alertas de estoque), meta do mês com projeção de fechamento, liquidação estimada (venda − comissão Paradise, opcional por marca), status dos pedidos, top produtos, estados do México e mapa de calor dia × hora. |
| **Productos** | Ranking com participação, unidades, pedidos, preço médio pago, variação vs. período anterior e estoque. Busca e ordenação. |
| **Detalle de producto** | KPIs, evolução, variantes (vendas e estoque), estados que mais compram, produtos da mesma marca comprados juntos e cobertura de estoque em dias. |
| **Ventas** | Lista de pedidos que tiveram produtos da marca: nº do pedido, data, itens da marca (SKU, qtd, preço, desconto rateado, neto), cupom, cidade/estado e status. Exportação CSV. |
| **Inventario** | Estoque por variante, ritmo de venda de 30 dias, dias de cobertura e alertas (agotado / stock bajo). |
| **Perfil** | Dados da marca (desde quando está na Paradise, primeira venda, contato, meta, comissão se habilitada) e troca de senha. |

Filtros globais: período (7/30/90 dias, este mês, mês passado, este ano, 12 meses, personalizado), status (pagas, pendentes, canceladas, todas) e estado de envio.

**Admin Paradise** (role `admin`): troca de marca na barra lateral, cadastro de marcas (ligadas pelo campo *Marca* do produto na Tienda Nube), destinatários do relatório semanal por marca, usuários com senha temporária, e tela de sincronização (status, sincronizar agora; webhooks só com a Opção B).

## Privacidade (regra principal)

- A sincronização é uma **lista branca** (`backend/src/tiendanube/sanitize.ts`): do pedido só se guardam número, datas, status, valores, cupom, **estado e cidade** de envio e as linhas de produto. Nome, e-mail, telefone, endereço, documento, notas e IP do cliente são descartados antes de chegar ao banco. Há teste automático garantindo isso.
- Todas as consultas do dashboard filtram `brand_id` pelo usuário logado no servidor. Um usuário de marca que tente passar `?brandId=` de outra marca é ignorado (teste automático).
- A marca vê apenas as **linhas dos seus produtos**: nunca o total do pedido nem produtos de outras marcas (o "compram junto" só mostra produtos da mesma marca).

## Arquitetura

```
Tienda Nube ──webhooks (só Opção B)─────▶  app Node (Express)  ◀── navegador das marcas (React)
     ▲                                          │   └─ /api/internal/* ◀── n8n (relatório semanal)
     └──── API REST (sync a cada 15 min) ───────┤
                                                ▼
                                         PostgreSQL (sem dados pessoais)
```

- **backend/**: Node 22 + Express 5 + PostgreSQL (`pg`, migrações SQL). Login com cookie httpOnly (JWT), bcrypt, limite de tentativas, Helmet/CSP, proteção CSRF (mutações só com JSON).
- **frontend/**: React 19 + Vite + Tailwind 4 + Recharts. Servido pelo próprio backend (um único container).
- **Sincronização**: varredura incremental a cada 15 min + carga histórica inicial por janelas mensais. Com o app do Portal de Socios (Opção B), também webhooks `order/*` e `product/*` em tempo real (assinatura HMAC verificada).
- **n8n**: e-mail semanal para cada marca (`n8n/relatorio-semanal.workflow.json`).

### Regras de negócio

- **Venta neta** = preço × quantidade − desconto do pedido rateado proporcionalmente entre as linhas, **sem frete**.
- **Venta pagada** = pedido não cancelado com pagamento `paid`, `partially_paid` ou `partially_refunded`.
- Datas no fuso **America/Mexico_City**, pela data de conclusão do checkout (igual ao painel da Tienda Nube).
- A marca de cada produto vem do campo **Marca** do produto na Tienda Nube (hoje: "Paradise" e "We Flow"). Se um produto mudar de marca, o histórico é reatribuído.
- Estoque: alerta "bajo" quando ≤ limite da marca (padrão 5) ou quando dura menos de 14 dias no ritmo atual.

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

Testes: `npm test` (com `DATABASE_URL` apontando para o banco com o seed, roda também os testes de isolamento entre marcas).

Protótipo sem backend: `npm run build:demo -w frontend` gera `frontend/dist-demo/` com dados fictícios calculados no navegador.

## Deploy na VPS Hostinger

O passo a passo completo está no guia de instalação. Resumo:

1. **DNS** (o domínio paradisemx.shop usa a Cloudflare): registro `A` `dashboard` → IP da VPS, com o proxy **desligado** (nuvem cinza, "DNS only").
2. **Código na VPS**: `git clone https://github.com/alexandreTrino/TiendaNube_Collab_Dashboard.git /opt/collab-dashboard` (ou envie o .zip).
3. **Configuração**: `cp .env.example .env` e preencha. Gere segredos com `openssl rand -hex 32` (`JWT_SECRET`, `POSTGRES_PASSWORD`, `INTERNAL_API_KEY`).
4. **Subir**: no `.env`, tire o `#` de UMA linha da seção "Proxy HTTPS" e rode `docker compose up -d --build`.
   - VPS com **Traefik** (n8n da Hostinger): `COMPOSE_FILE=docker-compose.yml:deploy/docker-compose.traefik.yml`, e copie para `TRAEFIK_NETWORK`, `TRAEFIK_CERTRESOLVER` e `TRAEFIK_ENTRYPOINT` os valores que o contêiner do n8n usa (os comandos para descobrir estão em `deploy/docker-compose.traefik.yml`).
   - VPS **sem** proxy HTTPS: `COMPOSE_PROFILES=caddy` (Caddy emite o certificado sozinho; as portas 80/443 precisam estar livres).
5. **Primeiro admin**:
   `docker compose exec app node backend/dist/scripts/create-admin.js voce@paradisemx.shop "Seu Nome" 'SenhaForte123'`
6. Abra `https://dashboard.paradisemx.shop` e entre.

**Atualizar para uma versão nova:** `cd /opt/collab-dashboard && git pull && docker compose up -d --build`. As migrações do banco rodam sozinhas quando o app sobe.

## Conectar a Tienda Nube

**Opção A (recomendada): aplicação a medida.** No admin da Tienda Nube, abra *Aplicaciones a medida › Crear aplicación a medida*, dê o nome "Paradise Collab Dashboard" e marque só leitura de **Productos** e **Pedidos/Órdenes**. Salve, clique no token, *Revelar* e copie (ele só aparece inteiro uma vez). Coloque `TN_STORE_ID` e `TN_ACCESS_TOKEN` no `.env` e rode `docker compose up -d`. A primeira sincronização começa sozinha em 15 segundos e traz o histórico desde `TN_BACKFILL_FROM`; depois roda a cada `SYNC_INTERVAL_MINUTES`. Nesta opção não há webhooks: para ver uma mudança na hora, use *Sincronizar ahora* em **Admin › Sincronización**.

**Opção B: app do Portal de Socios (tempo real).**

1. No **Portal de Socios da Tienda Nube** crie um app.
   - Permissões: **Pedidos: leitura** e **Produtos: leitura**. Não precisa de clientes.
   - URL de redirecionamento: `https://dashboard.paradisemx.shop/api/tiendanube/callback`
2. Coloque `TN_CLIENT_ID` e `TN_CLIENT_SECRET` no `.env` (deixe `TN_STORE_ID` e `TN_ACCESS_TOKEN` vazios) e reinicie (`docker compose up -d`).
3. No dashboard: **Admin › Sincronización › Conectar Tienda Nube** e autorize. O token fica salvo, os webhooks são registrados e começa a carga do histórico.

Depois, nas duas opções:

1. Em **Admin › Marcas**, as marcas da Tienda Nube ainda não cadastradas aparecem como sugestão (ex.: "We Flow"). Crie, defina meta, comissão (e se a marca pode vê-la) e quem recebe o relatório semanal. Cada campo tem um ícone de ajuda que explica para que serve.
2. Em **Admin › Usuarios**, crie o acesso do dono da marca. A senha temporária aparece uma vez; ele troca em *Perfil*.

> Para uma marca nova entrar no dashboard basta preencher o campo **Marca** dos produtos dela na Tienda Nube com o mesmo nome cadastrado aqui.

## Relatório semanal pelo n8n

1. No n8n: *Import from file* → `n8n/relatorio-semanal.workflow.json`.
2. No nó **Datos de la semana**, troque o valor do cabeçalho `X-Internal-Key` pelo `INTERNAL_API_KEY` do `.env` (versões novas do n8n bloqueiam `$env` por padrão). Se o domínio não for `dashboard.paradisemx.shop`, troque também a URL.
3. No nó **Enviar correo**, escolha a credencial SMTP (ou troque por Gmail/Outlook). O remetente precisa ser o mesmo e-mail da credencial SMTP.
4. Ative. Toda segunda às 9h cada marca recebe: venda da semana vs. anterior, pedidos, top produtos, meta e alertas de estoque.

Quem recebe: os e-mails da seção **Reporte semanal** em *Admin › Marcas* (não precisam de acesso ao painel) e, se a opção estiver marcada, os usuários ativos da marca. Ninguém recebe duas vezes.

## Estrutura

```
backend/
  src/config.ts                  variáveis de ambiente
  src/db/migrations/*.sql        esquema do banco
  src/tiendanube/client.ts       cliente da API (paginação, limite de taxa)
  src/tiendanube/sanitize.ts     lista branca: remove dados pessoais
  src/tiendanube/sync.ts         carga histórica, incremental, webhooks, agendador
  src/services/metrics.ts        todas as métricas, sempre filtradas por marca
  src/routes/*.ts                auth, dashboard, admin, webhooks, OAuth, internal (n8n)
  src/scripts/                   create-admin, seed-demo, sync-now
  test/                          testes (privacidade, firma de webhook, isolamento, destinatários do relatório)
frontend/src/
  pages/                         Resumen, Productos, Ventas, Inventario, Perfil, admin/*
  components/                    layout, filtros, gráficos
  api/demo.ts                    backend simulado do protótipo
n8n/relatorio-semanal.workflow.json
deploy/                          Caddyfile e override do Traefik
```

## Próximos passos sugeridos

- Validar a regra de descontos com alguns pedidos reais logo após a primeira carga (comparar com o painel da Tienda Nube).
- Visitas e conversão por produto (a API pública não entrega page views; dá para trazer do GA4 ou das estatísticas da Tienda Nube).
- Recuperação de senha por e-mail (hoje o admin restabelece).
- Comparativo com a categoria (ex.: "sua marca representa X% da venda de corpo") sem expor números de outras marcas.
- Backups diários do Postgres (`pg_dump` agendado no n8n ou cron).
