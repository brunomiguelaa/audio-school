// ==========================================================================
// MODO DEMO / SANDBOX LOCAL (DEMO-STORE.JS)
// Permite testar 100% do Player 24h e do Painel Admin sem credenciais Firebase,
// com persistência em localStorage e sincronização em tempo real entre abas.
// ==========================================================================

const STORAGE_KEYS = {
  SCHEDULES: "audioschool_demo_schedules_v1",
  AUDIOS: "audioschool_demo_audios_v1",
  COMMANDS: "audioschool_demo_commands_v1",
  DEMO_AUTH: "audioschool_demo_auth"
};

const CHANNEL_NAME = "audioschool_demo_sync";
const broadcast = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL_NAME) : null;

const scheduleListeners = new Set();
const audioListeners = new Set();
const commandListeners = new Set();

function generateId(prefix = "demo") {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function getDefaultDemoAudios() {
  return [
    {
      id: "demo_audio_westminster",
      name: "Carrilhão Tradicional Westminster (Nativo)",
      url: "synth:westminster",
      isSynth: true,
      createdAt: Date.now() - 50000
    },
    {
      id: "demo_audio_modern",
      name: "Sinal Institucional Suave (Nativo)",
      url: "synth:chime_modern",
      isSynth: true,
      createdAt: Date.now() - 40000
    },
    {
      id: "demo_audio_single",
      name: "Sino Simples — 1 Toque (Nativo)",
      url: "synth:bell_single",
      isSynth: true,
      createdAt: Date.now() - 30000
    },
    {
      id: "demo_audio_double",
      name: "Sino Duplo — 2 Toques (Nativo)",
      url: "synth:bell_double",
      isSynth: true,
      createdAt: Date.now() - 20000
    },
    {
      id: "demo_audio_alert",
      name: "Sinal de Atenção / Alerta (Nativo)",
      url: "synth:alert",
      isSynth: true,
      createdAt: Date.now() - 10000
    }
  ];
}

function getDefaultDemoSchedules() {
  const baseSlots = [
    { time: "07:30", title: "Abertura — Turno Manhã", audioUrl: "synth:westminster", audioName: "Carrilhão Tradicional Westminster (Nativo)", duration: 7 },
    { time: "09:10", title: "Troca de Período", audioUrl: "synth:bell_single", audioName: "Sino Simples — 1 Toque (Nativo)", duration: 5 },
    { time: "10:00", title: "Início do Intervalo", audioUrl: "synth:chime_modern", audioName: "Sinal Institucional Suave (Nativo)", duration: 7 },
    { time: "10:20", title: "Retorno do Intervalo", audioUrl: "synth:bell_double", audioName: "Sino Duplo — 2 Toques (Nativo)", duration: 7 },
    { time: "12:00", title: "Encerramento — Turno Manhã", audioUrl: "synth:westminster", audioName: "Carrilhão Tradicional Westminster (Nativo)", duration: 7 },
    { time: "13:30", title: "Abertura — Turno Tarde", audioUrl: "synth:chime_modern", audioName: "Sinal Institucional Suave (Nativo)", duration: 7 },
    { time: "15:30", title: "Intervalo — Turno Tarde", audioUrl: "synth:bell_double", audioName: "Sino Duplo — 2 Toques (Nativo)", duration: 7 },
    { time: "17:30", title: "Encerramento — Turno Tarde", audioUrl: "synth:westminster", audioName: "Carrilhão Tradicional Westminster (Nativo)", duration: 7 },
    { time: "19:00", title: "Abertura — Turno Noite", audioUrl: "synth:chime_modern", audioName: "Sinal Institucional Suave (Nativo)", duration: 7 },
    { time: "22:00", title: "Encerramento Geral", audioUrl: "synth:alert", audioName: "Sinal de Atenção / Alerta (Nativo)", duration: 7 }
  ];

  const seeded = [];
  // Popula todos os 7 dias (incluindo hoje) para demonstração imediata
  for (let day = 0; day <= 6; day++) {
    const slots = (day === 0 || day === 6)
      ? [
          { time: "09:00", title: "Abertura — Atividades Especiais", audioUrl: "synth:chime_modern", audioName: "Sinal Institucional Suave (Nativo)", duration: 7 },
          { time: "12:00", title: "Intervalo", audioUrl: "synth:bell_single", audioName: "Sino Simples — 1 Toque (Nativo)", duration: 5 },
          { time: "16:00", title: "Encerramento — Fim de Semana", audioUrl: "synth:westminster", audioName: "Carrilhão Tradicional Westminster (Nativo)", duration: 7 }
        ]
      : baseSlots;

    slots.forEach((slot, idx) => {
      seeded.push({
        id: `demo_sched_${day}_${idx}`,
        dayOfWeek: day,
        time: slot.time,
        title: slot.title,
        audioUrl: slot.audioUrl,
        audioName: slot.audioName,
        duration: slot.duration,
        startSec: 0,
        active: true,
        createdAt: Date.now()
      });
    });
  }

  return seeded;
}

function readList(key, fallbackFactory) {
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.warn("Erro ao ler dados do Modo Demo:", e);
  }
  const initial = fallbackFactory();
  writeList(key, initial, false);
  return initial;
}

function writeList(key, data, notify = true) {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch (e) {
    console.warn("Erro ao salvar dados do Modo Demo:", e);
  }
  if (notify) {
    notifyTopic(key);
    if (broadcast) {
      broadcast.postMessage({ type: "sync", key });
    }
  }
}

function notifyTopic(key) {
  if (key === STORAGE_KEYS.SCHEDULES) {
    const list = getSchedules();
    scheduleListeners.forEach(cb => cb(list));
  } else if (key === STORAGE_KEYS.AUDIOS) {
    const list = getAudios();
    audioListeners.forEach(cb => cb(list));
  } else if (key === STORAGE_KEYS.COMMANDS) {
    const list = getCommands();
    commandListeners.forEach(cb => cb(list));
  }
}

// Sincronização em tempo real entre abas (Admin <-> Player)
if (broadcast) {
  broadcast.addEventListener("message", (event) => {
    if (event.data && event.data.type === "sync") {
      notifyTopic(event.data.key);
    }
  });
}

window.addEventListener("storage", (event) => {
  if (event.key && Object.values(STORAGE_KEYS).includes(event.key)) {
    notifyTopic(event.key);
  }
});

// ==========================================================================
// API PÚBLICA DO DEMO STORE
// ==========================================================================

export function getSchedules() {
  return readList(STORAGE_KEYS.SCHEDULES, getDefaultDemoSchedules);
}

export function getAudios() {
  return readList(STORAGE_KEYS.AUDIOS, getDefaultDemoAudios);
}

export function getCommands() {
  return readList(STORAGE_KEYS.COMMANDS, () => []);
}

export function subscribeSchedules(cb) {
  scheduleListeners.add(cb);
  cb(getSchedules());
  return () => scheduleListeners.delete(cb);
}

export function subscribeAudios(cb) {
  audioListeners.add(cb);
  cb(getAudios());
  return () => audioListeners.delete(cb);
}

export function subscribeCommands(cb) {
  commandListeners.add(cb);
  cb(getCommands());
  return () => commandListeners.delete(cb);
}

export function addSchedule(data) {
  const list = getSchedules();
  const item = { id: generateId("sched"), ...data, createdAt: Date.now() };
  list.push(item);
  writeList(STORAGE_KEYS.SCHEDULES, list);
  return item;
}

export function updateSchedule(id, patch) {
  const list = getSchedules().map(item =>
    item.id === id ? { ...item, ...patch, updatedAt: Date.now() } : item
  );
  writeList(STORAGE_KEYS.SCHEDULES, list);
}

export function deleteSchedule(id) {
  const list = getSchedules().filter(item => item.id !== id);
  writeList(STORAGE_KEYS.SCHEDULES, list);
}

export function bulkUpdateAudioForAllSchedules(audioUrl, audioName) {
  const list = getSchedules().map(item => ({
    ...item,
    audioUrl,
    audioName,
    updatedAt: Date.now()
  }));
  writeList(STORAGE_KEYS.SCHEDULES, list);
}

export function copySchedulesToDays(sourceSchedules, targetDays) {
  const list = getSchedules();
  targetDays.forEach(targetDay => {
    sourceSchedules.forEach(source => {
      list.push({
        id: generateId("sched"),
        dayOfWeek: targetDay,
        time: source.time,
        title: source.title,
        audioUrl: source.audioUrl,
        audioName: source.audioName || "Sino Padrão",
        duration: source.duration !== undefined ? source.duration : 7,
        startSec: source.startSec || 0,
        active: source.active !== false,
        createdAt: Date.now()
      });
    });
  });
  writeList(STORAGE_KEYS.SCHEDULES, list);
}

export function addAudio(data) {
  const list = getAudios();
  const item = { id: generateId("audio"), ...data, createdAt: Date.now() };
  list.push(item);
  writeList(STORAGE_KEYS.AUDIOS, list);
  return item;
}

export function deleteAudio(id) {
  const list = getAudios().filter(item => item.id !== id);
  writeList(STORAGE_KEYS.AUDIOS, list);
}

export function sendCommand(data) {
  const list = getCommands().slice(-20);
  const cmd = {
    id: generateId("cmd"),
    ...data,
    executed: false,
    createdAt: Date.now()
  };
  list.push(cmd);
  writeList(STORAGE_KEYS.COMMANDS, list);
  return cmd;
}

export function markCommandExecuted(id) {
  const list = getCommands().map(cmd =>
    cmd.id === id ? { ...cmd, executed: true, executedAt: Date.now() } : cmd
  );
  writeList(STORAGE_KEYS.COMMANDS, list);
}

export function isDemoAuthActive() {
  try {
    return sessionStorage.getItem(STORAGE_KEYS.DEMO_AUTH) === "true";
  } catch (e) {
    return false;
  }
}

export function setDemoAuthActive(active) {
  try {
    if (active) {
      sessionStorage.setItem(STORAGE_KEYS.DEMO_AUTH, "true");
    } else {
      sessionStorage.removeItem(STORAGE_KEYS.DEMO_AUTH);
    }
  } catch (e) {}
}
