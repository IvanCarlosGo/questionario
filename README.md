# Questionário

Aplicação Node.js (Fastify + EJS) com painel de Professor e painel de Aluno.

- O Professor cria testes de escolha múltipla.
- Os testes ficam automaticamente disponíveis no painel do Aluno.
- O Aluno responde uma vez a cada teste e vê a nota e a correção no final.

## Base de dados (MySQL via Docker)

A base de dados corre em Docker através do `docker-compose.yml`. Antes de arrancar a aplicação:

```bash
docker compose up -d
```

Isto sobe um MySQL 8 com os dados guardados num volume Docker (persistem entre reinícios).
As tabelas (`users`, `testes`, `respostas`) são criadas automaticamente pela aplicação no arranque, se ainda não existirem.

Copie `.env.example` para `.env` e ajuste se necessário (por omissão liga-se a `127.0.0.1:3307`, já que a porta `3306` costuma estar ocupada por um MySQL local):

```bash
cp .env.example .env
```

## Instalar e correr a aplicação

```bash
npm install
npm start
```

Depois abra http://localhost:3500 e registe uma conta (escolhendo o papel "Professor" ou "Aluno").

Para desenvolvimento com reload automático:

```bash
npm run dev
```

## Parar a base de dados

```bash
docker compose down
```

Para apagar também os dados guardados:

```bash
docker compose down -v
```
