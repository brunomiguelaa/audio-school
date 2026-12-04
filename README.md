# AudioSchool — Plataforma Web de Automação Sonora em Tempo Real

> Sistema web white-label para automação de sinais sonoros, toques institucionais e reprodução de áudios programados 24/7 com sincronização em tempo real na nuvem.

---

## Resumo Executivo

O **AudioSchool** é uma aplicação web serverless para automação de sinalização sonora e reprodução programada de áudios em instituições de ensino, campi corporativos ou ambientes multi-turno. O sistema substitui controladores físicos caros e softwares locais limitados por uma arquitetura em tempo real baseada em nuvem (Firebase Firestore + Web Audio API), permitindo que administradores gerenciem grades semanais, cadastrem mídias (MP3, YouTube, Google Drive/Dropbox ou sinos sintetizados nativos) e acionem avisos sonoros remotos de qualquer dispositivo, enquanto um terminal dedicado reproduz a programação continuamente com proteção contra suspensão de tela e custo operacional zero.

---

## Screenshots

### Player Automatizado 24h (Tela Pública / Terminal de Som)
![Screenshot do Player 24h](docs/screenshots/player-dashboard.png)

### Painel Administrativo — Autenticação e Grade Semanal
![Screenshot do Login Administrativo](docs/screenshots/admin-login.png)
![Screenshot da Grade Semanal](docs/screenshots/admin-schedule.png)

### Painel Administrativo — Biblioteca de Áudios e Disparo Remoto
![Screenshot da Biblioteca de Áudios](docs/screenshots/admin-library.png)
![Screenshot do Disparo Remoto](docs/screenshots/admin-remote-trigger.png)

---

## Como Funciona (Fluxo do Usuário)

A aplicação é dividida em **dois perfis de acesso** distintos que operam sincronizados em tempo real via Cloud Firestore:

### 1. Terminal de Reprodução — Perfil Público (`public/index.html`)
Destinado ao computador ou notebook conectado ao sistema de caixas de som da unidade, operando sem necessidade de login:
1. **Desbloqueio de Autoplay & Wake Lock:** Ao abrir a página, um modal inicial solicita um clique em **"Iniciar Sistema de Som"**. Essa interação inicial libera a política de autoplay do navegador (`AudioContext.resume()`) e ativa a **Screen Wake Lock API** para impedir que a tela apague ou o sistema hiberne.
2. **Relógio Master e Agendador 24/7:** Um loop interno monitora o horário atual segundo a segundo, carrega automaticamente a grade do dia da semana vigente (com virada automática à meia-noite) e exibe a contagem regressiva até o próximo sinal.
3. **Disparo Automático com Trava Anti-Duplicação:** Quando o relógio atinge o minuto programado (`HH:MM`), o motor dispara o áudio configurado respeitando o segundo inicial (`startSec`) e a duração exata (`duration`), registrando uma chave única por data/horário/evento para evitar execuções duplicadas.
4. **Visualizador e Controles Locais:** Exibe um analisador de espectro sonoro em tempo real (`Canvas` + `AnalyserNode`), controle deslizante de volume global, botão de parada imediata (**Parar Áudio**), teste manual de qualquer horário da lista e trilha dos últimos 5 logs de execução.
5. **Escuta de Comandos Remotos:** O player permanece inscrito na coleção `commands` do Firestore; qualquer comando disparado pelo administrador é reproduzido instantaneamente e marcado como executado (`executed: true`).

### 2. Painel Administrativo — Perfil Autenticado (`public/admin.html`)
Acessível remotamente por desktop ou celular mediante login com e-mail e senha (Firebase Authentication, com suporte a recuperação de senha):
- **Aba Horários (Grade dos 7 Dias):**
  - Navegação rápida pelos dias da semana (Domingo a Sábado) com contador de sinais por dia.
  - Cadastro e edição de horários (`HH:MM`, título do evento, áudio vinculado, tempo de duração em segundos com atalhos rápidos de `5s` a `30s` ou `Completo`, segundo inicial `startSec` para iniciar a música a partir de um trecho específico e chave de ativação).
  - Prévia rápida de áudio diretamente na tabela e **Cópia de Grade em Lote** para replicar todos os horários de um dia para outros dias da semana em uma única transação (`writeBatch`).
- **Aba Biblioteca de Áudios:**
  - Cadastro via link com conversão automática para URLs do **YouTube**, **Google Drive**, **Dropbox** ou arquivos estáticos em `public/audios/`.
  - Área opcional de upload direto (`Drag & Drop`) para o Firebase Cloud Storage (`.mp3`, `.wav`, `.ogg`, `.m4a`) com barra de progresso.
  - Cards com prévia de 7 segundos, cópia rápida de link e exclusão sincronizada (Firestore + Storage).
- **Aba Disparo Remoto:**
  - Permite selecionar qualquer áudio da biblioteca, definir a duração desejada e enviar um comando imediato para tocar nas caixas de som do terminal conectado.

---

## Tecnologias e Arquitetura

```text
┌───────────────────────────┐          ┌──────────────────────────────────┐
│  PAINEL ADMIN (Remoto)    │          │  PLAYER 24H (Terminal de Som)    │
│  • Firebase Auth (Login)  │          │  • Acesso Público (Somente Ler)  │
│  • Grade dos 7 Dias       │          │  • Relógio Master + Wake Lock    │
│  • Biblioteca de Áudios   │          │  • Motor Híbrido (Web Audio/YT)  │
│  • Disparo Remoto         │          │  • Espectro Sonoro em Tempo Real │
└─────────────┬─────────────┘          └────────────────▲─────────────────┘
              │                                         │
              ▼                                         │ (onSnapshot Tempo Real)
┌───────────────────────────────────────────────────────┴─────────────────┐
│                       FIREBASE (Plano Spark Gratuito)                   │
│  • Authentication : Controle de acesso ao Painel Administrativo         │
│  • Cloud Firestore: Coleções `schedules`, `audios` e `commands`         │
│  • Cloud Storage  : Upload opcional de arquivos MP3/WAV/OGG/M4A         │
│  • Hosting        : Entrega estática via HTTPS com rewrite `/admin`     │
└─────────────────────────────────────────────────────────────────────────┘
```

### Stack Utilizada
- **Frontend:** HTML5 semântico, CSS3 (Design System dark SaaS com variáveis CSS, Glassmorphism e layout responsivo) e JavaScript Vanilla (ES6 Modules, sem frameworks pesados).
- **Motor de Áudio Híbrido (`public/js/audio-engine.js`):**
  - **Web Audio API:** Síntese harmônica nativa de 5 sinais acústicos (Carrilhão Westminster, Sino Simples, Sino Duplo, Sinal Institucional Suave e Alerta) + analisador de frequências FFT para visualização em `Canvas`.
  - **HTML5 Audio:** Reprodução de arquivos locais (`public/audios/`), links diretos, Google Drive, Dropbox e Firebase Storage com corte preciso de início e fim.
  - **YouTube IFrame API (`youtube-nocookie.com`):** Reprodução de trechos programados com fallback automático para sino sintetizado caso o vídeo tenha restrição de incorporação.
- **Backend / BaaS:** Firebase SDK v10 Modular (Authentication, Cloud Firestore, Cloud Storage e Firebase Hosting).
- **Automação de Ambiente:** Script Node.js sem dependências externas (`scripts/generate-env.js`) para injetar variáveis do `.env` no frontend estático sem expor segredos no repositório.

### Decisões Técnicas Relevantes
- **Arquitetura Custo Zero (Plano Spark):** O Cloud Storage é opcional — a unidade pode operar gratuitamente usando sinos sintetizados nativos, arquivos estáticos na pasta `public/audios/` ou links externos (YouTube/Drive/Dropbox).
- **Segurança por Camadas:** As regras em [`firestore.rules`](firestore.rules) e [`storage.rules`](storage.rules) permitem leitura pública para o player operar 24h sem sessão expirada, enquanto restringem criação, edição e exclusão exclusivamente a administradores autenticados.
- **Resiliência na Operação Contínua:** Combinação de Screen Wake Lock API, trava anti-duplicação por chave de minuto e fallback sonoro automático em falhas de rede/incorporação.

---

## Como Rodar Localmente

### Modo Demo Rápido (Sem Credenciais Firebase)
Você pode testar **100% da interface** (Player 24h, sinos sintetizados nativos via Web Audio API, CRUD da grade semanal, biblioteca e disparo remoto sincronizado entre abas via `BroadcastChannel` + `localStorage`) sem precisar criar um projeto no Firebase:

```bash
git clone https://github.com/brunomiguelaa/audio-school.git
cd audio-school
npm run dev
```

Acesse no navegador:
- **Player 24h (Modo Demo automático):** `http://localhost:5000/`
- **Painel Admin:** `http://localhost:5000/admin.html` e clique em **"Entrar em Modo Demo (Sem Credenciais)"** *(ou acesse direto `http://localhost:5000/admin.html?demo=1`)*.

---

### Modo Produção / Nuvem (Com Firebase)

### Pré-requisitos
- [Node.js](https://nodejs.org/) (v18 ou superior)
- Uma conta gratuita no [Firebase Console](https://console.firebase.google.com/) (Plano Spark)

### 1. Clonar o repositório
```bash
git clone https://github.com/brunomiguelaa/audio-school.git
cd audio-school
```

### 2. Configurar o projeto no Firebase Console
1. Crie um novo projeto no [Firebase Console](https://console.firebase.google.com/) (Plano Spark gratuito).
2. Ative **Authentication > Sign-in method > E-mail/senha** e crie o usuário administrador na aba **Users**.
3. Crie um banco **Cloud Firestore** em modo de produção e aplique as regras de [`firestore.rules`](firestore.rules).
4. *(Opcional)* Ative o **Cloud Storage** e aplique as regras de [`storage.rules`](storage.rules).
5. Em **Configurações do Projeto > Geral > Seus aplicativos**, registre um app **Web (`</>`)** para obter as credenciais do SDK.

### 3. Configurar as variáveis de ambiente
Copie o arquivo de exemplo e preencha com as credenciais do seu projeto Firebase:

```bash
cp .env.example .env
```

Edite o `.env`:
```env
VITE_FIREBASE_API_KEY=sua_api_key
VITE_FIREBASE_AUTH_DOMAIN=seu-projeto.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=seu-projeto
VITE_FIREBASE_STORAGE_BUCKET=seu-projeto.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890
VITE_FIREBASE_APP_ID=1:1234567890:web:abcdef
```

Gere o arquivo local `public/js/env.js` (automaticamente ignorado pelo `.gitignore`):
```bash
npm run build:env
```

### 4. Executar localmente
```bash
npm run dev
```
Ou sirva a pasta `public/` com qualquer servidor HTTP local (ex.: `npx serve public`):
- **Player 24h:** `http://localhost:5000/`
- **Painel Admin:** `http://localhost:5000/admin.html`

### 5. Deploy no Firebase Hosting
```bash
npx firebase-tools login
npx firebase-tools use --add
npm run deploy
```

---

## Estrutura do Projeto

```text
├── public/
│   ├── audios/              # Pasta para áudios estáticos opcionais (MP3/WAV/OGG)
│   ├── css/
│   │   ├── core.css         # Design System SaaS (Zinc/Slate + Indigo/Emerald)
│   │   ├── player.css       # Estilos da tela do Player 24/7
│   │   └── admin.css        # Estilos do Painel Administrativo
│   ├── js/
│   │   ├── demo-store.js    # Sandbox local (localStorage + BroadcastChannel) para Modo Demo
│   │   ├── env.example.js   # Modelo do arquivo de ambiente gerado localmente
│   │   ├── firebase-config.js # Inicialização modular do Firebase via variáveis de ambiente
│   │   ├── audio-engine.js  # Motor de áudio (Web Audio API, HTML5 Audio, YouTube, Wake Lock)
│   │   ├── player.js        # Relógio master, listeners Firestore e agendador automático
│   │   ├── auth.js          # Fluxo de login, logout e recuperação de senha
│   │   └── admin.js         # CRUD da grade semanal, biblioteca e disparo remoto
│   ├── index.html           # Tela pública do Player 24/7
│   ├── admin.html           # Tela do Painel Administrativo
│   ├── favicon.svg          # Ícone vetorial da aplicação
│   └── manifest.json        # Web App Manifest (PWA)
├── scripts/
│   └── generate-env.js      # Gera public/js/env.js a partir do .env
├── .env.example             # Estrutura vazia de variáveis de ambiente
├── .firebaserc              # Alias de projeto Firebase (placeholder genérico)
├── .gitignore               # Protege .env, public/js/env.js e caches locais
├── firebase.json            # Configuração de Hosting, rewrites e regras
├── firestore.rules          # Regras de segurança do Cloud Firestore
├── storage.rules            # Regras de segurança do Cloud Storage
└── package.json             # Metadados e scripts do projeto
```

---

## Licença

Este projeto está sob a licença MIT. Sinta-se livre para adaptar e utilizar em seus próprios projetos.
