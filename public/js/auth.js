// ==========================================================================
// GERENCIAMENTO DE AUTENTICAÇÃO + MODO DEMO (AUTH.JS)
// ==========================================================================

import {
  auth,
  isFirebaseConfigured,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail
} from "./firebase-config.js";
import { isDemoAuthActive, setDemoAuthActive } from "./demo-store.js";

// Elementos da Interface de Autenticação
const authSection = document.getElementById("authSection");
const adminDashboardSection = document.getElementById("adminDashboardSection");
const loginForm = document.getElementById("loginForm");
const loginEmailInput = document.getElementById("loginEmail");
const loginPasswordInput = document.getElementById("loginPassword");
const btnLogin = document.getElementById("btnLogin");
const btnDemoLogin = document.getElementById("btnDemoLogin");
const btnLogout = document.getElementById("btnLogout");
const currentUserContainer = document.getElementById("currentUserContainer");
const currentUserEmailEl = document.getElementById("currentUserEmail");
const authErrorMsg = document.getElementById("authErrorMsg");
const btnForgotPassword = document.getElementById("btnForgotPassword");

let currentUser = null;

function formatUserName(user) {
  if (!user) return "";
  if (user.displayName) return user.displayName;

  if (user.email) {
    const handle = user.email.split("@")[0];
    // Se tiver separadores como ponto, traço ou underline (ex: maria.silva)
    return handle
      .split(/[._-]+/)
      .filter(Boolean)
      .map(part => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
      .join(" ");
  }

  return "Administrador";
}

function enterDemoSession() {
  setDemoAuthActive(true);
  currentUser = {
    isDemo: true,
    displayName: "Visitante Demo",
    email: "demo@audioschool.local"
  };

  if (authSection) authSection.style.display = "none";
  if (adminDashboardSection) adminDashboardSection.style.display = "block";
  if (currentUserContainer) currentUserContainer.style.display = "flex";
  if (currentUserEmailEl) {
    currentUserEmailEl.textContent = "🧪 Modo Demo (Local)";
    currentUserEmailEl.title = "Sessão de demonstração sem credenciais";
  }
  hideAuthError();
  console.log("🧪 Sessão iniciada em Modo Demo (sem credenciais).");
  window.dispatchEvent(new CustomEvent("adminAuthReady", { detail: { user: currentUser } }));
}

function showLoginScreen() {
  if (authSection) authSection.style.display = "flex";
  if (adminDashboardSection) adminDashboardSection.style.display = "none";
  if (currentUserContainer) currentUserContainer.style.display = "none";
  if (currentUserEmailEl) currentUserEmailEl.textContent = "";
}

const wantsAutoDemo = new URLSearchParams(window.location.search).get("demo") === "1";

// Observador do Estado de Autenticação
if (auth && isFirebaseConfigured && !isDemoAuthActive() && !wantsAutoDemo) {
  onAuthStateChanged(auth, (user) => {
    if (isDemoAuthActive()) return;

    currentUser = user;
    if (user) {
      if (authSection) authSection.style.display = "none";
      if (adminDashboardSection) adminDashboardSection.style.display = "block";
      if (currentUserContainer) currentUserContainer.style.display = "flex";

      const userName = formatUserName(user);
      if (currentUserEmailEl) {
        currentUserEmailEl.textContent = `👤 ${userName}`;
        currentUserEmailEl.title = `Conectado como: ${user.email}`;
      }
      console.log(`🔐 Logado como: ${userName} (${user.email})`);

      window.dispatchEvent(new CustomEvent("adminAuthReady", { detail: { user } }));
    } else {
      showLoginScreen();
      console.log("🔒 Nenhum usuário logado.");
    }
  });
} else if (isDemoAuthActive() || wantsAutoDemo) {
  enterDemoSession();
} else {
  showLoginScreen();
  showAuthInfo(
    "Modo Demo disponível: clique em 'Entrar em Modo Demo' abaixo para testar sem credenciais, ou configure o .env para conectar ao Firebase."
  );
}

// Botão de Entrada em Modo Demo (Sem Credenciais)
if (btnDemoLogin) {
  btnDemoLogin.addEventListener("click", () => {
    enterDemoSession();
  });
}

// Submissão do Formulário de Login (Firebase)
if (loginForm) {
  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;

    if (!email || !password) {
      showAuthError("Por favor, preencha o e-mail e a senha.");
      return;
    }

    if (!auth || !isFirebaseConfigured) {
      showAuthError("Firebase não configurado no .env. Use o botão 'Entrar em Modo Demo' abaixo para acessar sem credenciais.");
      return;
    }

    try {
      btnLogin.disabled = true;
      btnLogin.textContent = "Entrando...";
      hideAuthError();

      setDemoAuthActive(false);
      await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
      handleAuthError(error, "login");
    } finally {
      btnLogin.disabled = false;
      btnLogin.textContent = "Entrar no Painel";
    }
  });
}

function handleAuthError(error, context = "login") {
  console.error(`Erro no ${context}:`, error);
  let message = `Falha (${error.code || 'desconhecida'}).`;

  if (error.code === "auth/api-key-not-valid" || (error.message && error.message.includes("api-key-not-valid"))) {
    message = "⚠️ Chave de API inválida ou com restrição no Google Cloud! Verifique o arquivo .env.";
  } else if (error.code === "auth/operation-not-allowed") {
    message = "⚠️ O provedor 'E-mail/senha' NÃO está ativado no Firebase Authentication.";
  } else if (error.code === "auth/invalid-credential" || error.code === "auth/user-not-found" || error.code === "auth/wrong-password") {
    message = "E-mail ou senha incorretos. Verifique o usuário no Firebase Authentication ou use o Modo Demo.";
  } else if (error.code === "auth/invalid-email") {
    message = "Formato de e-mail inválido. Digite um e-mail válido (ex: admin@instituicao.demo).";
  } else if (error.code === "auth/too-many-requests") {
    message = "Muitas tentativas sem sucesso. Aguarde 2 minutos antes de tentar novamente.";
  } else if (error.code === "auth/unauthorized-domain") {
    const currentHost = window.location.hostname || "seu-projeto.web.app";
    message = `Domínio não autorizado no Firebase Auth. Adicione '${currentHost}' em Authorized Domains.`;
  } else if (error.message) {
    message = `Erro: ${error.message} (${error.code})`;
  }

  showAuthError(message);
}

// Ação de Logout
if (btnLogout) {
  btnLogout.addEventListener("click", async () => {
    if (isDemoAuthActive()) {
      setDemoAuthActive(false);
      currentUser = null;
      showLoginScreen();
      console.log("👋 Sessão do Modo Demo encerrada.");
      return;
    }

    if (!auth) {
      showLoginScreen();
      return;
    }

    try {
      await signOut(auth);
      console.log("👋 Usuário desconectado.");
    } catch (err) {
      console.error("Erro ao sair:", err);
    }
  });
}

// Recuperação de Senha
if (btnForgotPassword) {
  btnForgotPassword.addEventListener("click", async (e) => {
    e.preventDefault();
    const email = loginEmailInput.value.trim();

    if (!auth || !isFirebaseConfigured) {
      showAuthInfo("Recuperação de senha requer Firebase configurado. Utilize o botão 'Entrar em Modo Demo' para testar.");
      return;
    }

    if (!email) {
      showAuthError("Digite seu e-mail no campo acima para receber o link de recuperação.");
      return;
    }

    try {
      await sendPasswordResetEmail(auth, email);
      alert(`Link de redefinição de senha enviado para: ${email}`);
      hideAuthError();
    } catch (err) {
      console.error("Erro ao enviar redefinição de senha:", err);
      showAuthError("Não foi possível enviar o e-mail de redefinição. Verifique o endereço.");
    }
  });
}

function showAuthError(msg) {
  if (authErrorMsg) {
    authErrorMsg.className = "badge badge-amber";
    authErrorMsg.textContent = msg;
    authErrorMsg.style.display = "block";
  }
}

function showAuthInfo(msg) {
  if (authErrorMsg) {
    authErrorMsg.className = "badge badge-primary";
    authErrorMsg.textContent = msg;
    authErrorMsg.style.display = "block";
  }
}

function hideAuthError() {
  if (authErrorMsg) {
    authErrorMsg.textContent = "";
    authErrorMsg.style.display = "none";
  }
}

export function getCurrentUser() {
  return currentUser;
}
