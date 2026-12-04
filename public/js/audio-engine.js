// ==========================================================================
// MOTOR DE ÁUDIO, AUTOPLAY UNLOCK & VISUALIZADOR WEB AUDIO API
// ==========================================================================

class AudioEngine {
  constructor() {
    this.audioCtx = null;
    this.analyser = null;
    this.sourceNode = null;
    this.gainNode = null;
    this.currentAudioElement = null;
    this.ytPlayer = null;
    this.isYtReady = false;
    this.pendingYtVideo = null;
    this.isUnlocked = false;
    this.volume = 1.0;
    this.wakeLock = null;
    this.visualizerCanvas = null;
    this.canvasCtx = null;
    this.animationFrameId = null;
    this.isPlaying = false;
    this.onPlayStateChange = null;
    this.durationTimer = null;
    window.audioEngineInstance = this;

    // Inicializa API do YouTube em segundo plano
    this.initYouTube();
  }

  // Carrega a API do YouTube IFrame de forma assíncrona
  initYouTube() {
    if (window.YT && window.YT.Player) {
      this.createYouTubePlayer();
      return;
    }

    // Cria o callback global exigido pela API do YouTube
    window.onYouTubeIframeAPIReady = () => {
      this.createYouTubePlayer();
    };

    if (!document.getElementById("youtube-api-script")) {
      const tag = document.createElement("script");
      tag.id = "youtube-api-script";
      tag.src = "https://www.youtube.com/iframe_api";
      const firstScriptTag = document.getElementsByTagName("script")[0];
      if (firstScriptTag && firstScriptTag.parentNode) {
        firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);
      } else {
        document.head.appendChild(tag);
      }
    }
  }

  // Cria o iframe do player do YouTube em container flutuante inteligente
  createYouTubePlayer() {
    let container = document.getElementById("ytPlayerContainer");
    if (!container) {
      container = document.createElement("div");
      container.id = "ytPlayerContainer";
      container.style.cssText = "position:fixed; bottom:16px; right:16px; width:240px; height:140px; z-index:9999; border-radius:10px; overflow:hidden; box-shadow:0 8px 30px rgba(0,0,0,0.6); display:none; background:#000; border: 1px solid rgba(255,255,255,0.2);";
      
      const header = document.createElement("div");
      header.style.cssText = "background: rgba(0,0,0,0.8); color: #fff; font-size: 11px; padding: 4px 8px; display:flex; justify-content:space-between; align-items:center;";
      header.innerHTML = `<span>▶️ Áudio YouTube</span><button style="background:transparent; border:none; color:#f87171; cursor:pointer; font-weight:bold;" onclick="window.audioEngineInstance ? window.audioEngineInstance.stop() : null">✕ Fechar</button>`;
      container.appendChild(header);

      const playerDiv = document.createElement("div");
      playerDiv.id = "ytAudioHiddenPlayer";
      container.appendChild(playerDiv);

      document.body.appendChild(container);
    }

    try {
      this.ytPlayer = new window.YT.Player("ytAudioHiddenPlayer", {
        height: "115",
        width: "240",
        host: "https://www.youtube-nocookie.com",
        playerVars: {
          playsinline: 1,
          controls: 1,
          disablekb: 0,
          enablejsapi: 1,
          autoplay: 0,
          rel: 0,
          origin: window.location.origin,
          widget_referrer: window.location.href
        },
        events: {
          onReady: (event) => {
            this.isYtReady = true;
            event.target.setVolume(this.volume * 100);
            console.log("▶️ Player do YouTube (NoCookie) inicializado com sucesso!");
            if (this.pendingYtVideo) {
              this.playYouTube(this.pendingYtVideo.id, this.pendingYtVideo.title, this.pendingYtVideo.options);
              this.pendingYtVideo = null;
            }
          },
          onStateChange: (event) => {
            if (event.data === window.YT.PlayerState.PLAYING) {
              this.isPlaying = true;
              const ytC = document.getElementById("ytPlayerContainer");
              if (ytC) ytC.style.display = "block";
              
              // Inicia a contagem de parada no exato momento que o vídeo começa a tocar
              this.startYouTubeDurationWatch();
            } else if (event.data === window.YT.PlayerState.ENDED) {
              this.stop();
            }
          },
          onError: (err) => {
            const errCode = err ? err.data : "";
            console.warn(`⚠️ Aviso no player do YouTube (Código ${errCode}):`, err);
            
            if (errCode === 150 || errCode === 101) {
              console.warn("Este vídeo específico tem restrição de direitos autorais para incorporação externa pelo canal oficial.");
            }
            
            // Toca o sino de fallback para garantir o aviso sonoro na unidade
            this.playWestminsterChime();
          }
        }
      });
    } catch (e) {
      console.warn("Não foi possível instanciar o YouTube Player:", e);
    }
  }

  // Monitora e corta o YouTube no segundo exato configurado pelo usuário
  startYouTubeDurationWatch() {
    if (this.durationTimer) {
      clearInterval(this.durationTimer);
      this.durationTimer = null;
    }

    const duration = this.currentYouTubeOptions ? Number(this.currentYouTubeOptions.duration) : 0;
    const startSec = this.currentYouTubeOptions ? Number(this.currentYouTubeOptions.startSec) : 0;

    if (duration > 0) {
      const playStartTime = Date.now();
      console.log(`⏱️ Monitor de duração do YouTube ATIVO: fechará em ${duration} segundos.`);
      
      this.durationTimer = setInterval(() => {
        const elapsed = (Date.now() - playStartTime) / 1000;
        let currTime = 0;
        try {
          if (this.ytPlayer && typeof this.ytPlayer.getCurrentTime === "function") {
            currTime = this.ytPlayer.getCurrentTime();
          }
        } catch (e) {}

        if (elapsed >= duration || (currTime > 0 && currTime >= (startSec + duration))) {
          console.log(`⏱️ FECHANDO PLAYER DO YOUTUBE: Tempo programado de ${duration}s atingido (${elapsed.toFixed(1)}s).`);
          this.stop();
        }
      }, 100);
    }
  }

  // Extrai o ID do vídeo do YouTube de qualquer formato de link
  extractYouTubeId(url) {
    if (!url || typeof url !== "string") return null;
    if (url.startsWith("youtube:")) return url.replace("youtube:", "");
    
    const regExp = /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|shorts\/|watch\?.+&v=))([\w-]{11})/;
    const match = url.match(regExp);
    return match ? match[1] : null;
  }

  // Inicializa e desbloqueia o contexto de áudio através de clique do usuário
  async unlock() {
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!this.audioCtx) {
        this.audioCtx = new AudioContextClass();
      }

      if (this.audioCtx.state === 'suspended') {
        await this.audioCtx.resume();
      }

      // Cria nó de ganho e analisador de frequência para visualização
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.volume;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 64;
      this.gainNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);

      // Reproduz um buffer silencioso para garantir o desbloqueio do navegador
      const buffer = this.audioCtx.createBuffer(1, 1, 22050);
      const source = this.audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.audioCtx.destination);
      source.start(0);

      this.isUnlocked = true;

      // Ativa Wake Lock (impede que o computador hiberne ou desligue a tela)
      await this.requestWakeLock();

      // Inicia renderizador do visualizador se o canvas estiver configurado
      if (this.visualizerCanvas) {
        this.startVisualizer();
      }

      console.log("🔊 Motor de Áudio desbloqueado com sucesso!");
      return true;
    } catch (err) {
      console.error("Erro ao desbloquear motor de áudio:", err);
      return false;
    }
  }

  // Impede que a tela do notebook apague ou hiberne
  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
        console.log("💡 Screen Wake Lock ativo (notebook não irá suspender)");

        document.addEventListener('visibilitychange', async () => {
          if (this.wakeLock !== null && document.visibilityState === 'visible') {
            this.wakeLock = await navigator.wakeLock.request('screen');
          }
        });
      }
    } catch (err) {
      console.warn("Wake Lock não suportado ou negado neste dispositivo:", err);
    }
  }

  // Conecta o Canvas para renderização do espectro sonoro
  attachVisualizer(canvasElement) {
    this.visualizerCanvas = canvasElement;
    this.canvasCtx = canvasElement.getContext('2d');
  }

  // Loop de renderização do visualizador
  startVisualizer() {
    if (!this.visualizerCanvas || !this.canvasCtx) return;

    const render = () => {
      this.animationFrameId = requestAnimationFrame(render);
      const width = this.visualizerCanvas.width;
      const height = this.visualizerCanvas.height;
      this.canvasCtx.clearRect(0, 0, width, height);

      if (!this.analyser || !this.isPlaying) {
        // Linha base em repouso
        this.canvasCtx.strokeStyle = 'rgba(79, 70, 229, 0.28)';
        this.canvasCtx.lineWidth = 2;
        this.canvasCtx.beginPath();
        this.canvasCtx.moveTo(0, height / 2);
        this.canvasCtx.lineTo(width, height / 2);
        this.canvasCtx.stroke();
        return;
      }

      const bufferLength = this.analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      this.analyser.getByteFrequencyData(dataArray);

      const barWidth = (width / bufferLength) * 2.2;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        const barHeight = (dataArray[i] / 255) * height;

        // Gradiente SaaS (Indigo -> Emerald) para as barras do espectro
        const gradient = this.canvasCtx.createLinearGradient(0, height, 0, 0);
        gradient.addColorStop(0, '#4f46e5');
        gradient.addColorStop(0.55, '#6366f1');
        gradient.addColorStop(1, '#10b981');

        this.canvasCtx.fillStyle = gradient;
        this.canvasCtx.fillRect(x, height - barHeight, barWidth - 2, barHeight);

        x += barWidth;
      }
    };

    render();
  }

  // Reproduz uma URL de áudio, arquivo local, sintetizador de sino ou vídeo do YouTube
  async play(audioUrl, title = "Sinal Programado", options = {}) {
    if (!this.isUnlocked) {
      console.warn("Áudio não desbloqueado pelo usuário ainda! Tentando desbloquear...");
      await this.unlock();
    }

    // Se já estiver tocando algo, para a execução anterior
    this.stop();

    const duration = options.duration !== undefined ? Number(options.duration) : 0; // segundos (0 = completo)
    const startSec = options.startSec !== undefined ? Number(options.startSec) : 0; // segundo inicial

    console.log(`🎵 Disparando áudio: ${title} (${audioUrl}) | Duração: ${duration ? duration + 's' : 'Completa'} | Início: ${startSec}s`);

    // Sinos sintetizados nativos (100% gratuitos sem precisar de Storage)
    if (!audioUrl || audioUrl === "synth:westminster") {
      return this.playWestminsterChime(duration);
    }
    if (audioUrl === "synth:bell_single") {
      return this.playSingleBell(duration);
    }
    if (audioUrl === "synth:bell_double") {
      return this.playDoubleBell(duration);
    }
    if (audioUrl === "synth:chime_modern") {
      return this.playModernChime(duration);
    }
    if (audioUrl === "synth:alert") {
      return this.playAlertTone(duration);
    }

    // Verifica se é um link de vídeo do YouTube
    const ytVideoId = this.extractYouTubeId(audioUrl);
    if (ytVideoId) {
      return this.playYouTube(ytVideoId, title, { duration, startSec });
    }

    try {
      const audio = new Audio();
      audio.crossOrigin = "anonymous";
      audio.src = audioUrl;
      audio.volume = this.volume;
      this.currentAudioElement = audio;

      // Conecta ao Web Audio API Analyser
      try {
        if (this.audioCtx) {
          const source = this.audioCtx.createMediaElementSource(audio);
          source.connect(this.gainNode);
        }
      } catch (e) {
        console.warn("Conexão com Web Audio API ignorada devido a CORS:", e);
      }

      this.isPlaying = true;
      if (this.onPlayStateChange) this.onPlayStateChange(true, title);

      // Define posição inicial em segundos
      audio.onloadedmetadata = () => {
        if (startSec > 0 && audio.duration && startSec < audio.duration) {
          audio.currentTime = startSec;
        }
      };

      // Garantia 1: Monitor de tempo de reprodução real a cada 100ms
      let playbackStarted = false;
      let playStartTime = 0;

      const checkTimeAndStop = () => {
        if (duration > 0 && playbackStarted) {
          const elapsed = (Date.now() - playStartTime) / 1000;
          if (elapsed >= duration) {
            console.log(`⏱️ PARANDO ÁUDIO: Duração de ${duration}s atingida (${elapsed.toFixed(1)}s transcorridos).`);
            this.stop();
            return true;
          }
        }
        return false;
      };

      audio.onplaying = () => {
        playbackStarted = true;
        playStartTime = Date.now();
        if (startSec > 0 && Math.abs(audio.currentTime - startSec) > 1.0) {
          audio.currentTime = startSec;
        }

        if (duration > 0) {
          if (this.durationTimer) clearInterval(this.durationTimer);
          this.durationTimer = setInterval(() => {
            checkTimeAndStop();
          }, 100);
        }
      };

      // Garantia 2: timeupdate do elemento de áudio
      const targetEndTime = (duration > 0) ? (startSec + duration) : Infinity;
      audio.ontimeupdate = () => {
        if (duration > 0 && audio.currentTime >= targetEndTime) {
          console.log(`⏱️ PARANDO ÁUDIO: currentTime (${audio.currentTime.toFixed(1)}s) >= fim (${targetEndTime}s).`);
          this.stop();
        }
      };

      audio.onended = () => {
        this.stop();
      };

      audio.onerror = (err) => {
        console.error("Erro ao carregar arquivo de áudio:", err);
      };

      await audio.play();
      return true;
    } catch (err) {
      console.error("Falha ao reproduzir áudio via URL:", err);
      return false;
    }
  }

  // Reproduz áudio de vídeo do YouTube com suporte a início e fim
  playYouTube(videoId, title = "YouTube Áudio", options = {}) {
    const startSec = options.startSec !== undefined ? Number(options.startSec) : 0;
    const duration = options.duration !== undefined ? Number(options.duration) : 0;
    const endSec = duration > 0 ? (startSec + duration) : undefined;

    this.currentYouTubeOptions = { duration, startSec, endSec };

    if (!this.isYtReady || !this.ytPlayer) {
      console.log("⏳ Aguardando inicialização do player do YouTube...");
      this.pendingYtVideo = { id: videoId, title, options };
      return true;
    }

    try {
      this.isPlaying = true;
      if (this.onPlayStateChange) this.onPlayStateChange(true, `▶️ ${title}`);

      const ytC = document.getElementById("ytPlayerContainer");
      if (ytC) ytC.style.display = "block";

      this.ytPlayer.setVolume(this.volume * 100);
      this.ytPlayer.loadVideoById({
        videoId: videoId,
        startSeconds: startSec,
        endSeconds: endSec
      });
      this.ytPlayer.playVideo();
      console.log(`▶️ Disparado YouTube [${videoId}] | Início: ${startSec}s | Fim: ${endSec ? endSec + 's' : 'Fim'} | Duração: ${duration ? duration + 's' : 'Completa'}`);

      // Fallback de segurança caso o evento PLAYING atrase
      if (duration > 0) {
        if (this.durationTimer) clearInterval(this.durationTimer);
        const safetyStart = Date.now();
        this.durationTimer = setInterval(() => {
          const elapsed = (Date.now() - safetyStart) / 1000;
          if (elapsed >= (duration + 2.0)) {
            console.log(`⏱️ Fallback de segurança acionado: fechando YouTube.`);
            this.stop();
          }
        }, 200);
      }

      return true;
    } catch (err) {
      console.error("Erro ao tocar vídeo do YouTube:", err);
      return false;
    }
  }

  // Para qualquer reprodução em andamento (HTML5 Audio e YouTube)
  stop() {
    if (this.durationTimer) {
      clearInterval(this.durationTimer);
      clearTimeout(this.durationTimer);
      this.durationTimer = null;
    }
    this.currentYouTubeOptions = null;

    // 1. Para áudio HTML5
    if (this.currentAudioElement) {
      try {
        this.currentAudioElement.pause();
        this.currentAudioElement.ontimeupdate = null;
        this.currentAudioElement.onplaying = null;
        this.currentAudioElement.currentTime = 0;
        this.currentAudioElement.src = "";
      } catch (e) {}
      this.currentAudioElement = null;
    }
    
    // 2. Para YouTube Player
    if (this.ytPlayer) {
      try {
        if (typeof this.ytPlayer.stopVideo === "function") this.ytPlayer.stopVideo();
        if (typeof this.ytPlayer.pauseVideo === "function") this.ytPlayer.pauseVideo();
      } catch (e) {}
    }

    // 3. Força fechamento e envia comandos postMessage ao iframe do YouTube
    const ytC = document.getElementById("ytPlayerContainer");
    if (ytC) {
      ytC.style.display = "none";
      const iframe = ytC.querySelector("iframe");
      if (iframe && iframe.contentWindow) {
        try {
          iframe.contentWindow.postMessage('{"event":"command","func":"stopVideo","args":""}', '*');
          iframe.contentWindow.postMessage('{"event":"command","func":"pauseVideo","args":""}', '*');
        } catch (e) {}
      }
    }

    this.isPlaying = false;
    if (this.onPlayStateChange) this.onPlayStateChange(false, null);
  }

  // Ajusta o volume global (0.0 a 1.0) para todos os reprodutores
  setVolume(val) {
    this.volume = Math.max(0, Math.min(1, val));
    if (this.gainNode) {
      this.gainNode.gain.value = this.volume;
    }
    if (this.currentAudioElement) {
      this.currentAudioElement.volume = this.volume;
    }
    if (this.ytPlayer && typeof this.ytPlayer.setVolume === "function") {
      try {
        this.ytPlayer.setVolume(this.volume * 100);
      } catch (e) {}
    }
  }

  // Sino 1: Carrilhão Tradicional Westminster (4 Notas Harmônicas)
  playWestminsterChime() {
    if (!this.audioCtx) return false;

    this.isPlaying = true;
    if (this.onPlayStateChange) this.onPlayStateChange(true, "Sino Tradicional Westminster");

    const notes = [
      { freq: 440.00, dur: 0.8 }, // A4
      { freq: 392.00, dur: 0.8 }, // G4
      { freq: 349.23, dur: 0.8 }, // F4
      { freq: 261.63, dur: 1.6 }  // C4
    ];

    let startTime = this.audioCtx.currentTime + 0.05;

    notes.forEach((note) => {
      this.triggerBellHarmonics(note.freq, startTime, note.dur);
      startTime += note.dur * 0.75;
    });

    setTimeout(() => {
      this.isPlaying = false;
      if (this.onPlayStateChange) this.onPlayStateChange(false, null);
    }, (startTime - this.audioCtx.currentTime) * 1000);

    return true;
  }

  // Sino 2: Toque Simples (1 Badalada Encorpada)
  playSingleBell() {
    if (!this.audioCtx) return false;
    this.isPlaying = true;
    if (this.onPlayStateChange) this.onPlayStateChange(true, "Sino Simples (1 Toque)");

    const startTime = this.audioCtx.currentTime + 0.05;
    this.triggerBellHarmonics(523.25, startTime, 2.5); // C5

    setTimeout(() => {
      this.isPlaying = false;
      if (this.onPlayStateChange) this.onPlayStateChange(false, null);
    }, 2600);
    return true;
  }

  // Sino 3: Toque Duplo (2 Badaladas)
  playDoubleBell() {
    if (!this.audioCtx) return false;
    this.isPlaying = true;
    if (this.onPlayStateChange) this.onPlayStateChange(true, "Sino Duplo (2 Toques)");

    const start = this.audioCtx.currentTime + 0.05;
    this.triggerBellHarmonics(523.25, start, 1.2);
    this.triggerBellHarmonics(659.25, start + 0.8, 2.2);

    setTimeout(() => {
      this.isPlaying = false;
      if (this.onPlayStateChange) this.onPlayStateChange(false, null);
    }, 3100);
    return true;
  }

  // Sino 4: Sinal Moderno / Acorde Suave (Inspiração Aeroporto/Institucional)
  playModernChime() {
    if (!this.audioCtx) return false;
    this.isPlaying = true;
    if (this.onPlayStateChange) this.onPlayStateChange(true, "Sinal Institucional Suave");

    const start = this.audioCtx.currentTime + 0.05;
    const freqs = [392.00, 523.25, 659.25, 783.99]; // G4, C5, E5, G5
    
    freqs.forEach((f, i) => {
      this.triggerBellHarmonics(f, start + i * 0.22, 1.8);
    });

    setTimeout(() => {
      this.isPlaying = false;
      if (this.onPlayStateChange) this.onPlayStateChange(false, null);
    }, 2800);
    return true;
  }

  // Sinal 5: Alerta / Sinal Intermediário
  playAlertTone() {
    if (!this.audioCtx) return false;
    this.isPlaying = true;
    if (this.onPlayStateChange) this.onPlayStateChange(true, "Alerta / Atenção");

    const start = this.audioCtx.currentTime + 0.05;
    this.triggerBellHarmonics(880, start, 0.4);
    this.triggerBellHarmonics(880, start + 0.35, 0.4);
    this.triggerBellHarmonics(1046.5, start + 0.7, 1.5);

    setTimeout(() => {
      this.isPlaying = false;
      if (this.onPlayStateChange) this.onPlayStateChange(false, null);
    }, 2400);
    return true;
  }

  // Gerador de harmônicos realistas para sino acústico
  triggerBellHarmonics(fundFreq, startTime, duration) {
    // Harmônicos do sino: fundamental + oitava + terça menor (campanologia)
    const harmonics = [
      { ratio: 1.0, gain: 0.6 },
      { ratio: 2.0, gain: 0.3 },
      { ratio: 2.4, gain: 0.15 },
      { ratio: 3.0, gain: 0.1 }
    ];

    harmonics.forEach(h => {
      const osc = this.audioCtx.createOscillator();
      const gain = this.audioCtx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(fundFreq * h.ratio, startTime);

      gain.gain.setValueAtTime(0, startTime);
      gain.gain.linearRampToValueAtTime(h.gain * this.volume, startTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

      osc.connect(gain);
      gain.connect(this.gainNode);

      osc.start(startTime);
      osc.stop(startTime + duration);
    });
  }
}

export const audioEngine = new AudioEngine();
