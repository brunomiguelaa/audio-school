// ==========================================================================
// PAINEL ADMINISTRATIVO (ADMIN.JS)
// Gerenciamento de Grade Semanal, Uploads para Firebase Storage e Ações em Massa
// ==========================================================================

import { 
  db, 
  storage, 
  isFirebaseConfigured,
  collection, 
  doc, 
  addDoc, 
  updateDoc, 
  deleteDoc, 
  getDocs, 
  onSnapshot, 
  writeBatch,
  serverTimestamp,
  ref, 
  uploadBytesResumable, 
  getDownloadURL, 
  deleteObject 
} from "./firebase-config.js";
import { audioEngine } from "./audio-engine.js";
import * as demoStore from "./demo-store.js";

function useDemoMode() {
  return !db || !isFirebaseConfigured || demoStore.isDemoAuthActive();
}

// Estados Globais do Admin
let allSchedules = [];
let allAudios = [];
const currentWeekDay = new Date().getDay(); // Inicia exatamente no dia da semana atual
let selectedDay = currentWeekDay; 
let editingScheduleId = null;
let currentPreviewUrl = null;

const DAYS_OF_WEEK = [
  { id: 0, name: "Domingo", short: "Domingo" },
  { id: 1, name: "Segunda-feira", short: "Segunda" },
  { id: 2, name: "Terça-feira", short: "Terça" },
  { id: 3, name: "Quarta-feira", short: "Quarta" },
  { id: 4, name: "Quinta-feira", short: "Quinta" },
  { id: 5, name: "Sexta-feira", short: "Sexta" },
  { id: 6, name: "Sábado", short: "Sábado" }
];

// Presets removidos conforme solicitação (apenas músicas do usuário)
const DEFAULT_AUDIO_PRESETS = [];

// Elementos da Interface
const daysSelectorContainer = document.getElementById("daysSelectorContainer");
const currentDayTitleEl = document.getElementById("currentDayTitle");
const scheduleTableBody = document.getElementById("scheduleTableBody");
const btnOpenAddScheduleModal = document.getElementById("btnOpenAddScheduleModal");
const scheduleModal = document.getElementById("scheduleModal");
const scheduleForm = document.getElementById("scheduleForm");
const scheduleModalTitle = document.getElementById("scheduleModalTitle");
const scheduleTimeInput = document.getElementById("scheduleTime");
const scheduleTitleInput = document.getElementById("scheduleTitle");
const scheduleAudioSelect = document.getElementById("scheduleAudioSelect");
const scheduleDurationInput = document.getElementById("scheduleDuration");
const scheduleStartSecInput = document.getElementById("scheduleStartSec");
const scheduleActiveInput = document.getElementById("scheduleActive");
const manualTriggerDurationSelect = document.getElementById("manualTriggerDuration");

// Modais e Ações em Massa
const btnBulkApplyMusic = document.getElementById("btnBulkApplyMusic");
const bulkMusicModal = document.getElementById("bulkMusicModal");
const bulkMusicSelect = document.getElementById("bulkMusicSelect");
const btnConfirmBulkMusic = document.getElementById("btnConfirmBulkMusic");

const btnCopySchedule = document.getElementById("btnCopySchedule");
const copyScheduleModal = document.getElementById("copyScheduleModal");
const copyTargetDaysContainer = document.getElementById("copyTargetDaysContainer");
const btnConfirmCopySchedule = document.getElementById("btnConfirmCopySchedule");

// Upload e Biblioteca
const fileUploadInput = document.getElementById("fileUploadInput");
const uploadDropzone = document.getElementById("uploadDropzone");
const uploadProgressBar = document.getElementById("uploadProgressBar");
const uploadProgressFill = document.getElementById("uploadProgressFill");
const audioLibraryContainer = document.getElementById("audioLibraryContainer");
const urlAudioForm = document.getElementById("urlAudioForm");
const urlAudioNameInput = document.getElementById("urlAudioName");
const urlAudioLinkInput = document.getElementById("urlAudioLink");

// Disparo Manual Remoto
const btnManualTrigger = document.getElementById("btnManualTrigger");
const manualTriggerAudioSelect = document.getElementById("manualTriggerAudioSelect");
const btnPopulateDefaultSchedules = document.getElementById("btnPopulateDefaultSchedules");

// Navegação de Abas do Admin
const adminTabButtons = document.querySelectorAll(".tab-btn");
const tabContents = document.querySelectorAll(".tab-content");

// ==========================================================================
// 1. INICIALIZAÇÃO E CARREGAMENTO DE DADOS
// ==========================================================================

let isInitialized = false;
let isDomBound = false;
let unsubSchedules = null;
let unsubAudios = null;

function initAdminIfReady() {
  if (isInitialized) return;
  isInitialized = true;
  renderDaysPills();
  initRealtimeSchedules();
  initRealtimeAudios();
  if (!isDomBound) {
    isDomBound = true;
    setupTabNavigation();
    setupModals();
  }
}

window.addEventListener("adminAuthReady", () => {
  isInitialized = false; // Força re-inicialização caso o usuário acabe de logar
  initAdminIfReady();
});

// Inicialização imediata caso a página já tenha carregado
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initAdminIfReady);
} else {
  initAdminIfReady();
}

// Configuração das Abas do Admin
function setupTabNavigation() {
  adminTabButtons.forEach(btn => {
    btn.addEventListener("click", () => {
      adminTabButtons.forEach(b => b.classList.remove("active"));
      tabContents.forEach(tc => tc.style.display = "none");

      btn.classList.add("active");
      const targetId = btn.dataset.tab;
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.style.display = "block";
    });
  });
}

// Renderiza a barra dos 7 dias da semana
function renderDaysPills() {
  if (!daysSelectorContainer) return;
  
  daysSelectorContainer.innerHTML = DAYS_OF_WEEK.map(d => {
    const daySchedules = allSchedules.filter(s => Number(s.dayOfWeek) === d.id);
    const isActive = selectedDay === d.id ? "active" : "";
    return `
      <button class="day-pill ${isActive}" data-day="${d.id}">
        <span class="day-pill-name">${d.short}</span>
        <span class="day-pill-count">${daySchedules.length} toques</span>
      </button>
    `;
  }).join("");

  // Eventos de clique nos dias
  document.querySelectorAll(".day-pill").forEach(pill => {
    pill.addEventListener("click", () => {
      selectedDay = parseInt(pill.dataset.day);
      renderDaysPills();
      renderCurrentDaySchedules();
    });
  });

  const currentDayObj = DAYS_OF_WEEK.find(d => d.id === selectedDay);
  if (currentDayTitleEl && currentDayObj) {
    currentDayTitleEl.textContent = `Grade de ${currentDayObj.name}`;
  }
}

// Sincronização em Tempo Real dos Horários
function initRealtimeSchedules() {
  if (unsubSchedules) {
    unsubSchedules();
    unsubSchedules = null;
  }

  if (useDemoMode()) {
    unsubSchedules = demoStore.subscribeSchedules((items) => {
      allSchedules = items;
      renderDaysPills();
      renderCurrentDaySchedules();
    });
    return;
  }

  if (!db) return;
  const schedulesRef = collection(db, "schedules");

  unsubSchedules = onSnapshot(schedulesRef, (snapshot) => {
    allSchedules = [];
    snapshot.forEach((doc) => {
      allSchedules.push({ id: doc.id, ...doc.data() });
    });

    renderDaysPills();
    renderCurrentDaySchedules();
  }, (err) => {
    console.error("Erro ao carregar horários no Admin:", err);
  });
}

// Sincronização em Tempo Real da Biblioteca de Áudios
function initRealtimeAudios() {
  if (unsubAudios) {
    unsubAudios();
    unsubAudios = null;
  }

  if (useDemoMode()) {
    unsubAudios = demoStore.subscribeAudios((items) => {
      allAudios = [...DEFAULT_AUDIO_PRESETS, ...items];
      populateAudioSelectDropdowns();
      renderAudioLibrary();
    });
    return;
  }

  if (!db) return;
  const audiosRef = collection(db, "audios");

  unsubAudios = onSnapshot(audiosRef, (snapshot) => {
    const uploaded = [];
    snapshot.forEach((doc) => {
      uploaded.push({ id: doc.id, ...doc.data() });
    });

    allAudios = [...DEFAULT_AUDIO_PRESETS, ...uploaded];
    populateAudioSelectDropdowns();
    renderAudioLibrary();
  }, (err) => {
    console.error("Erro ao carregar áudios no Admin:", err);
  });
}

// ==========================================================================
// 2. GERENCIAMENTO DA GRADE DE HORÁRIOS
// ==========================================================================

function renderCurrentDaySchedules() {
  if (!scheduleTableBody) return;

  const daySchedules = allSchedules
    .filter(s => Number(s.dayOfWeek) === selectedDay)
    .sort((a, b) => a.time.localeCompare(b.time));

  if (daySchedules.length === 0) {
    scheduleTableBody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align: center; padding: 2.5rem; color: var(--text-dim);">
          <div style="font-size: 1.1rem; margin-bottom: 0.5rem;">Nenhum horário cadastrado para este dia.</div>
          <button class="btn btn-primary btn-sm" id="btnEmptyAdd">
            + Adicionar Primeiro Horário
          </button>
        </td>
      </tr>
    `;
    const btnEmpty = document.getElementById("btnEmptyAdd");
    if (btnEmpty) btnEmpty.addEventListener("click", openAddModal);
    return;
  }

  scheduleTableBody.innerHTML = daySchedules.map(item => `
    <tr>
      <td>
        <span class="time-badge">${item.time}</span>
      </td>
      <td>
        <strong>${item.title}</strong>
      </td>
      <td>
        <div style="display:flex; flex-direction:column; gap: 4px;">
          <div style="display:flex; align-items:center; gap: 8px;">
            <button class="btn btn-secondary btn-sm btn-icon btn-preview-audio" data-url="${item.audioUrl}" data-duration="${item.duration !== undefined ? item.duration : 30}" data-start="${item.startSec || 0}" title="Ouvir prévia">
              ▶
            </button>
            <span style="font-size: 0.88rem; color: var(--text-muted);">${item.audioName || "Sino Padrão"}</span>
          </div>
          <div style="display:flex; gap: 6px; font-size: 0.75rem; color: var(--text-dim); padding-left: 32px;">
            <span>⏱️ Duração: <strong>${item.duration !== undefined && Number(item.duration) === 0 ? 'Completo' : (item.duration || 30) + 's'}</strong></span>
            ${item.startSec ? `<span>• Início: ${item.startSec}s</span>` : ''}
          </div>
        </div>
      </td>
      <td>
        <label class="switch">
          <input type="checkbox" class="schedule-toggle-active" data-id="${item.id}" ${item.active !== false ? 'checked' : ''}>
          <span class="slider"></span>
        </label>
      </td>
      <td>
        <div style="display: flex; gap: 6px;">
          <button class="btn btn-secondary btn-sm btn-edit-schedule" data-id="${item.id}" title="Editar">
            ✏️ Editar
          </button>
          <button class="btn btn-danger btn-sm btn-delete-schedule" data-id="${item.id}" title="Excluir">
            🗑️
          </button>
        </div>
      </td>
    </tr>
  `).join("");

  // Eventos de prévia de áudio
  document.querySelectorAll(".btn-preview-audio").forEach(btn => {
    btn.addEventListener("click", () => playPreviewAudio(btn.dataset.url, btn.dataset.duration, btn.dataset.start, btn));
  });

  // Eventos de toggle ativo/inativo
  document.querySelectorAll(".schedule-toggle-active").forEach(toggle => {
    toggle.addEventListener("change", async (e) => {
      const id = e.target.dataset.id;
      const isActive = e.target.checked;
      try {
        if (useDemoMode()) {
          demoStore.updateSchedule(id, { active: isActive });
        } else {
          await updateDoc(doc(db, "schedules", id), { active: isActive });
        }
        showToast("Status atualizado com sucesso!", "success");
      } catch (err) {
        console.error("Erro ao alternar status:", err);
        showToast("Falha ao salvar status.", "error");
      }
    });
  });

  // Eventos de edição
  document.querySelectorAll(".btn-edit-schedule").forEach(btn => {
    btn.addEventListener("click", () => openEditModal(btn.dataset.id));
  });

  // Eventos de exclusão
  document.querySelectorAll(".btn-delete-schedule").forEach(btn => {
    btn.addEventListener("click", () => deleteScheduleItem(btn.dataset.id));
  });
}

// Abre modal para adicionar horário
function openAddModal() {
  editingScheduleId = null;
  if (scheduleModalTitle) scheduleModalTitle.textContent = "Novo Horário de Toque";
  if (scheduleForm) scheduleForm.reset();
  if (scheduleDurationInput) scheduleDurationInput.value = "7";
  if (scheduleStartSecInput) scheduleStartSecInput.value = "0";
  if (scheduleActiveInput) scheduleActiveInput.checked = true;
  openModal(scheduleModal);
}

// Abre modal para editar horário
function openEditModal(id) {
  const item = allSchedules.find(s => s.id === id);
  if (!item) return;

  editingScheduleId = id;
  if (scheduleModalTitle) scheduleModalTitle.textContent = "Editar Horário de Toque";
  if (scheduleTimeInput) scheduleTimeInput.value = item.time;
  if (scheduleTitleInput) scheduleTitleInput.value = item.title;
  if (scheduleAudioSelect) scheduleAudioSelect.value = item.audioUrl;
  if (scheduleDurationInput) scheduleDurationInput.value = item.duration !== undefined ? item.duration : "7";
  if (scheduleStartSecInput) scheduleStartSecInput.value = item.startSec || 0;
  if (scheduleActiveInput) scheduleActiveInput.checked = item.active !== false;

  openModal(scheduleModal);
}

// Salva (Cria ou Atualiza) o horário no Firestore
if (scheduleForm) {
  scheduleForm.addEventListener("submit", async (e) => {
    e.preventDefault();

    const time = scheduleTimeInput.value.trim();
    const title = scheduleTitleInput.value.trim();
    const audioUrl = scheduleAudioSelect.value;
    const selectedOption = scheduleAudioSelect.options[scheduleAudioSelect.selectedIndex];
    const audioName = selectedOption ? selectedOption.text : "Sino Padrão";
    const duration = parseInt(scheduleDurationInput ? scheduleDurationInput.value : "30", 10);
    const startSec = parseInt(scheduleStartSecInput ? scheduleStartSecInput.value : "0", 10);
    const active = scheduleActiveInput.checked;

    if (!time || !title) {
      showToast("Preencha o horário e a descrição.", "error");
      return;
    }

    if (!audioUrl) {
      showToast("Por favor, selecione uma música da biblioteca (ou adicione na aba Músicas).", "error");
      return;
    }

    try {
      const scheduleData = {
        dayOfWeek: selectedDay,
        time,
        title,
        audioUrl,
        audioName,
        duration: isNaN(duration) ? 30 : duration,
        startSec: isNaN(startSec) ? 0 : startSec,
        active,
        updatedAt: serverTimestamp()
      };

      if (useDemoMode()) {
        const demoData = {
          dayOfWeek: selectedDay,
          time,
          title,
          audioUrl,
          audioName,
          duration: isNaN(duration) ? 30 : duration,
          startSec: isNaN(startSec) ? 0 : startSec,
          active
        };
        if (editingScheduleId) {
          demoStore.updateSchedule(editingScheduleId, demoData);
          showToast("Horário atualizado no Modo Demo!", "success");
        } else {
          demoStore.addSchedule(demoData);
          showToast("Horário adicionado no Modo Demo!", "success");
        }
        closeModal(scheduleModal);
        return;
      }

      if (editingScheduleId) {
        await updateDoc(doc(db, "schedules", editingScheduleId), scheduleData);
        showToast("Horário atualizado com sucesso!", "success");
      } else {
        scheduleData.createdAt = serverTimestamp();
        await addDoc(collection(db, "schedules"), scheduleData);
        showToast("Horário adicionado com sucesso!", "success");
      }

      closeModal(scheduleModal);
    } catch (err) {
      console.error("Erro ao salvar horário:", err);
      showToast("Falha ao salvar no Firebase.", "error");
    }
  });
}

// Exclui um horário
async function deleteScheduleItem(id) {
  if (!confirm("Deseja realmente excluir este horário de toque?")) return;

  try {
    if (useDemoMode()) {
      demoStore.deleteSchedule(id);
    } else {
      await deleteDoc(doc(db, "schedules", id));
    }
    showToast("Horário excluído.", "info");
  } catch (err) {
    console.error("Erro ao excluir:", err);
    showToast("Falha ao excluir horário.", "error");
  }
}

// ==========================================================================
// 3. AÇÕES EM MASSA (BULK ACTIONS)
// ==========================================================================

// Ação 1: Aplicar uma música a todos os horários da semana
if (btnBulkApplyMusic) {
  btnBulkApplyMusic.addEventListener("click", () => {
    if (allSchedules.length === 0) {
      alert("Não há nenhum horário cadastrado na semana para aplicar.");
      return;
    }
    openModal(bulkMusicModal);
  });
}

if (btnConfirmBulkMusic) {
  btnConfirmBulkMusic.addEventListener("click", async () => {
    const selectedUrl = bulkMusicSelect.value;
    const selectedOption = bulkMusicSelect.options[bulkMusicSelect.selectedIndex];
    const audioName = selectedOption ? selectedOption.text : "Sino Padrão";

    if (!selectedUrl) return;

    if (!confirm(`Deseja aplicar a música "${audioName}" para TODOS os ${allSchedules.length} horários cadastrados na semana inteira?`)) {
      return;
    }

    try {
      btnConfirmBulkMusic.disabled = true;
      btnConfirmBulkMusic.textContent = "Aplicando...";

      if (useDemoMode()) {
        demoStore.bulkUpdateAudioForAllSchedules(selectedUrl, audioName);
        showToast(`Música aplicada com sucesso a todos os ${allSchedules.length} horários (Modo Demo)!`, "success");
        closeModal(bulkMusicModal);
        return;
      }

      const batch = writeBatch(db);
      allSchedules.forEach(item => {
        const itemRef = doc(db, "schedules", item.id);
        batch.update(itemRef, {
          audioUrl: selectedUrl,
          audioName: audioName,
          updatedAt: serverTimestamp()
        });
      });

      await batch.commit();
      showToast(`Música aplicada com sucesso a todos os ${allSchedules.length} horários!`, "success");
      closeModal(bulkMusicModal);
    } catch (err) {
      console.error("Erro ao aplicar música em massa:", err);
      showToast("Falha ao executar alteração em massa.", "error");
    } finally {
      btnConfirmBulkMusic.disabled = false;
      btnConfirmBulkMusic.textContent = "Aplicar para Toda a Semana";
    }
  });
}

// Ação 2: Copiar grade do dia selecionado para outros dias
if (btnCopySchedule) {
  btnCopySchedule.addEventListener("click", () => {
    const sourceSchedules = allSchedules.filter(s => Number(s.dayOfWeek) === selectedDay);
    if (sourceSchedules.length === 0) {
      alert("O dia atual não possui horários para serem copiados.");
      return;
    }

    // Renderiza checkboxes com os outros dias
    if (copyTargetDaysContainer) {
      copyTargetDaysContainer.innerHTML = DAYS_OF_WEEK
        .filter(d => d.id !== selectedDay)
        .map(d => `
          <label style="display:flex; align-items:center; gap: 8px; cursor:pointer; padding: 4px 0;">
            <input type="checkbox" class="copy-target-checkbox" value="${d.id}">
            <span>${d.name}</span>
          </label>
        `).join("");
    }

    openModal(copyScheduleModal);
  });
}

if (btnConfirmCopySchedule) {
  btnConfirmCopySchedule.addEventListener("click", async () => {
    const selectedTargets = Array.from(document.querySelectorAll(".copy-target-checkbox:checked"))
      .map(cb => parseInt(cb.value));

    if (selectedTargets.length === 0) {
      alert("Selecione pelo menos um dia de destino.");
      return;
    }

    const sourceSchedules = allSchedules.filter(s => Number(s.dayOfWeek) === selectedDay);

    try {
      btnConfirmCopySchedule.disabled = true;
      btnConfirmCopySchedule.textContent = "Copiando...";

      if (useDemoMode()) {
        demoStore.copySchedulesToDays(sourceSchedules, selectedTargets);
        showToast("Grade copiada para os dias selecionados (Modo Demo)!", "success");
        closeModal(copyScheduleModal);
        return;
      }

      const batch = writeBatch(db);

      selectedTargets.forEach(targetDay => {
        sourceSchedules.forEach(source => {
          const newDocRef = doc(collection(db, "schedules"));
          batch.set(newDocRef, {
            dayOfWeek: targetDay,
            time: source.time,
            title: source.title,
            audioUrl: source.audioUrl,
            audioName: source.audioName || "Sino Padrão",
            active: source.active !== false,
            createdAt: serverTimestamp()
          });
        });
      });

      await batch.commit();
      showToast("Grade copiada para os dias selecionados!", "success");
      closeModal(copyScheduleModal);
    } catch (err) {
      console.error("Erro ao copiar grade:", err);
      showToast("Falha ao duplicar grade.", "error");
    } finally {
      btnConfirmCopySchedule.disabled = false;
      btnConfirmCopySchedule.textContent = "Confirmar Cópia";
    }
  });
}

// Ação 3: Criar grade padrão de exemplo (Campus Demo)
if (btnPopulateDefaultSchedules) {
  btnPopulateDefaultSchedules.addEventListener("click", async () => {
    if (!confirm("Deseja criar automaticamente os horários padrão de demonstração (Entrada, Intervalo, Encerramento) para Segunda a Sexta?")) return;

    const defaultSlots = [
      { time: "07:30", title: "Início 1º Turno (Manhã)" },
      { time: "08:20", title: "Troca de Período 1" },
      { time: "09:10", title: "Troca de Período 2" },
      { time: "10:00", title: "Início do Intervalo" },
      { time: "10:20", title: "Fim do Intervalo" },
      { time: "11:10", title: "Troca de Período 4" },
      { time: "12:00", title: "Encerramento Turno Manhã" },
      { time: "13:30", title: "Início 2º Turno (Tarde)" },
      { time: "15:30", title: "Intervalo da Tarde" },
      { time: "17:30", title: "Encerramento Turno Tarde" }
    ];

    try {
      btnPopulateDefaultSchedules.disabled = true;
      const batch = writeBatch(db);

      // Segunda a Sexta (1 a 5)
      for (let day = 1; day <= 5; day++) {
        defaultSlots.forEach(slot => {
          const newDoc = doc(collection(db, "schedules"));
          batch.set(newDoc, {
            dayOfWeek: day,
            time: slot.time,
            title: slot.title,
            audioUrl: "synth:westminster",
            audioName: "🔔 Sino Tradicional",
            active: true,
            createdAt: serverTimestamp()
          });
        });
      }

      await batch.commit();
      showToast("Grade de demonstração criada com sucesso para Segunda a Sexta!", "success");
    } catch (err) {
      console.error("Erro ao popular grade:", err);
      showToast("Falha ao criar grade padrão.", "error");
    } finally {
      btnPopulateDefaultSchedules.disabled = false;
    }
  });
}

// ==========================================================================
// 4. UPLOAD PARA FIREBASE STORAGE & BIBLIOTECA DE ÁUDIOS
// ==========================================================================

// Drag & Drop no dropzone
if (uploadDropzone && fileUploadInput) {
  uploadDropzone.addEventListener("click", () => fileUploadInput.click());

  uploadDropzone.addEventListener("dragover", (e) => {
    e.preventDefault();
    uploadDropzone.classList.add("dragover");
  });

  uploadDropzone.addEventListener("dragleave", () => {
    uploadDropzone.classList.remove("dragover");
  });

  uploadDropzone.addEventListener("drop", (e) => {
    e.preventDefault();
    uploadDropzone.classList.remove("dragover");
    if (e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files[0]);
    }
  });

  fileUploadInput.addEventListener("change", (e) => {
    if (e.target.files.length > 0) {
      handleFileUpload(e.target.files[0]);
    }
  });
}

// Função auxiliar para converter links compartilháveis em links de streaming direto (Google Drive, Dropbox, YouTube e Local)
function formatDirectAudioUrl(rawUrl) {
  let url = rawUrl.trim();

  // Caso 1: Link do YouTube (watch, youtu.be, shorts, embed, music)
  const ytMatch = url.match(/(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|shorts\/|watch\?.+&v=))([\w-]{11})/);
  if (ytMatch && ytMatch[1]) {
    return `https://www.youtube.com/watch?v=${ytMatch[1]}`;
  }

  // Caso 2: Link do Google Drive (qualquer formato de link de compartilhamento)
  // Ex: https://drive.google.com/file/d/1A2B3C.../view ou https://drive.google.com/open?id=1A2B3C...
  if (url.includes("drive.google.com")) {
    const gdriveMatch = url.match(/(?:\/file\/d\/|[?&]id=)([a-zA-Z0-9_-]+)/);
    if (gdriveMatch && gdriveMatch[1]) {
      return `https://docs.google.com/uc?export=download&id=${gdriveMatch[1]}`;
    }
  }

  // Caso 3: Link do Dropbox (?dl=0 -> ?raw=1)
  if (url.includes("dropbox.com")) {
    return url.replace(/[?&]dl=0/, "").concat(url.includes("?") ? "&raw=1" : "?raw=1");
  }

  // Caso 4: Arquivo local na pasta public/audios/ (ex: "sino.mp3" ou "/audios/sino.mp3")
  if (!url.startsWith("http://") && !url.startsWith("https://") && !url.startsWith("synth:")) {
    if (!url.startsWith("audios/") && !url.startsWith("/audios/")) {
      return `audios/${url}`;
    }
  }

  return url;
}

// Função que faz o upload do arquivo para o Firebase Storage
async function handleFileUpload(file) {
  if (!file) return;

  if (!storage) {
    alert("⚠️ DICA 100% GRATUITA:\n\nPara não usar o Cloud Storage e não pagar nada, você pode:\n1. Colocar o arquivo MP3 na pasta 'public/audios/' do projeto e usar o nome dele no campo de URL (ex: audios/meu-som.mp3).\n2. Ou hospedar o áudio gratuitamente no Google Drive/Dropbox e colar o link de compartilhamento no campo 'Cadastrar URL de Áudio'!");
    return;
  }

  // Validação de tipo
  const validTypes = ["audio/mpeg", "audio/mp3", "audio/wav", "audio/ogg", "audio/m4a", "audio/x-m4a"];
  if (!validTypes.includes(file.type) && !file.name.match(/\.(mp3|wav|ogg|m4a)$/i)) {
    alert("Por favor, selecione um arquivo de áudio válido (.mp3, .wav, .ogg, .m4a).");
    return;
  }

  // Nome único para evitar sobrescrita acidental
  const timestamp = Date.now();
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const storagePath = `audios/${timestamp}_${cleanName}`;
  const storageReference = ref(storage, storagePath);

  uploadProgressBar.style.display = "block";
  uploadProgressFill.style.width = "0%";

  const uploadTask = uploadBytesResumable(storageReference, file);

  uploadTask.on('state_changed', 
    (snapshot) => {
      const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
      uploadProgressFill.style.width = `${progress}%`;
    }, 
    (error) => {
      console.error("Erro no upload do Storage:", error);
      showToast("Storage não habilitado. Use a opção de Link/Google Drive abaixo (100% grátis).", "error");
      uploadProgressBar.style.display = "none";
    }, 
    async () => {
      // Upload finalizado com sucesso
      try {
        const downloadUrl = await getDownloadURL(uploadTask.snapshot.ref);
        
        // Registra metadados no Firestore
        await addDoc(collection(db, "audios"), {
          name: file.name.replace(/\.[^/.]+$/, ""), // Nome amigável sem extensão
          fileName: file.name,
          url: downloadUrl,
          storagePath: storagePath,
          size: file.size,
          type: file.type,
          createdAt: serverTimestamp()
        });

        showToast("Áudio enviado e adicionado à biblioteca!", "success");
        if (fileUploadInput) fileUploadInput.value = "";
      } catch (err) {
        console.error("Erro ao salvar metadados do áudio:", err);
      } finally {
        setTimeout(() => {
          uploadProgressBar.style.display = "none";
        }, 1000);
      }
    }
  );
}

// Cadastro de Áudio via URL Direta ou Google Drive / Arquivo Local
if (urlAudioForm) {
  urlAudioForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = urlAudioNameInput.value.trim();
    const rawUrl = urlAudioLinkInput.value.trim();

    if (!name || !rawUrl) {
      showToast("Informe o nome e o link ou caminho do áudio.", "error");
      return;
    }

    const formattedUrl = formatDirectAudioUrl(rawUrl);

    try {
      if (useDemoMode()) {
        demoStore.addAudio({
          name,
          url: formattedUrl,
          rawUrl: rawUrl,
          isExternalUrl: true
        });
        showToast("Áudio cadastrado na biblioteca (Modo Demo)!", "success");
        urlAudioForm.reset();
        return;
      }

      await addDoc(collection(db, "audios"), {
        name,
        url: formattedUrl,
        rawUrl: rawUrl,
        isExternalUrl: true,
        createdAt: serverTimestamp()
      });

      showToast("Áudio cadastrado com sucesso na biblioteca!", "success");
      urlAudioForm.reset();
    } catch (err) {
      console.error("Erro ao cadastrar URL:", err);
      showToast("Falha ao salvar URL.", "error");
    }
  });
}

// Renderiza a grade de áudios cadastrados
function renderAudioLibrary() {
  if (!audioLibraryContainer) return;

  if (allAudios.length === 0) {
    audioLibraryContainer.innerHTML = `
      <div style="grid-column: 1 / -1; text-align: center; padding: 2.5rem 1.5rem; background: var(--bg-card); border-radius: var(--radius-md); border: 1px dashed var(--border-glass); color: var(--text-muted);">
        <div style="font-size: 2.2rem; margin-bottom: 0.5rem;">🎵</div>
        <div style="font-size: 1.15rem; font-weight: 700; color: #fff; margin-bottom: 0.5rem;">Nenhuma música cadastrada ainda</div>
        <p style="font-size: 0.9rem; color: var(--text-dim); max-width: 480px; margin: 0 auto;">
          Cadastre links do YouTube, Google Drive, Dropbox ou envie seus arquivos MP3 acima para montar a biblioteca da unidade!
        </p>
      </div>
    `;
    return;
  }

  audioLibraryContainer.innerHTML = allAudios.map(item => {
    const isYouTube = item.url && (item.url.includes("youtube.com") || item.url.includes("youtu.be") || item.url.startsWith("youtube:"));
    const isSynth = item.url && item.url.startsWith("synth:");
    
    return `
      <div class="audio-card">
        <div class="audio-card-header">
          <div class="audio-title" title="${item.name}">${item.name}</div>
          <div>
            ${isSynth
              ? '<span class="badge badge-live">🔔 Sino Nativo</span>'
              : isYouTube
                ? '<span class="badge" style="background: rgba(239, 68, 68, 0.2); color: #f87171; border: 1px solid rgba(239, 68, 68, 0.3);">▶️ YouTube</span>'
                : '<span class="badge badge-primary">MP3 / Link</span>'}
          </div>
        </div>
        <div>
          <button class="btn btn-secondary btn-sm w-100 btn-preview-audio" data-url="${item.url}" data-duration="7">
            ▶️ Ouvir Prévia (7s)
          </button>
        </div>
        <div style="display: flex; gap: 8px; align-items: center; margin-top: 6px;">
          <button class="btn btn-outline-blue btn-sm btn-copy-url" data-url="${item.url}" style="flex: 1;">
            📋 Copiar Link
          </button>
          <button class="btn btn-danger btn-sm btn-delete-audio" data-id="${item.id}" data-storage="${item.storagePath || ''}" style="flex: 1;">
            🗑️ Excluir
          </button>
        </div>
      </div>
    `;
  }).join("");

  // Eventos dos cards da biblioteca
  document.querySelectorAll(".btn-copy-url").forEach(btn => {
    btn.addEventListener("click", () => {
      navigator.clipboard.writeText(btn.dataset.url);
      showToast("Link copiado para a área de transferência!", "info");
    });
  });

  document.querySelectorAll(".btn-delete-audio").forEach(btn => {
    btn.addEventListener("click", () => deleteAudioFile(btn.dataset.id, btn.dataset.storage));
  });

  document.querySelectorAll(".btn-preview-audio").forEach(btn => {
    btn.addEventListener("click", () => playPreviewAudio(btn.dataset.url, btn.dataset.duration || 7, btn.dataset.start || 0, btn));
  });
}

// Exclusão de arquivo ou link de áudio (Firestore + Storage se aplicável)
async function deleteAudioFile(audioId, storagePath) {
  if (!confirm("Deseja realmente remover esta música da biblioteca?")) return;

  try {
    if (useDemoMode()) {
      demoStore.deleteAudio(audioId);
      showToast("Áudio removido da biblioteca (Modo Demo)!", "info");
      return;
    }

    // Deleta do Storage apenas se houver caminho e se o Storage estiver ativo
    if (storagePath && storage) {
      try {
        const fileRef = ref(storage, storagePath);
        await deleteObject(fileRef);
      } catch (e) {
        console.warn("Aviso ao deletar do Storage (pode ter sido deletado ou inexistente):", e);
      }
    }

    // Deleta o registro do banco de dados Firestore
    if (audioId) {
      await deleteDoc(doc(db, "audios", audioId));
      showToast("Música excluída da biblioteca com sucesso!", "info");
    }
  } catch (err) {
    console.error("Erro ao deletar áudio:", err);
    showToast("Falha ao excluir áudio. Verifique suas permissões.", "error");
  }
}

// Popula os seletores <select> de áudio em todos os modais
function populateAudioSelectDropdowns() {
  const selects = [scheduleAudioSelect, bulkMusicSelect, manualTriggerAudioSelect];

  selects.forEach(select => {
    if (!select) return;
    const currentVal = select.value;
    if (allAudios.length === 0) {
      select.innerHTML = `<option value="">(Nenhuma música na biblioteca - adicione na aba Músicas)</option>`;
    } else {
      select.innerHTML = allAudios.map(a => `<option value="${a.url}">${a.name}</option>`).join("");
    }
    if (currentVal) select.value = currentVal;
  });
}

// ==========================================================================
// 5. DISPARO MANUAL REMOTO (COMANDOS FIRESTORE)
// ==========================================================================

if (btnManualTrigger) {
  btnManualTrigger.addEventListener("click", async () => {
    const audioUrl = manualTriggerAudioSelect ? manualTriggerAudioSelect.value : "";
    const selectedOption = manualTriggerAudioSelect ? manualTriggerAudioSelect.options[manualTriggerAudioSelect.selectedIndex] : null;
    const title = selectedOption ? selectedOption.text : "Sinal Manual Remoto";
    const duration = parseInt(manualTriggerDurationSelect ? manualTriggerDurationSelect.value : "7", 10);

    if (!audioUrl) {
      showToast("Por favor, adicione uma música na biblioteca antes de disparar.", "error");
      return;
    }

    if (!confirm(`Deseja enviar uma ordem imediata de toque de "${title}" (${duration ? duration + 's' : 'Completo'}) para o Player conectado às caixas de som?`)) {
      return;
    }

    try {
      btnManualTrigger.disabled = true;
      btnManualTrigger.textContent = "Enviando comando...";

      if (useDemoMode()) {
        demoStore.sendCommand({
          audioUrl,
          title: `Disparo Manual: ${title}`,
          duration: isNaN(duration) ? 30 : duration,
          startSec: 0
        });
        showToast("Comando enviado ao Player (sincronizado entre abas no Modo Demo)!", "success");
        return;
      }

      await addDoc(collection(db, "commands"), {
        audioUrl,
        title: `Disparo Manual: ${title}`,
        duration: isNaN(duration) ? 30 : duration,
        startSec: 0,
        executed: false,
        createdAt: serverTimestamp()
      });

      showToast("Comando de disparo enviado com sucesso ao Player!", "success");
    } catch (err) {
      console.error("Erro ao enviar comando:", err);
      showToast("Falha ao disparar comando remoto.", "error");
    } finally {
      btnManualTrigger.disabled = false;
      btnManualTrigger.textContent = "⚡ Disparar Som Imediatamente";
    }
  });
}

// ==========================================================================
// 6. UTILITÁRIOS: MODAIS, PREVIEW E TOASTS
// ==========================================================================

async function playPreviewAudio(url, duration = 30, startSec = 0, btn = null) {
  if (!url) return;

  if (audioEngine.isPlaying && currentPreviewUrl === url) {
    audioEngine.stop();
    currentPreviewUrl = null;
    if (btn) btn.textContent = btn.dataset.origText || "▶";
    return;
  }

  try {
    await audioEngine.unlock();
    currentPreviewUrl = url;
    if (btn) {
      if (!btn.dataset.origText) btn.dataset.origText = btn.textContent;
      btn.textContent = "⏹️ Parar";
    }

    audioEngine.play(url, "Prévia de Áudio", { 
      duration: duration !== undefined ? Number(duration) : 30,
      startSec: Number(startSec) || 0
    });

    audioEngine.onPlayStateChange = (isPlaying) => {
      if (!isPlaying) {
        currentPreviewUrl = null;
        if (btn) btn.textContent = btn.dataset.origText || "▶";
      }
    };
  } catch (e) {
    console.warn("Erro ao reproduzir prévia:", e);
  }
}

function setupModals() {
  if (btnOpenAddScheduleModal) {
    btnOpenAddScheduleModal.addEventListener("click", openAddModal);
  }

  document.querySelectorAll(".modal-close, [data-dismiss='modal']").forEach(btn => {
    btn.addEventListener("click", () => {
      const modal = btn.closest(".modal-backdrop");
      if (modal) closeModal(modal);
    });
  });

  // Chips de duração rápida no modal de horário (5s, 7s, 10s, 15s, etc.)
  document.querySelectorAll(".duration-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      if (scheduleDurationInput) {
        scheduleDurationInput.value = chip.dataset.val;
      }
    });
  });

  // Chips de duração rápida no disparo manual
  const manualDurationInput = document.getElementById("manualTriggerDuration");
  document.querySelectorAll(".manual-duration-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      if (manualDurationInput) {
        manualDurationInput.value = chip.dataset.val;
      }
    });
  });
}

function openModal(modalEl) {
  if (modalEl) modalEl.classList.add("active");
}

function closeModal(modalEl) {
  if (modalEl) modalEl.classList.remove("active");
}

function showToast(message, type = "info") {
  let container = document.getElementById("toastContainer");
  if (!container) {
    container = document.createElement("div");
    container.id = "toastContainer";
    container.className = "toast-container";
    document.body.appendChild(container);
  }

  const toast = document.createElement("div");
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span>${type === 'success' ? '✅' : type === 'error' ? '❌' : 'ℹ️'}</span>
    <div>${message}</div>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = "0";
    setTimeout(() => toast.remove(), 300);
  }, 3500);
}
