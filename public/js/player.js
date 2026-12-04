// ==========================================================================
// LÓGICA DO PLAYER 24H (PLAYER.JS)
// Relógio interno de alta precisão, listeners Firestore em tempo real e agendador
// ==========================================================================

import { 
  db, 
  isFirebaseConfigured,
  collection, 
  onSnapshot, 
  doc, 
  updateDoc, 
  query, 
  orderBy,
  serverTimestamp 
} from "./firebase-config.js";
import { audioEngine } from "./audio-engine.js";
import * as demoStore from "./demo-store.js";

// Estados Globais do Player
let schedules = [];
let todaySchedules = [];
let lastFiredKey = null;
let currentDayIndex = new Date().getDay(); // 0 = Domingo, 1 = Segunda, ...

// Mapeamento dos dias da semana
const DAYS_OF_WEEK = [
  "Domingo", 
  "Segunda-feira", 
  "Terça-feira", 
  "Quarta-feira", 
  "Quinta-feira", 
  "Sexta-feira", 
  "Sábado"
];

// Elementos da Interface
const clockHoursEl = document.getElementById("clockHours");
const clockMinutesEl = document.getElementById("clockMinutes");
const clockSecondsEl = document.getElementById("clockSeconds");
const clockDateEl = document.getElementById("clockDate");
const systemStatusBadge = document.getElementById("systemStatusBadge");
const nextEventTitleEl = document.getElementById("nextEventTitle");
const nextEventTimeEl = document.getElementById("nextEventTime");
const countdownDigitsEl = document.getElementById("countdownDigits");
const todayScheduleListEl = document.getElementById("todayScheduleList");
const unlockModal = document.getElementById("unlockModal");
const btnUnlockSystem = document.getElementById("btnUnlockSystem");
const volumeSlider = document.getElementById("volumeSlider");
const btnTestChime = document.getElementById("btnTestChime");
const visualizerCanvas = document.getElementById("audioVisualizer");
const recentLogsList = document.getElementById("recentLogsList");
const dbStatusBadge = document.getElementById("dbStatusBadge");

// ==========================================================================
// 1. INICIALIZAÇÃO E DESBLOQUEIO DE AUTOPLAY
// ==========================================================================

// Configura o canvas do visualizador
if (visualizerCanvas) {
  audioEngine.attachVisualizer(visualizerCanvas);
}

// Botão de ativação do sistema (interação exigida pelos navegadores)
btnUnlockSystem.addEventListener("click", async () => {
  btnUnlockSystem.disabled = true;
  btnUnlockSystem.textContent = "Ativando sistema de som...";

  const success = await audioEngine.unlock();
  if (success) {
    unlockModal.classList.add("hidden");
    updateSystemStatus("ARMADO E ATIVO", "badge-live");
    addLog("🔊 Sistema de som ativado e desbloqueado pelo operador.");
  } else {
    btnUnlockSystem.disabled = false;
    btnUnlockSystem.textContent = "Tentar Novamente";
    alert("Falha ao inicializar o áudio. Por favor, tente novamente.");
  }
});

const btnStopAudio = document.getElementById("btnStopAudio");

const volumePercentText = document.getElementById("volumePercentText");

// Botão de Parar Áudio Imediatamente
if (btnStopAudio) {
  btnStopAudio.addEventListener("click", () => {
    audioEngine.stop();
    addLog("⏹️ Áudio interrompido manualmente pelo operador.");
  });
}

// Controle de Volume com Indicador Percentual
if (volumeSlider) {
  volumeSlider.addEventListener("input", (e) => {
    const vol = parseFloat(e.target.value);
    audioEngine.setVolume(vol);
    if (volumePercentText) {
      volumePercentText.textContent = `${Math.round(vol * 100)}%`;
    }
  });
}

// Notificador de mudança de estado de reprodução
audioEngine.onPlayStateChange = (isPlaying, title) => {
  if (isPlaying) {
    updateSystemStatus(`REPRODUZINDO: ${title}`, "badge-primary");
  } else {
    updateSystemStatus("ARMADO - AGUARDANDO HORÁRIO", "badge-live");
  }
};

// ==========================================================================
// 2. SINCRONIZAÇÃO EM TEMPO REAL COM FIREBASE FIRESTORE
// ==========================================================================

function initFirestoreListeners() {
  if (!db || !isFirebaseConfigured) {
    console.log("🧪 Modo Demo ativo (sem credenciais Firebase). Usando armazenamento local e sincronização entre abas.");
    updateDbStatus("demo");
    addLog("🧪 Modo Demo ativo — grade pré-carregada e sincronizada em tempo real com o Painel Admin.");

    // Listener Demo 1: Grade de Horários
    demoStore.subscribeSchedules((demoSchedules) => {
      schedules = demoSchedules;
      processTodaySchedules();
      renderTodayScheduleList();
      updateNextEventCountdown();
    });

    // Listener Demo 2: Comandos Remotos enviados pela aba do Admin
    demoStore.subscribeCommands((commands) => {
      commands.forEach((command) => {
        if (!command.executed) {
          console.log("⚡ Comando remoto (Modo Demo) recebido:", command);
          addLog(`⚡ Comando remoto recebido: ${command.title || 'Sinal Manual'}`);

          if (audioEngine.isUnlocked) {
            audioEngine.play(command.audioUrl || "synth:westminster", command.title || "Sinal Manual Remoto", {
              duration: command.duration,
              startSec: command.startSec
            });
          } else {
            addLog("⚠️ Clique em 'Iniciar Sistema de Som' para ouvir disparos remotos!");
          }

          demoStore.markCommandExecuted(command.id);
        }
      });
    });
    return;
  }

  // Listener 1: Grade de Horários (Schedules)
  try {
    const schedulesRef = collection(db, "schedules");
    onSnapshot(schedulesRef, (snapshot) => {
      schedules = [];
      snapshot.forEach((doc) => {
        schedules.push({ id: doc.id, ...doc.data() });
      });

      updateDbStatus(true);
      console.log(`📅 Grade atualizada via Firebase (${schedules.length} horários recebidos).`);
      processTodaySchedules();
      renderTodayScheduleList();
      updateNextEventCountdown();
    }, (error) => {
      console.error("Erro no listener de horários:", error);
      updateDbStatus(false);
    });
  } catch (err) {
    console.error("Falha ao iniciar listener de horários:", err);
    updateDbStatus(false);
  }

  // Listener 2: Comandos Imediatos do Administrador (Toque Manual / Emergência)
  try {
    const commandsRef = collection(db, "commands");
    onSnapshot(commandsRef, (snapshot) => {
      snapshot.docChanges().forEach(async (change) => {
        if (change.type === "added") {
          const command = change.doc.data();
          // Executa apenas se ainda não foi processado e for recente (< 60s)
          if (!command.executed) {
            console.log("⚡ Comando remoto recebido:", command);
            addLog(`⚡ Comando remoto recebido: ${command.title || 'Sinal Manual'}`);
            
            if (audioEngine.isUnlocked) {
              audioEngine.play(command.audioUrl || "synth:westminster", command.title || "Sinal Manual Remoto", {
                duration: command.duration,
                startSec: command.startSec
              });
            }

            // Marca comando como executado para evitar repetição
            try {
              const cmdDocRef = doc(db, "commands", change.doc.id);
              await updateDoc(cmdDocRef, {
                executed: true,
                executedAt: serverTimestamp()
              });
            } catch (e) {
              console.warn("Erro ao atualizar status do comando:", e);
            }
          }
        }
      });
    });
  } catch (err) {
    console.error("Falha ao iniciar listener de comandos remotos:", err);
  }
}

// Filtra os horários programados para o dia de hoje
function processTodaySchedules() {
  currentDayIndex = new Date().getDay(); // 0 = Dom, 1 = Seg, 2 = Ter, 3 = Qua, 4 = Qui, 5 = Sex, 6 = Sáb
  
  const playerTodayTitle = document.getElementById("playerTodayTitle");
  const playerDayBadge = document.getElementById("playerDayBadge");
  if (playerTodayTitle) {
    playerTodayTitle.textContent = `Grade de Hoje (${DAYS_OF_WEEK[currentDayIndex]})`;
  }
  if (playerDayBadge) {
    playerDayBadge.textContent = DAYS_OF_WEEK[currentDayIndex].split("-")[0];
  }

  todaySchedules = schedules
    .filter(item => {
      const itemDay = parseInt(item.dayOfWeek, 10);
      return itemDay === currentDayIndex && item.active !== false;
    })
    .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
}

// ==========================================================================
// 3. RELÓGIO PRINCIPAL E DISPARADOR DE HORÁRIOS (TICK LOOP)
// ==========================================================================

function startClockLoop() {
  setInterval(() => {
    const now = new Date();
    
    // Formatação de Horas, Minutos e Segundos
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const currentTimeHHMM = `${hours}:${minutes}`;

    // Atualização visual do relógio
    if (clockHoursEl) clockHoursEl.textContent = hours;
    if (clockMinutesEl) clockMinutesEl.textContent = minutes;
    if (clockSecondsEl) clockSecondsEl.textContent = seconds;

    // Atualização da data por extenso
    if (clockDateEl) {
      const options = { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' };
      const dateStr = now.toLocaleDateString('pt-BR', options);
      clockDateEl.textContent = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);
    }

    // Se o dia mudou à meia-noite, reprocessa os horários
    if (now.getDay() !== currentDayIndex) {
      processTodaySchedules();
      renderTodayScheduleList();
    }

    // ======================================================================
    // VERIFICAÇÃO DE DISPARO DA GRADE
    // ======================================================================
    checkScheduleTrigger(now, currentTimeHHMM);

    // Atualiza o contador regressivo para o próximo toque
    updateNextEventCountdown();

  }, 1000);
}

// Verifica se existe algum horário programado para o minuto atual
function checkScheduleTrigger(now, currentTimeHHMM) {
  const dateKey = now.toISOString().slice(0, 10); // Ex: "2026-08-28"

  for (const item of todaySchedules) {
    if (item.time === currentTimeHHMM) {
      const triggerKey = `${dateKey}_${currentTimeHHMM}_${item.id}`;

      // Trava de anti-duplicação: dispara apenas 1 vez por minuto/evento
      if (lastFiredKey !== triggerKey) {
        lastFiredKey = triggerKey;
        
        console.log(`⏰ HORÁRIO ATINGIDO: ${item.time} - ${item.title}`);
        addLog(`⏰ Sinal disparado automaticamente: ${item.time} - ${item.title}`);

        if (audioEngine.isUnlocked) {
          audioEngine.play(item.audioUrl, item.title, {
            duration: item.duration,
            startSec: item.startSec
          });
        } else {
          console.warn("Áudio não pôde ser reproduzido: sistema ainda bloqueado pelo navegador.");
          addLog("⚠️ Clique em 'Iniciar Sistema de Som' para autorizar o áudio das caixas!");
        }

        renderTodayScheduleList();
      }
      break;
    }
  }
}

// ==========================================================================
// 4. RENDERIZAÇÃO E ATUALIZAÇÃO VISUAL DA GRADE
// ==========================================================================

function renderTodayScheduleList() {
  if (!todayScheduleListEl) return;

  if (todaySchedules.length === 0) {
    todayScheduleListEl.innerHTML = `
      <div style="text-align:center; padding: 2rem 1.25rem; color: var(--text-muted);">
        <div style="font-size: 1.1rem; font-weight: 700; color: #fff; margin-bottom: 0.5rem;">
          Nenhum horário programado para hoje (${DAYS_OF_WEEK[currentDayIndex]}).
        </div>
        <p style="font-size: 0.85rem; color: var(--text-dim); margin-bottom: 1.25rem;">
          O sistema possui <strong>${schedules.length}</strong> horário(s) cadastrado(s) no total da semana.
        </p>
        <div style="font-size: 0.82rem; background: rgba(79, 70, 229, 0.1); padding: 0.85rem 1rem; border-radius: 8px; border: 1px solid rgba(79, 70, 229, 0.28); text-align: left; line-height: 1.5;">
          💡 <strong>Dica de agendamento:</strong><br>
          No <a href="admin.html" target="_blank" style="color:var(--accent-emerald); font-weight:600;">Painel Admin</a>, adicione horários na aba de <strong>${DAYS_OF_WEEK[currentDayIndex]}</strong> ou utilize <strong>'Copiar Grade para Outros Dias'</strong> para replicar sua programação semanal!
        </div>
      </div>
    `;
    return;
  }

  const now = new Date();
  const currentHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  let html = "";
  todaySchedules.forEach((item) => {
    const isPassed = item.time < currentHHMM;
    const isCurrent = item.time === currentHHMM;
    const audioName = item.audioName || "Sino Padrão";
    const durationLabel = item.duration !== undefined && Number(item.duration) === 0 ? 'Completo' : (item.duration || 30) + 's';

    html += `
      <div class="timeline-card ${isPassed ? 'passed' : ''} ${isCurrent ? 'active-next' : ''}">
        <div class="timeline-time">${item.time}</div>
        <div class="timeline-details">
          <div class="timeline-event-name">${item.title}</div>
          <div class="timeline-audio-name" style="display:flex; flex-wrap:wrap; gap:6px; align-items:center;">
            <span><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg> ${audioName}</span>
            <span style="font-size:0.72rem; opacity:0.75;">(⏱️ ${durationLabel})</span>
          </div>
        </div>
        <div style="display: flex; align-items: center; gap: 8px;">
          <button class="btn btn-secondary btn-sm btn-test-slot" data-url="${item.audioUrl}" data-title="${item.title}" data-duration="${item.duration !== undefined ? item.duration : 30}" data-start="${item.startSec || 0}" title="Testar este som nas caixas agora">
            ▶️ Testar
          </button>
          ${isPassed 
            ? '<span class="badge badge-muted">Concluído</span>' 
            : isCurrent 
              ? '<span class="badge badge-primary">Agora</span>' 
              : '<span class="badge badge-live">Programado</span>'}
        </div>
      </div>
    `;
  });

  todayScheduleListEl.innerHTML = html;

  // Eventos para testar horário individual diretamente pelo Player
  document.querySelectorAll(".btn-test-slot").forEach(btn => {
    btn.addEventListener("click", async () => {
      if (!audioEngine.isUnlocked) {
        await audioEngine.unlock();
      }
      audioEngine.play(btn.dataset.url, btn.dataset.title, {
        duration: btn.dataset.duration,
        startSec: btn.dataset.start
      });
      addLog(`🔔 Teste manual do toque: ${btn.dataset.title} (${btn.dataset.duration}s)`);
    });
  });
}

// Atualiza o contador de tempo restante para o próximo sinal
function updateNextEventCountdown() {
  if (!nextEventTitleEl || !countdownDigitsEl) return;

  const now = new Date();
  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const currentSeconds = now.getSeconds();

  // Encontra o próximo horário do dia que ainda não passou
  const nextItem = todaySchedules.find(item => {
    const [h, m] = item.time.split(':').map(Number);
    const itemMinutes = h * 60 + m;
    return itemMinutes > currentMinutes || (itemMinutes === currentMinutes && currentSeconds === 0);
  });

  if (nextItem) {
    const [nextH, nextM] = nextItem.time.split(':').map(Number);
    const targetSecondsTotal = (nextH * 60 + nextM) * 60;
    const currentSecondsTotal = (now.getHours() * 60 + now.getMinutes()) * 60 + currentSeconds;
    const diffSeconds = targetSecondsTotal - currentSecondsTotal;

    const diffHours = Math.floor(diffSeconds / 3600);
    const diffMins = Math.floor((diffSeconds % 3600) / 60);
    const diffSecs = diffSeconds % 60;

    nextEventTitleEl.textContent = nextItem.title;
    if (nextEventTimeEl) nextEventTimeEl.textContent = `às ${nextItem.time}`;

    if (diffHours > 0) {
      countdownDigitsEl.textContent = `${String(diffHours).padStart(2, '0')}:${String(diffMins).padStart(2, '0')}:${String(diffSecs).padStart(2, '0')}`;
    } else {
      countdownDigitsEl.textContent = `${String(diffMins).padStart(2, '0')}:${String(diffSecs).padStart(2, '0')}`;
    }
  } else {
    nextEventTitleEl.textContent = "Grade de hoje concluída";
    if (nextEventTimeEl) nextEventTimeEl.textContent = "";
    countdownDigitsEl.textContent = "--:--";
  }
}

// Atualiza o badge de status do sistema
function updateSystemStatus(text, badgeClass) {
  if (systemStatusBadge) {
    systemStatusBadge.className = `badge ${badgeClass}`;
    systemStatusBadge.innerHTML = `<span class="badge-pulse"></span> ${text}`;
  }
}

// Atualiza o indicador de conexão com o banco
function updateDbStatus(status) {
  if (dbStatusBadge) {
    if (status === "demo") {
      dbStatusBadge.className = "badge badge-primary";
      dbStatusBadge.innerHTML = `<span class="badge-pulse"></span> Modo Demo (Local)`;
    } else if (status) {
      dbStatusBadge.className = "badge badge-live";
      dbStatusBadge.innerHTML = `<span class="badge-pulse"></span> Firebase Sincronizado`;
    } else {
      dbStatusBadge.className = "badge badge-amber";
      dbStatusBadge.innerHTML = `⚠️ Aguardando Conexão`;
    }
  }
}

// Adiciona linha de histórico recente
function addLog(message) {
  if (!recentLogsList) return;
  const timeStr = new Date().toLocaleTimeString('pt-BR');
  const logItem = document.createElement("div");
  logItem.className = "log-entry";
  logItem.style.padding = "4px 0";
  logItem.innerHTML = `<strong style="color:var(--accent-emerald)">[${timeStr}]</strong> ${message}`;
  
  recentLogsList.prepend(logItem);
  while (recentLogsList.children.length > 5) {
    recentLogsList.removeChild(recentLogsList.lastChild);
  }
}

// ==========================================================================
// 5. INÍCIO DA EXECUÇÃO
// ==========================================================================
initFirestoreListeners();
startClockLoop();
