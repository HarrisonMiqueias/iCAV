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
- **Multiplayer em tempo real** com Socket.io (posição, rotação, nome, mic/câmera e chat).
- **Áudio e vídeo reais (WebRTC P2P)**: microfone e câmera são capturados pelo navegador e transmitidos direto entre os jogadores. As câmeras de quem está por perto aparecem em cartões ao lado/acima da sua própria prévia (só com a câmera ligada); o áudio é liberado por **proximidade/zona**.
- **Compartilhamento de tela com privacidade por proximidade**: a tela só é enviada para quem está no raio de proximidade **ou** na mesma zona privada. Quem recebe vê a tela em um painel grande (com botão de tela cheia); quem está longe continua recebendo a câmera, mas não vê a miniatura.
- **Proximidade**: anel brilhante nos avatares e painel "Conectado com…" quando dois jogadores estão perto **ou** na mesma zona privada.
- Barra inferior estilo Gather: **mutar mic**, **ligar/desligar câmera**, **compartilhar tela**, **volume geral/redução de ruído**, **chat lateral** e **sair para a tela de login**. O painel "Conectado com…" tem **volume individual**, **mute local** e **botão para silenciar o microfone do jogador para todos**.

---

## 1. Requisitos

- Node.js 18+ (testado com Node 22)
- npm 9+

## 2. Instalação

Abra **dois terminais** na raiz do projeto.

### Terminal 1 — servidor

```bash
cd server
npm install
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
> Tunnel etc.) ou configure TLS no Vite/Express.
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
├── render.yaml               # blueprint: deploy do servidor no Render
├── server/
│   ├── package.json
│   └── src/index.js          # Express + Socket.io + estado dos jogadores
└── client/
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
        ├── socket.ts          # singleton Socket.io + helpers de envio
        ├── store.ts           # Zustand: jogadores, chat, conexões, mídia
        ├── types.ts
        ├── media/
        │   ├── webrtc.ts      # getUserMedia + RTCPeerConnection + sinalização
        │   ├── useWebRTC.ts   # liga/desliga o WebRTC junto com a GameView
        │   ├── mediaStore.ts  # streams locais/remotos e avisos
        │   ├── RemoteAudio.tsx # <audio> remoto com mute por proximidade
        │   └── audioUnlock.ts # fallback para autoplay bloqueado
        ├── game/
        │   ├── world.ts       # piso, zonas, paredes, constantes
        │   ├── collision.ts   # colisão círculo x AABB + clique caminhável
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
            ├── CameraDock.tsx  # prévia própria + câmeras de quem está perto
            ├── SelfPreview.tsx  # prévia espelhada da própria câmera
            ├── ScreenShareOverlay.tsx # painel grande da tela compartilhada
            ├── MediaNotice.tsx  # avisos de permissão/autoplay
            ├── Icons.tsx
            └── Logo.tsx
```

---

## 4. Como o multiplayer funciona

Quedas rápidas de rede **não lotam o chat**: o servidor segura a saída por
10 segundos e o cliente envia um `clientId` efêmero da página. Se o socket
reconectar nesse intervalo, o jogador retoma o assento, a cor e a posição, e
nenhuma mensagem de "saiu/entrou" é gerada. O botão **Sair** remove na hora
(ação intencional).

| Evento (cliente → servidor) | Descrição |
| --- | --- |
| `player:join` `{ name, room, password?, clientId, gender, micOn, camOn, screenOn, resume? }` | Entra na sala escolhida (`itarget` exige senha; `convidados` é aberta); servidor responde com `init` ou recusa com erro. |
| `player:move` `{ x, z, rotation }` | Enviado ~15×/s; servidor repassa aos demais. |
| `player:sit` `{ seatId, x, z, rotation }` | Sentou/levantou (`seatId: null` quando de pé); servidor repassa aos demais. |
| `player:call` `{ targetId }` | Acena para um jogador específico (com cooldown de 1,5s). |
| `player:hit` `{ targetId }` | Bate em outro jogador próximo (alcance curto); o alvo cai por 5s. |
| `player:poop` | Agacha e deixa um bolo no chão por 20s (cooldown de 1,2s). |
| `player:media` `{ micOn, camOn, screenOn }` | Estado de mic/câmera/tela (a mídia vai via WebRTC). |
| `player:force-mute` `{ targetId }` | Pede para desligar o microfone de outro jogador **para todos**. |
| `rtc:signal` `{ to, data }` | Oferta/resposta/candidato ICE; servidor repassa só para `to`. |
| `chat:message` `{ text }` | Servidor valida e repassa para todos os jogadores da mesma sala. |

| Evento (servidor → cliente) | Descrição |
| --- | --- |
| `session` `{ id }` | ID do socket (debug). |
| `init` `{ self, players, room }` | Estado completo ao entrar/reconectar (apenas jogadores da mesma sala). |
| `player:joined` `{ player }` | Novo jogador. |
| `player:rejoined` `{ previousId, player }` | O mesmo jogador reconectou; só o id do socket mudou (sem mensagem no chat). |
| `player:moved` `{ id, x, z, rotation }` | Movimento de outro jogador. |
| `player:seated` `{ id, seatId, x, z, rotation }` | Outro jogador sentou/levantou. |
| `player:waved` `{ id, targetId }` | Um jogador acenou (todos veem a animação). |
| `player:called` `{ from, name, color }` | **Só para o alvo**: toca o som e mostra o aviso de chamada. |
| `player:knocked` `{ id, by, durationMs }` | Um jogador caiu após uma pancada (todos veem a animação). |
| `player:pooped` `{ id, poopId, x, z, durationMs }` | Um jogador agachou e deixou um bolo no chão (todos veem). |
| `poop:removed` `{ id }` | O bolo expirou após 20s e foi removido do chão. |
| `player:media` `{ id, micOn, camOn, screenOn }` | Mudança de mic/câmera/tela. |
| `player:force-mute` `{ by }` | Só para o alvo: desligue sua faixa de áudio (alguém silenciou seu mic). |
| `rtc:signal` `{ from, data }` | Sinal WebRTC de outro jogador. |
| `player:left` `{ id }` | Jogador saiu. |
| `chat:message` | Mensagem de chat (ou mensagem de sistema). |

### Batalha Naval (1×1)

Jogo multiplayer embutido no escritório: **8×8**, 5 navios (porta-aviões,
encouraçado, cruzador, submarino e destroyer). O desafio é feito pelo botão de
navio no painel **"Conectado com…"**. O servidor guarda as frotas, valida o
posicionamento e resolve cada tiro — nenhum cliente recebe a frota do outro.
Acertou, joga de novo; errou, passa a vez. Vence quem afundar toda a frota
adversária. A partida é encerrada se um dos dois sair da sala ou reconectar.

| Evento (cliente → servidor) | Descrição |
| --- | --- |
| `battleship:invite` `{ targetId }` | Desafia um jogador da mesma sala. |
| `battleship:invite-response` `{ fromId, accept }` | Aceita ou recusa o convite. |
| `battleship:invite-cancel` `{ targetId }` | Cancela um convite ainda pendente. |
| `battleship:place` `{ matchId, ships }` | Envia a frota posicionada (validada no servidor). |
| `battleship:fire` `{ matchId, x, y }` | Atira em uma célula do tabuleiro inimigo (só no seu turno). |
| `battleship:leave` | Abandona a partida atual (vitória do oponente). |

| Evento (servidor → cliente) | Descrição |
| --- | --- |
| `battleship:invited` `{ fromId, name, color }` | Alguém desafiou você. |
| `battleship:invite-cancelled` `{ fromId }` | O desafiante cancelou o convite. |
| `battleship:invite-declined` `{ byId, name }` | O convite enviado foi recusado. |
| `battleship:start` `{ matchId, selfId, opponent, size, ships }` | Partida criada; começa o posicionamento. |
| `battleship:placed` `{ matchId }` | Sua frota foi aceita. |
| `battleship:ready` `{ matchId, turn }` | Os dois posicionaram; começa o turno de `turn`. |
| `battleship:shot` `{ matchId, by, x, y, result, sunkShip, turn, winnerId }` | Resultado de um tiro (`miss`, `hit` ou `sunk`) para os dois lados. |
| `battleship:aborted` `{ matchId, reason, winnerId }` | Partida encerrada (saída, reconexão ou desistência). |

### Como o áudio/vídeo funciona

1. Ao clicar em **Entrar**, o client chama `getUserMedia` (mic + câmera).
2. O servidor só faz a **sinalização** (`rtc:signal`): troca SDP e candidatos ICE.
3. Para cada outro jogador, é aberta uma `RTCPeerConnection` P2P. O lado com o
   menor `socket.id` cria a oferta (evita glare).
4. **Vídeo**: as câmeras dos outros jogadores aparecem em cartões no canto
   inferior esquerdo, imediatamente acima da sua prévia. Um cartão só aparece
   quando o jogador está com a câmera ligada **e** dentro do raio de
   proximidade **ou** da mesma zona privada; ao se afastar, ele some.
5. **Áudio**: cada jogador tem um `<audio>` remoto; ele só é desmutado quando
   vocês estão dentro do raio de proximidade **ou** na mesma zona privada.
   Fora disso o som continua tocando em silêncio (mute), então aproximar é
   instantâneo.
6. **Tela**: `getDisplayMedia` captura a tela, mas a faixa só é trocada nas
   conexões de quem está por perto (`replaceTrack`, sem renegociar o SDP).
   Quem está longe continua recebendo a câmera. Quem recebe a tela vê um
   painel ampliado, com opção de tela cheia.
7. **Desligar a câmera** encerra a faixa (`track.stop()`), liberando o
   dispositivo e apagando a luz física da webcam. Ao religar, uma nova faixa
   é capturada e reinserida nas conexões.
8. O `<audio>` remoto começa **mudo** (autoplay mudo é sempre permitido) e só
   é desmutado depois que o `play()` é aceito. Assim o falso aviso de áudio
   bloqueado não aparece; se o navegador realmente bloquear, surge o botão
   **"Clique para ativar"**, que também é liberado por qualquer clique/tecla.
9. Se o ICE cair (`disconnected`/`failed`), o app tenta **ICE restart** e, se
   ainda não voltar, **recria a `RTCPeerConnection` automaticamente** — o mesmo
   efeito de sair e entrar na sala, sem precisar fazer nada.
10. O botão **Áudio** abre um painel com o **volume geral dos outros
    jogadores** (aplicado a todos os `<audio>` remotos e salvo no
    `localStorage`) e a opção **Remover ruído**. Ela combina a supressão
    nativa do navegador (`applyConstraints`) com um **noise gate real** no
    áudio enviado: antes de chegar aos peers, o microfone passa por um
    high-pass + gate implementado em `AudioWorklet` (fecha em silêncio quando
    o nível fica abaixo de −40 dBFS). As mesmas restrições valem para a
    captura de fallback (áudio sem câmera).
11. No painel **"Conectado com…"**, cada jogador tem um **slider de volume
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
- **Captura de câmera/tela**: `client/src/media/webrtc.ts`.
- **Noise gate (limiar/tempo de espera)**: constantes `NOISE_GATE_OPEN_DB` e
  `NOISE_GATE_HOLD_MS` em `client/src/media/webrtc.ts`.
- **Servidores STUN**: `ICE_SERVERS` em `client/src/media/webrtc.ts`.
- **TURN**: configure `VITE_TURN_URL`, `VITE_TURN_USERNAME` e
  `VITE_TURN_CREDENTIAL` no `client/.env` (ou na Vercel). É o que permite
  atravessar NAT simétrico/CGNAT e recuperar a mídia quando a rede muda.
- **Porta do servidor**: variável `PORT` (ex.: `PORT=4000 npm run dev`).
- **URL do servidor no client**: crie `client/.env` com
  `VITE_SERVER_URL=http://192.168.0.10:3001`.

---

## 6. Problemas comuns com áudio/vídeo

| Sintoma | Causa provável / solução |
| --- | --- |
| Não aparece o pedido de permissão | O navegador já bloqueou o site. Clique no cadeado da barra de endereço e libere microfone/câmera; recarregue. |
| Aviso de "endereço não seguro" | Você abriu por IP HTTP. Use `localhost` ou HTTPS (obrigatório para `getUserMedia`). |
| Áudio mudo mesmo perto | Verifique se o outro jogador não está "mudo" (badge na etiqueta). Confira também o volume da aba/sistema. |
| Botão "Clique para ativar" apareceu | Política de autoplay. Clique em qualquer lugar da página (ou no botão) para liberar o som; o aviso some sozinho. |
| Áudio para nos dois sentidos e volta ao sair/entrar | Falha de ICE/NAT. O app já tenta recuperar sozinho; se acontecer sempre, configure um TURN. |
| Vídeo não conecta entre redes diferentes | NAT restritivo. Configure um servidor TURN (`VITE_TURN_*`). |
| Câmera não aparece | Confira se ela está ligada no botão da barra inferior e se nenhum outro app está usando o dispositivo. |
| A luz da webcam continua acesa | Desligar a câmera encerra a faixa com `track.stop()`. Se a luz persistir, verifique se outro aplicativo está usando a câmera. |

---

## 7. Limitações conhecidas (MVP)

- Estado em memória no servidor: reiniciar o processo derruba a sala.
- No plano free do Render o servidor hiberna após inatividade; a primeira
  conexão pode levar ~1 minuto (o app avisa e o Socket.io reconecta sozinho).
- Sem autenticação, sem persistência e sem gravação.
- Conexões P2P usam STUN público por padrão; redes com NAT simétrico exigem um
  TURN (configurável por `VITE_TURN_*`).
- Sala pequena: uma `RTCPeerConnection` por par. Para dezenas de jogadores,
  seria necessário um SFU (LiveKit, mediasoup etc.).
- A colisão usa AABBs e movimento eixo a eixo (sem pathfinding por grafo);
  é suficiente para salas abertas e desliza bem nas paredes.

---

## 8. Deploy: client na Vercel + servidor no Render

O client é estático e vai bem na Vercel. O servidor **não pode ir para a
Vercel**: as funções serverless não mantêm conexão WebSocket nem o estado da
sala. Por isso o Socket.io fica no Render.

### 8.1 Servidor no Render

1. No Render: **New → Blueprint** e selecione este repositório. O
   [`render.yaml`](./render.yaml) já cria o web service com root `server`,
   build `npm ci`, start `npm start` e health check em `/health`.
   (Alternativa manual: **New → Web Service**, com esses mesmos valores.)
2. Quando o deploy terminar, anote a URL pública, por exemplo
   `https://echocav-server.onrender.com`.
3. Confirme: abra `https://echocav-server.onrender.com/health` — deve
   responder `{"ok":true,"players":0}`.

> O plano free hiberna após ~15 min sem acesso. A primeira conexão depois
> disso pode levar ~1 minuto; a tela de entrada avisa e o Socket.io reconecta
> sozinho.

### 8.2 Client na Vercel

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

### 8.3 Checklist de validação

- [ ] `https://SEU-SERVICO.onrender.com/health` responde em **HTTPS**.
- [ ] `VITE_SERVER_URL` começa com `https://` (com `http://` o navegador
      bloqueia por mixed content).
- [ ] Duas abas no domínio da Vercel: os avatares aparecem, as câmeras surgem
      ao chegar perto e o áudio libera na mesma hora.
- [ ] O navegador pede permissão de mic/câmera (a Vercel já entrega HTTPS).
- [ ] Se o vídeo/áudio não conectar entre redes diferentes, configure um
      **TURN** (`VITE_TURN_*`) — STUN sozinho não atravessa NAT simétrico.

### 8.4 Custos e limites

- Vercel Hobby + Render free atendem este MVP, com a hibernação citada.
- A sala vive na memória de **uma** instância do Render; não escale para
  múltiplas instâncias sem um adaptador de estado (ex.: Redis) — cada uma
  teria jogadores diferentes.
- WebRTC é P2P: a Vercel/Render só transportam a sinalização, não a mídia.
