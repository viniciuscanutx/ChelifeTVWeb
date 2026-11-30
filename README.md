<div align="center">

# ChelifeTV Web

**Streaming de filmes e séries para assistir sozinho ou junto com os amigos — o front-end do ecossistema ChelifeTV.**

Home com destaques em carrossel, página de título imersiva, player HLS com várias fontes,
progresso sincronizado, lista de amigos e salas para assistir junto em tempo real.

![Angular](https://img.shields.io/badge/Angular-22-dd0031?logo=angular&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178c6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-38bdf8?logo=tailwindcss&logoColor=white)
![Bootstrap](https://img.shields.io/badge/Bootstrap-5.3-7952b3?logo=bootstrap&logoColor=white)
![hls.js](https://img.shields.io/badge/hls.js-1.5-9b68ff)
![SignalR](https://img.shields.io/badge/SignalR-8-512bd4?logo=dotnet&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-4-6e9f18?logo=vitest&logoColor=white)

<img src="docs/screenshots/home.webp" alt="Página inicial do ChelifeTV com título em destaque no carrossel e a seção Continuar Assistindo" width="100%" />

</div>

---

## Sumário

- [Telas](#telas)
- [Funcionalidades](#funcionalidades)
- [Assistir Junto](#assistir-junto)
- [Stack](#stack)
- [Como rodar](#como-rodar)
- [Configuração](#configuração)
- [Estrutura do projeto](#estrutura-do-projeto)
- [Scripts](#scripts)
- [Apps](#apps)
- [Back-end](#back-end)

## Telas

### Página do título

<img src="docs/screenshots/watch-movie.webp" alt="Página de um filme com logo, ano, duração, classificação, nota do IMDb, sinopse e botão Reproduzir" width="100%" />

| Elenco, trailers e detalhes | Série: temporadas e episódios |
| :---: | :---: |
| <img src="docs/screenshots/watch-details.webp" alt="Trilho com diretor e elenco, trailers e tabela de detalhes do filme" /> | <img src="docs/screenshots/watch-series.webp" alt="Pôsteres das temporadas e cards dos episódios com marcação de assistido, duração, nota e data" /> |

### Assistir Junto e busca

| Sala dentro do player | Busca na topbar |
| :---: | :---: |
| <img src="docs/screenshots/watch-party.webp" alt="Player com o painel Assistindo junto mostrando o anfitrião, um convidado pronto e os botões Convidar, Copiar link e Encerrar" /> | <img src="docs/screenshots/search.webp" alt="Busca aberta na topbar com a lista de resultados, cada um com capa, tipo, ano e nota" /> |

## Funcionalidades

**Catálogo e descoberta**
- Home com **carrossel de destaques** (troca sozinho, pausa no mouse/foco), **Continuar Assistindo** e trilhos por categoria.
- **Busca na topbar**: um botão que abre o campo com animação e mostra os resultados na hora (setas, Enter e Esc).
- Canais ao vivo agrupados por categoria.
- Página de pessoa (elenco) com os títulos dela disponíveis no catálogo.

**Página do título**
- Fundo imersivo com a cor tirada da própria imagem e logo do título.
- Selos de classificação indicativa, IMDb, DUB/LEG e status (lançado, em exibição, finalizada).
- Elenco, trailers, produtoras/emissoras, detalhes, coleção e "Mais como este".
- Séries com pôsteres das temporadas, episódios com sinopse, nota e data, e marcação dos já assistidos.
- Versões **dublada e legendada**, quando disponíveis.

**Player**
- Reprodução **HLS** (via `hls.js`) e MP4, com várias fontes, troca de qualidade e fallback automático quando uma fonte falha.
- Legendas VTT/SRT com ajuste de sincronia.
- Retoma de onde parou (**progresso salvo na API**, inclusive temporada e episódio) e card de próximo episódio.
- Controles próprios: velocidade, ±10 s, volume, tela cheia e atalhos de teclado.

**Amigos**
- Painel lateral de amigos aberto pelo botão ao lado da conta: busca por nome, pedidos recebidos e enviados, remover amigo.
- Mostra quem está **online** e o que cada amigo está **assistindo junto** naquele momento.

**Perfil**
- Avatar por link ou **GIF do GIPHY**, imagem de capa e badge em destaque.
- Favoritos, assistidos recentemente e avaliações.

**Conta e acesso**
- Login com JWT e renovação automática (`auth.interceptor`).
- Rotas protegidas por autenticação e por permissão (`auth.guard`, `permission.guard`); links abertos sem login voltam para o mesmo lugar depois de entrar.

**Experiência**
- Visual em vidro (translúcido com desfoque) na topbar, menus, painéis e modais.
- Layout responsivo com barra de navegação inferior no celular.
- Acessibilidade: HTML semântico, `aria-*`, foco visível, navegação por teclado e respeito a `prefers-reduced-motion`.

## Assistir Junto

Salas para assistir o mesmo título sincronizado com os amigos, em tempo real via **SignalR**.

1. **Criar:** pelo **Convidar** na lista de amigos (escolhe o título num modal) ou pelo **Assistir junto** no menu "..." da página do título.
2. **Convidar:** o amigo online recebe um aviso na hora; para quem não está no site, o modal "Sala criada!" traz o link para copiar ou compartilhar.
3. **Entrar:** pelo aviso ou pelo link. Só amigos de quem criou a sala entram.
4. **Assistir:** o anfitrião controla play, pause, avanço e troca de episódio ou de áudio; o vídeo dos convidados se ajusta sozinho (pula quando a diferença passa de 2 s e acelera ou freia um pouco nas diferenças menores).
5. **Conversar:** chat dentro do painel da sala, que também aparece em tela cheia.

Cada pessoa carrega o vídeo no próprio navegador; a sala só troca comandos. Ela fica na memória do servidor: some quando o anfitrião encerra, quando ele não volta em 60 s ou quando o CMS reinicia.

## Stack

| Camada | Tecnologia |
| --- | --- |
| Framework | [Angular 22](https://angular.dev) — standalone components, **signals**, control flow (`@if`/`@for`/`@defer`) |
| Linguagem | TypeScript 6 |
| Estilo | CSS por componente + [Tailwind CSS 4](https://tailwindcss.com) + [Bootstrap 5.3](https://getbootstrap.com) |
| Ícones | [Bootstrap Icons](https://icons.getbootstrap.com) |
| Vídeo | [hls.js](https://github.com/video-dev/hls.js) |
| Tempo real | [@microsoft/signalr](https://www.npmjs.com/package/@microsoft/signalr) (carregado sob demanda) |
| HTTP / estado | `HttpClient` + RxJS 7 + signals |
| Testes | [Vitest](https://vitest.dev) + jsdom |
| Apps | [Tauri 2](https://tauri.app) (Windows) e [Capacitor 8](https://capacitorjs.com) (Android) |

## Como rodar

**Pré-requisitos:** Node.js 22.22+ ou 24.15+ (exigência do Angular 22) e npm 11.

```bash
npm install
```

```bash
npm start
```

A aplicação sobe em **http://localhost:4300**.

## Configuração

A URL da API e a chave do GIPHY **não ficam no código**: são lidas em runtime de `public/config.json`.

| Variável | Para que serve |
| --- | --- |
| `API_URL` | URL base do ChelifeTV.CMS, com barra no final |
| `GIPHY_API_KEY` | Chave da API do GIPHY usada no seletor de GIFs do perfil |

Aliases aceitos: `NG_API_URL` / `CHELIFETV_API_URL` para a URL e `GIPHY_KEY` / `NG_GIPHY_API_KEY` para a chave.

O `prebuild` executa `scripts/write-config.mjs`, que lê essas variáveis e escreve `public/config.json`. Como o Angular copia `public/` para o bundle, o arquivo chega ao `dist` e é lido pelo `RuntimeConfigService`.

```bash
# Linux/macOS
API_URL=https://sua-api/ GIPHY_API_KEY=xxxx npm run build

# PowerShell
$env:API_URL="https://sua-api/"; $env:GIPHY_API_KEY="xxxx"; npm run build
```

Sem variáveis definidas o script **não** escreve nada, preservando um `config.json` local. Para publicar sem rebuild, gere direto no bundle:

```bash
npm run config -- --out dist/XerifeTVWeb/browser
```

### Desenvolvimento local

Crie `public/config.json` (ignorado pelo git) apontando para o back-end:

```json
{
  "apiUrl": "http://localhost:5003/",
  "giphyApiKey": ""
}
```

Sem `public/config.json` o app usa a origem do site como base da API — o que, em `ng serve`, aponta para a própria SPA e não para o CMS. Com `giphyApiKey` vazia o seletor de GIFs fica desabilitado. A origem do site (`http://localhost:4300`) precisa estar em `Cors:AllowedOrigins` no CMS para o login e o Assistir Junto funcionarem.

## Estrutura do projeto

```text
src/app
├── pages/                    # Uma pasta por rota
│   ├── home/                 # Carrossel de destaques, continuar assistindo, trilhos
│   ├── channels/             # Canais ao vivo
│   ├── watch/                # Página do título + player
│   │   └── components/       # Painel e chat da sala, trailers, produtoras, coleção...
│   ├── person/               # Página de pessoa (elenco)
│   ├── profile/              # Perfil, favoritos, avaliações, badges
│   └── about/ · login/ · access-denied/
├── shared/
│   ├── components/           # navbar, video-player, friends-sidebar, party-*, poster-rail...
│   ├── data/                 # Cliente da API de conteúdo, resolvedor de fontes, legendas
│   ├── services/             # auth, profile, friends, watch-party, watch-progress...
│   ├── guards/               # auth.guard, permission.guard
│   ├── interceptors/         # auth.interceptor (Bearer + refresh)
│   └── models/
└── environments/
```

## Scripts

| Comando | O que faz |
| --- | --- |
| `npm start` | Servidor de desenvolvimento em `localhost:4300` |
| `npm run build` | Build de produção em `dist/` (gera o `config.json` antes) |
| `npm run watch` | Build de desenvolvimento em modo watch |
| `npm run config` | Gera o `config.json` a partir das variáveis de ambiente |
| `npm test` | Testes unitários com Vitest |
| `npm run app:dev` / `npm run app:build` | App desktop (Tauri) |

## Apps

- **Windows:** Tauri 2 (`src-tauri/`), instalador NSIS em pt-BR via `npm run app:build`.
- **Android:** Capacitor (`android/`), APK gerado por `publish-android.ps1`. No app o catálogo é resolvido no próprio aparelho.

## Back-end

O ChelifeTV Web consome a API do **ChelifeTV.CMS** (ASP.NET Core 8 + MongoDB), que também é o painel
administrativo do catálogo: conteúdo, conta do site, amigos e o hub `/hubs/watch-party` do Assistir Junto.
A especificação da API de conteúdo está em [`api/v1.json`](api/v1.json).
