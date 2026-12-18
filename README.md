# iCAV — Escritório virtual isométrico (MVP)

MVP de um escritório virtual inspirado no Gather, com:

- Piso 40×40 em grade e câmera **ortográfica isométrica** (Three.js + React Three Fiber).
- **Zonas privadas** demarcadas (Sala de Reunião e Área de Café) e paredes com colisão.
- **Avatares blocky** (cabeça, tronco, braços, pernas) com etiqueta de nome e animação de caminhada. Na tela de entrada você escolhe o **personagem** (masculino/feminino), que muda cabelo e proporções do avatar — a escolha fica salva no navegador.
- Movimento por **WASD/setas** e **duplo clique no chão** (com deslize em paredes e rotação suave).
- **Sentar em cadeiras, sofás e banquetas** com **F** (F novamente, ou andar, levanta). O assento ocupado fica sincronizado entre os jogadores.
- **Bater em outro jogador** com **G** quando estiver perto (alcance curto): o alvo cai no chão por **5 segundos** e depois se levanta sozinho. Durante a queda ele não anda nem senta; o estado fica sincronizado entre todos.
- **Agachar e defecar** com **Shift + Y**: o avatar se agacha e deixa um bolo no chão por **20 segundos**, visível para todos os jogadores (sincronizado pelo servidor).
- **Acenar/chamar qualquer jogador da sala** (mesmo longe ou em outra zona) pela lista de **Participantes no chat**: o avatar acena para todos, **quem acenou e o jogador chamado** ouvem o som de chamada (só o chamado recebe o aviso), e o aceno fica registrado no histórico do chat (“Fulano acenou para Ciclano 👋”).
- **Salas fixas independentes**: na tela de entrada você escolhe no seletor entre **Itarget** (protegida por senha) e **Convidados** (aberta). Não há criação de salas. Quem está na mesma sala aparece junto e compartilha posição, chat, áudio/vídeo e ações; quem está em outra sala fica isolado. Também dá para entrar direto por `?sala=itarget` ou `?sala=convidados`.
- **Multiplayer em tempo real com Colyseus 0.18**: estado autoritativo no servidor (`OfficeState` sincronizado por schema), regras de jogo e eventos em tempo real.
- **Áudio, vídeo e tela via LiveKit (SFU)**: mic e câmera são capturados pelo navegador e publicados no LiveKit; o servidor emite tokens assinados por jogador. As câmeras de quem está por perto aparecem em cartões ao lado/acima da sua própria prévia (só com a câmera ligada); o áudio é liberado por **proximidade/zona**.
- **Compartilhamento de tela com privacidade por proximidade**: a tela é publicada como faixa `ScreenShare` no LiveKit e só aparece para quem está no raio de proximidade **ou** na mesma zona privada. Quem recebe vê a tela em um painel grande (com botão de tela cheia); quem está longe continua recebendo a câmera, mas não vê a miniatura.
- **Proximidade**: anel brilhante nos avatares e painel "Conectado com…" quando dois jogadores estão perto **ou** na mesma zona privada.
- Barra inferior estilo Gather: **mutar mic**, **ligar/desligar câmera**, **compartilhar tela**, **volume geral/redução de ruído**, **chat lateral** e **sair para a tela de login**. O painel "Conectado com…" tem **volume individual**, **mute local** e **botão para silenciar o microfone do jogador para todos**.

---

## 1. Requisitos

- **Node.js 22+** (exigido pelo Colyseus 0.18; testado com Node 22)
- npm 9+
- **LiveKit** (SFU): em desenvolvimento, um `livekit-server --dev` local; em
  produção, um projeto no LiveKit Cloud ou servidor LiveKit próprio
  (`wss://`).

## 2. Instalação

### LiveKit local (desenvolvimento)

O áudio/vídeo/tela depende do LiveKit. Suba um servidor local com as chaves
de desenvolvimento padrão (`devkey` / `secret`) em `ws://localhost:7880`:

```bash
# Opção 1: binário do livekit-server
livekit-server --dev --bind 127.0.0.1 --node-ip 127.0.0.1

# Opção 2: Docker
docker run --rm -p 7880:7880 -p 7881:7881 -p 7882:7882/udp \
  livekit/livekit-server --dev --bind 0.0.0.0
```

Depois abra **dois terminais** na raiz do projeto.

### Terminal 1 — servidor

```bash
cd server
npm install
cp .env.example .env   # opcional em dev (padrões = livekit-server --dev)
npm run dev
```

O servidor sobe em `http://localhost:3001` (health check em `/health`).

### Terminal 2 — client

```bash
cd client
npm install
npm run dev
```

O Vite abre em `http://localhost:5173`.

> Para testar o multiplayer, abra a mesma URL em duas abas (ou em outra
> máquina da rede usando o IP do host). Cada aba digita um nome diferente.
>
> **Permissões:** ao entrar, o navegador pede acesso ao microfone e à câmera.
> Se você negar, o app continua funcionando com avatar e chat de texto.
>
> **Rede local:** `getUserMedia` só funciona em **HTTPS** ou em `localhost`.
> Acessar `http://192.168.x.x:5173` de outro dispositivo bloqueia mic/câmera
> (o app mostra um aviso). Nesse caso, use um túnel HTTPS (ngrok, Cloudflare
> Tunnel etc.) ou configure TLS no Vite/Express. O LiveKit também precisa ser
> acessível pelo navegador (em outra máquina, use o IP/hostname em
> `LIVEKIT_URL`, não `localhost`).
>
> **Produção:** o client na Vercel precisa de `VITE_SERVER_URL` apontando para
> o backend (veja a seção 8).

### Build de produção (opcional)

```bash
cd client
npm run build
npm run preview
```

---

## 3. Estrutura

```
iCAV/
├── render.yaml               # blueprint: deploy do servidor Colyseus no Render
├── server/
│   ├── .env.example          # PORT + LIVEKIT_URL/API_KEY/API_SECRET
│   ├── package.json
│   └── src/
│       ├── index.js          # Express + WebSocketTransport Colyseus + /health
│       ├── OfficeRoom.js     # sala Colyseus: regras, eventos legados e tokens LiveKit
│       ├── state.js          # schema sincronizado (OfficeState, Player, Poop)
│       └── rules.js          # constantes e validações do servidor
└── client/
    ├── .env.example          # VITE_SERVER_URL
    ├── index.html
    ├── package.json
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── vite.config.ts
    ├── tsconfig.json
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── index.css
        ├── socket.ts          # cliente Colyseus + facade de eventos/helpers
        ├── store.ts           # Zustand: jogadores, chat, conexões, mídia
        ├── types.ts
        ├── media/
        │   ├── webrtc.ts      # captura local + publicação/assinatura LiveKit
        │   ├── useWebRTC.ts   # liga/desliga o ciclo LiveKit junto com a GameView
        │   ├── mediaStore.ts  # streams locais/remotos e avisos
        │   ├── RemoteAudio.tsx # <audio> remoto com mute por proximidade
        │   └── audioUnlock.ts # fallback para autoplay bloqueado
        ├── game/
        │   ├── world.ts       # piso, zonas, paredes, constantes
        │   ├── collision.ts   # colisão círculo x AABB + clique caminhável
        │   ├── seating.ts     # assentos e regras de sentar/levantar
        │   ├── knock.ts       # pancada e queda temporária
        │   ├── poop.ts        # bolo no chão
        │   ├── wave.ts        # aceno/chamada
        │   └── localState.ts  # posição do jogador local (fora do React)
        ├── hooks/
        │   ├── useSocketBridge.ts
        │   ├── useSocketConnected.ts
        │   ├── useKeyboard.ts
        │   └── useProximity.ts
        ├── scene/
        │   ├── GameCanvas.tsx
        │   ├── CameraRig.tsx
        │   ├── Ground.tsx
        │   ├── Walls.tsx
        │   ├── Decor.tsx
        │   ├── Players.tsx
        │   ├── LocalPlayer.tsx
        │   ├── RemotePlayer.tsx
        │   ├── PlayerModel.tsx
        │   ├── NameTag.tsx
        │   └── ConnectedRing.tsx
        └── ui/
            ├── JoinScreen.tsx
            ├── GameView.tsx
            ├── RoomHud.tsx
            ├── ConnectionsPanel.tsx
            ├── BottomBar.tsx
            ├── ChatPanel.tsx
            ├── CallNotice.tsx
            ├── CameraDock.tsx  # prévia própria + câmeras de quem está perto
            ├── SelfPreview.tsx  # prévia espelhada da própria câmera
            ├── ScreenShareOverlay.tsx # painel grande da tela compartilhada
            ├── MediaNotice.tsx  # avisos de permissão/autoplay
            ├── Icons.tsx
            └── Logo.tsx
```

---

## 4. Como o multiplayer funciona

O Colyseus mantém uma sala por ambiente fixo (`itarget` e `convidados`) com
estado autoritativo no schema (`OfficeState`: jogadores e bolos no chão). O
cliente entra com `joinOrCreate(sala, opções)` — `itarget` exige senha; a
validação e os erros de entrada (ex.: `MatchMakeError 525 "Senha da sala
incorreta."`) acontecem no `onJoin` do servidor.

Quedas rápidas de rede **não lotam o chat**: o servidor segura a saída por
10 segundos (`allowReconnection`). Se o cliente reconectar nesse intervalo,
mantém o mesmo `sessionId` (posição, assento, cor) sem anunciar nada. Se o SDK
desistir com a página ainda viva, o client refaz o join com o mesmo
`clientId` efêmero da página, e o servidor retoma o assento trocando o id
atomicamente (`player:rejoined`), sem mensagem de "saiu/entrou". O botão
**Sair** remove na hora (ação intencional).

Além do estado sincronizado, eventos pontuais trafegam como mensagens da sala
(com contrato compatível com a UI):

### Entrada / conexão

| Ação | Descrição |
| --- | --- |
| `joinOrCreate('itarget' ou 'convidados', { name, password?, clientId, gender, micOn, camOn, screenOn, resume? })` | Entra na sala fixa escolhida (`itarget` exige senha). O servidor responde com `init` ou recusa (ex.: senha incorreta). |
| `player:sync` | Cliente pede o estado inicial (`init`) após entrar/reconectar e ao retomar a página. |
| `player:leave` | Cliente avisa saída intencional; servidor remove o jogador e encerra a conexão. |

### Eventos do jogo (cliente → servidor)

| Mensagem | Descrição |
| --- | --- |
| `player:move` `{ x, z, rotation }` | Enviado ~15×/s; servidor atualiza o schema e repassa aos demais. |
| `player:sit` `{ seatId, x, z, rotation }` | Sentou/levantou (`seatId: null` quando de pé). |
| `player:call` `{ targetId }` | Acena para um jogador específico (com cooldown de 1,5s). |
| `player:hit` `{ targetId }` | Bate em outro jogador próximo (alcance curto); o alvo cai por 5s. |
| `player:poop` | Agacha e deixa um bolo no chão por 20s (cooldown de 1,2s). |
| `player:media` `{ micOn, camOn, screenOn }` | Estado de mic/câmera/tela dos botões da barra (a mídia em si vai pelo LiveKit). |
| `player:force-mute` `{ targetId }` | Pede para desligar o microfone de outro jogador **para todos**. |
| `rtc:token` | Solicita um token LiveKit assinado para a sala atual; resposta `{ ok, url, room, token }` ou `{ ok: false, error }`. |
| `chat:message` `{ text }` | Servidor valida e repassa para todos os jogadores da mesma sala. |

### Eventos do jogo (servidor → cliente)

| Mensagem | Descrição |
| --- | --- |
| `init` `{ self, players, poops, room }` | Estado completo ao entrar/reconectar (apenas jogadores da mesma sala). |
| `player:joined` `{ player }` | Novo jogador. |
| `player:rejoined` `{ previousId, player }` | O mesmo jogador retomou o assento; só o id mudou (sem mensagem no chat). |
| `player:moved` `{ id, x, z, rotation }` | Movimento de outro jogador. |
| `player:seated` `{ id, seatId, x, z, rotation }` | Outro jogador sentou/levantou. |
| `player:waved` `{ id, targetId }` | Um jogador acenou (todos veem a animação). |
| `player:called` `{ from, name, color }` | **Só para o alvo**: toca o som e mostra o aviso de chamada. |
| `player:knocked` `{ id, by, durationMs }` | Um jogador caiu após uma pancada (todos veem a animação). |
| `player:pooped` `{ id, poopId, x, z, durationMs }` | Um jogador agachou e deixou um bolo no chão (todos veem). |
| `poop:removed` `{ id }` | O bolo expirou após 20s e foi removido do chão. |
| `player:media` `{ id, micOn, camOn, screenOn }` | Mudança de mic/câmera/tela. |
| `player:force-mute` `{ by }` | **Só para o alvo**: desligue sua faixa de áudio (alguém silenciou seu mic). |
| `player:left` `{ id }` | Jogador saiu, caiu de vez ou foi removido. |
| `chat:message` | Mensagem de chat (ou mensagem de sistema). |

### Como o áudio/vídeo funciona

1. Ao clicar em **Entrar**, o client chama `getUserMedia` (mic + câmera) e
   conecta à sala Colyseus.
2. Quando a `GameView` monta, o client pede um token LiveKit ao servidor via
   `rtc:token` (a identidade é o `sessionId` do jogador; a sala é
   `icav-<sala>`).
3. O client conecta ao LiveKit e publica três faixas possíveis:
   `Microphone` (áudio processado ou cru), `Camera` e `ScreenShare`.
4. Todos assinam as faixas remotas (`autoSubscribe`), mas a regra de
   proximidade é aplicada no client:
   - **Áudio**: cada jogador tem um `<audio>` remoto; ele só é desmutado
     quando vocês estão dentro do raio de proximidade **ou** na mesma zona
     privada. Fora disso o som continua tocando em silêncio (mute), então
     aproximar é instantâneo.
   - **Vídeo**: as câmeras dos outros jogadores aparecem em cartões no canto
     inferior esquerdo, imediatamente acima da sua prévia. Um cartão só aparece
     quando o jogador está com a câmera ligada **e** dentro do raio de
     proximidade **ou** da mesma zona privada; ao se afastar, ele some.
5. **Tela**: `getDisplayMedia` captura a tela e publica uma faixa
   `ScreenShare` separada no LiveKit. A UI (`CameraDock`/`ScreenShareOverlay`)
   só exibe a tela de quem está por perto/na mesma zona; quem está longe
   continua vendo a câmera. Quem recebe a tela vê um painel ampliado, com
   opção de tela cheia.
6. **Desligar a câmera** despublica a faixa de vídeo e encerra a captura local
   (`track.stop()`), liberando o dispositivo e apagando a luz física da webcam.
   Ao religar, uma nova faixa é capturada e publicada.
7. O `<audio>` remoto começa **mudo** (autoplay mudo é sempre permitido) e só
   é desmutado depois que o `play()` é aceito. Assim o falso aviso de áudio
   bloqueado não aparece; se o navegador realmente bloquear, surge o botão
   **"Clique para ativar"**, que também é liberado por qualquer clique/tecla.
8. Se a conexão com o LiveKit cair, o `livekit-client` tenta reconectar
   automaticamente; se a sala Colyseus cair, o client retoma o assento e
   reobtém o token LiveKit com a mesma identidade.
9. O botão **Áudio** abre um painel com o **volume geral dos outros
   jogadores** (aplicado a todos os `<audio>` remotos e salvo no
   `localStorage`) e a opção **Remover ruído**. Ela combina a supressão
   nativa do navegador (`applyConstraints`) com um **noise gate real** no
   áudio enviado: antes de chegar ao LiveKit, o microfone passa por um
   high-pass + gate implementado em `AudioWorklet` (fecha em silêncio quando
   o nível fica abaixo de −40 dBFS), publicado por uma faixa `LocalAudioTrack`
   processada. As mesmas restrições valem para a captura de fallback (áudio
   sem câmera).
10. No painel **"Conectado com…"**, cada jogador tem um **slider de volume
    individual**, um **botão de alto-falante** (muta só para você) e um
    **botão de microfone** (desliga o mic dele para todos). O volume final é
    o volume geral multiplicado pelo individual; em 0% (ou mutado no
    alto-falante), aquela pessoa fica muda para você sem alterar os demais —
    desmutar volta ao volume anterior. O botão de microfone envia
    `player:force-mute`; o servidor marca `micOn=false`, avisa a sala e o
    cliente do alvo desliga a faixa de áudio de verdade (o alvo pode religar
    depois pelo próprio botão). O ajuste de volume é salvo no `localStorage`
    **pelo nome** (sem diferenciar maiúsculas ou espaços extras), então
    continua valendo depois de recarregar e em novas conexões. Jogadores com o
    mesmo nome compartilham o ajuste.

---

## 5. Ajustes rápidos

- **Velocidade / raio de proximidade / tamanho do piso**: `client/src/game/world.ts`.
- **Posição e tamanho das zonas/paredes**: `client/src/game/world.ts` (a mesma
  lista alimenta colisão e renderização).
- **Cores da grade e do piso**: `COLORS` em `client/src/game/world.ts`.
- **Tamanho dos cartões de câmera**: classes `w-28 sm:w-36` em
  `client/src/ui/CameraDock.tsx`.
- **Painel da tela compartilhada**: `client/src/ui/ScreenShareOverlay.tsx`.
- **Captura de câmera/tela e publicação LiveKit**: `client/src/media/webrtc.ts`.
- **Noise gate (limiar/tempo de espera)**: constantes `NOISE_GATE_OPEN_DB` e
  `NOISE_GATE_HOLD_MS` em `client/src/media/webrtc.ts`.
- **LiveKit**: configure `LIVEKIT_URL`, `LIVEKIT_API_KEY` e
  `LIVEKIT_API_SECRET` no `server/.env` (ou no Render). Em produção use a URL
  `wss://` e as chaves do seu projeto LiveKit.
- **Porta do servidor**: variável `PORT` (ex.: `PORT=4000 npm run dev`).
- **URL do servidor no client**: crie `client/.env` com
  `VITE_SERVER_URL=http://192.168.0.10:3001`.

---

## 6. Problemas comuns com áudio/vídeo

| Sintoma | Causa provável / solução |
| --- | --- |
| Não aparece o pedido de permissão | O navegador já bloqueou o site. Clique no cadeado da barra de endereço e libere microfone/câmera; recarregue. |
| Aviso de "endereço não seguro" | Você abriu por IP HTTP. Use `localhost` ou HTTPS (obrigatório para `getUserMedia`). |
| Áudio/vídeo não conecta | Verifique se o `livekit-server` está rodando e se `LIVEKIT_URL`/`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET` no servidor conferem com o servidor LiveKit. Em outra máquina, `LIVEKIT_URL` não pode ser `localhost`. |
| Áudio mudo mesmo perto | Verifique se o outro jogador não está "mudo" (badge na etiqueta). Confira também o volume da aba/sistema. |
| Botão "Clique para ativar" apareceu | Política de autoplay. Clique em qualquer lugar da página (ou no botão) para liberar o som; o aviso some sozinho. |
| Câmera não aparece | Confira se ela está ligada no botão da barra inferior e se nenhum outro app está usando o dispositivo. |
| A luz da webcam continua acesa | Desligar a câmera encerra a captura com `track.stop()`. Se a luz persistir, verifique se outro aplicativo está usando a câmera. |

---

## 7. Limitações conhecidas (MVP)

- Estado em memória no servidor: reiniciar o processo derruba as salas.
- No plano free do Render o servidor hiberna após inatividade; a primeira
  conexão pode levar ~1 minuto (o app avisa e o client reconecta sozinho).
- Sem autenticação, sem persistência e sem gravação.
- A mídia depende de um servidor LiveKit acessível por todos os jogadores
  (LiveKit Cloud ou self-hosted). O servidor Colyseus só emite os tokens.
- A colisão usa AABBs e movimento eixo a eixo (sem pathfinding por grafo);
  é suficiente para salas abertas e desliza bem nas paredes.

---

## 8. Deploy: client na Vercel + servidor no Render + LiveKit

O client é estático e vai bem na Vercel. O servidor **não pode ir para a
Vercel**: as funções serverless não mantêm conexão WebSocket persistente nem
o estado da sala. Por isso o servidor Colyseus fica no Render, e a mídia fica
no LiveKit.

### 8.1 Servidor no Render

1. No Render: **New → Blueprint** e selecione este repositório. O
   [`render.yaml`](./render.yaml) já cria o web service com root `server`,
   build `npm ci`, start `npm start` e health check em `/health`.
   (Alternativa manual: **New → Web Service**, com esses mesmos valores.)
2. Configure as variáveis do LiveKit no serviço (o `render.yaml` já pede):
   ```
   LIVEKIT_URL = wss://SEU-PROJETO.livekit.cloud
   LIVEKIT_API_KEY = ...
   LIVEKIT_API_SECRET = ...
   ```
3. Quando o deploy terminar, anote a URL pública, por exemplo
   `https://echocav-server.onrender.com`.
4. Confirme: abra `https://echocav-server.onrender.com/health` — deve
   responder `{"ok":true,"livekit":true,...}`.

> O plano free hiberna após ~15 min sem acesso. A primeira conexão depois
> disso pode levar ~1 minuto; a tela de entrada avisa e o client reconecta
> sozinho.

### 8.2 LiveKit (mídia)

Use o **LiveKit Cloud** (mais simples) ou hospede um `livekit-server` próprio.
Em qualquer caso, o servidor do Render precisa da URL `wss://` e das chaves
(`LIVEKIT_API_KEY`/`LIVEKIT_API_SECRET`) do mesmo projeto, e o navegador
precisa conseguir alcançar essa URL (WebSocket + UDP/TCP conforme o provedor).

### 8.3 Client na Vercel

1. Na Vercel: **Add New → Project** e importe o repositório.
2. **Root Directory:** `client` (importante — a raiz do repo não é o app).
3. Framework: **Vite** (detectado). Build: `npm run build`. Output: `dist`.
4. Em **Environment Variables**, adicione:
   ```
   VITE_SERVER_URL = https://echocav-server.onrender.com
   ```
5. Faça o deploy.

> O Vite embute `VITE_SERVER_URL` no bundle em tempo de build. Se trocar a URL
> do backend, é preciso **redeploy** (não basta salvar a variável).

### 8.4 Checklist de validação

- [ ] `https://SEU-SERVICO.onrender.com/health` responde em **HTTPS** com
      `ok` e `livekit` verdadeiros.
- [ ] `VITE_SERVER_URL` começa com `https://` (com `http://` o navegador
      bloqueia por mixed content).
- [ ] `LIVEKIT_URL` começa com `wss://` em produção e as chaves conferem.
- [ ] Duas abas no domínio da Vercel: os avatares aparecem, as câmeras surgem
      ao chegar perto, o áudio libera na mesma hora e a tela compartilhada
      aparece para quem está perto.
- [ ] O navegador pede permissão de mic/câmera (a Vercel já entrega HTTPS).

### 8.5 Custos e limites

- Vercel Hobby + Render free atendem o app, com a hibernação citada. O
  LiveKit pode ter custo conforme o plano/uso.
- A sala vive na memória de **uma** instância do Render; não escale para
  múltiplas instâncias sem um adaptador de estado (ex.: Redis) — cada uma
  teria jogadores diferentes.
- O tráfego de mídia passa pelo LiveKit (SFU), e não diretamente entre os
  navegadores.
