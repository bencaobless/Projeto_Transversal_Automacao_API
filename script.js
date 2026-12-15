// ======================================================
// SISTEMA INTELIGENTE DE ATENDIMENTO
// FRONTEND COMPLETO - NODE.JS + MONGODB + GEMINI
// Compatível com o index.html actual
// ======================================================

// Frontend e backend estão no mesmo domínio.
// Não utilizar localhost:3000.
const API_BASE = "https://projeto-transversal-automacao-api.onrender.com";

// ======================================================
// ELEMENTOS DO DOM
// ======================================================

const $ = (id) => document.getElementById(id);

const elementos = {
  formPedido: $("formPedido"),
  nome: $("nome"),
  contacto: $("contacto"),
  email: $("email"),
  mensagem: $("mensagem"),
  estado: $("estado"),
  erro: $("erro"),
  btnEnviar: $("btnEnviar"),
  btnLimpar: $("btnLimpar"),
  btnCancelarEdicao: $("btnCancelarEdicao"),
  btnNovoPedido: $("btnNovoPedido"),
  carregando: $("carregando"),

  confirmacao: $("confirmacao"),
  confNome: $("confNome"),
  confContacto: $("confContacto"),
  confCategoria: $("confCategoria"),
  confId: $("confId"),

  tituloForm: $("tituloForm"),
  listaPedidos: $("listaPedidos"),
  btnVerPedidos: $("btnVerPedidos"),
  btnAtualizar: $("btnAtualizar"),

  statusIndicador: $("statusIndicador"),
  statusTexto: $("statusTexto"),

  totalPedidos: $("totalPedidos"),
  totalPendentes: $("totalPendentes"),
  totalAtendimento: $("totalAtendimento"),
  totalResolvidos: $("totalResolvidos"),

  pesquisaPedidos: $("pesquisaPedidos"),
  filtroEstado: $("filtroEstado"),

  formIA: $("formIA"),
  perguntaIA: $("perguntaIA"),
  btnPerguntar: $("btnPerguntar"),
  chatMensagens: $("chatMensagens"),
  estadoIA: $("estadoIA"),

  painelAnalise: $("painelAnalise"),
  resultadoAnalise: $("resultadoAnalise"),
  btnFecharAnalise: $("btnFecharAnalise")
};

// ======================================================
// ESTADO DA APLICAÇÃO
// ======================================================

let idAEditar = null;
let pedidosCache = [];
let pedidosCarregados = false;

// ======================================================
// FUNÇÕES AUXILIARES
// ======================================================

function mostrarElemento(elemento) {
  if (elemento) elemento.classList.remove("escondido");
}

function esconderElemento(elemento) {
  if (elemento) elemento.classList.add("escondido");
}

function definirTexto(elemento, texto) {
  if (elemento) elemento.textContent = texto ?? "";
}

function criarElemento(tag, texto, classe) {
  const elemento = document.createElement(tag);

  if (texto !== undefined && texto !== null) {
    elemento.textContent = texto;
  }

  if (classe) {
    elemento.className = classe;
  }

  return elemento;
}

function formatarData(data) {
  if (!data) return "Data não disponível";
  return String(data);
}

function normalizarTexto(texto) {
  return String(texto || "").toLowerCase().trim();
}

// ======================================================
// CLASSIFICAÇÃO DE PEDIDOS
// ======================================================

function classificarPedido(mensagem) {
  const texto = normalizarTexto(mensagem);

  if (
    texto.includes("urgente") ||
    texto.includes("erro") ||
    texto.includes("parado") ||
    texto.includes("não funciona") ||
    texto.includes("nao funciona")
  ) {
    return "Urgente";
  }

  if (
    texto.includes("preço") ||
    texto.includes("preco") ||
    texto.includes("orçamento") ||
    texto.includes("orcamento") ||
    texto.includes("comprar") ||
    texto.includes("quanto custa")
  ) {
    return "Comercial";
  }

  if (
    texto.includes("como") ||
    texto.includes("ajuda") ||
    texto.includes("dúvida") ||
    texto.includes("duvida")
  ) {
    return "Suporte";
  }

  return "Geral";
}

// ======================================================
// VALIDAÇÃO DO FORMULÁRIO
// ======================================================

function validarFormulario(nome, contacto, email, mensagem) {
  if (!nome) {
    return "O nome do cliente é obrigatório.";
  }

  const contactoLimpo = contacto.replace(/[\s-]/g, "");

  if (!/^\d{9}$/.test(contactoLimpo)) {
    return "O contacto deve conter exactamente 9 dígitos.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Introduz um endereço de email válido.";
  }

  if (!mensagem) {
    return "A mensagem do cliente é obrigatória.";
  }

  if (mensagem.length > 5000) {
    return "A mensagem não pode ultrapassar 5000 caracteres.";
  }

  return null;
}

// ======================================================
// COMUNICAÇÃO COM A API
// ======================================================

async function requisicaoAPI(endpoint, opcoes = {}) {
  const resposta = await fetch(`${API_BASE}${endpoint}`, {
    ...opcoes,
    headers: {
      "Content-Type": "application/json",
      ...(opcoes.headers || {})
    }
  });

  let resultado;

  try {
    resultado = await resposta.json();
  } catch {
    throw new Error(
      `Resposta inválida do servidor. Código HTTP: ${resposta.status}.`
    );
  }

  if (!resposta.ok) {
    throw new Error(
      resultado.erro ||
      resultado.mensagem ||
      `Erro HTTP ${resposta.status}.`
    );
  }

  return resultado;
}

// ======================================================
// ESTADO DO SERVIDOR
// ======================================================

async function verificarServidor() {
  try {
    const dados = await requisicaoAPI("/api/health");

    if (dados.sucesso) {
      elementos.statusIndicador.classList.remove("offline");
      elementos.statusIndicador.classList.add("online");

      definirTexto(
        elementos.statusTexto,
        dados.banco || "Servidor online"
      );

      return true;
    }

    throw new Error("Servidor indisponível.");

  } catch (erro) {
    console.error("Erro de ligação:", erro);

    elementos.statusIndicador.classList.remove("online");
    elementos.statusIndicador.classList.add("offline");

    definirTexto(
      elementos.statusTexto,
      "Servidor indisponível"
    );

    return false;
  }
}

// ======================================================
// REGISTAR OU EDITAR PEDIDO
// ======================================================

async function enviarParaServidor(dados) {
  const editando = idAEditar !== null;

  const endpoint = editando
    ? `/pedidos/${idAEditar}`
    : "/pedidos";

  const metodo = editando ? "PUT" : "POST";

  const resultado = await requisicaoAPI(endpoint, {
    method: metodo,
    body: JSON.stringify(dados)
  });

  if (!resultado.pedido) {
    throw new Error(
      "O servidor não devolveu os dados do pedido."
    );
  }

  return resultado.pedido;
}

// ======================================================
// RESET DO FORMULÁRIO
// ======================================================

function limparFormulario() {
  idAEditar = null;

  elementos.formPedido.reset();

  definirTexto(elementos.erro, "");
  definirTexto(elementos.tituloForm, "Novo pedido");

  elementos.btnEnviar.textContent = "Registar pedido";
  elementos.btnEnviar.disabled = false;

  esconderElemento(elementos.btnCancelarEdicao);
  esconderElemento(elementos.carregando);
}

// ======================================================
// MOSTRAR CONFIRMAÇÃO
// ======================================================

function mostrarConfirmacao(pedido) {
  definirTexto(elementos.confNome, pedido.nome);
  definirTexto(elementos.confContacto, pedido.contacto);
  definirTexto(
    elementos.confCategoria,
    pedido.categoria || classificarPedido(pedido.mensagem)
  );

  definirTexto(
    elementos.confId,
    `#${pedido.id} - ${formatarData(pedido.data)}`
  );

  esconderElemento(elementos.formPedido);
  mostrarElemento(elementos.confirmacao);
}

// ======================================================
// SUBMISSÃO DO FORMULÁRIO
// ======================================================

elementos.formPedido.addEventListener("submit", async (event) => {
  event.preventDefault();

  const nome = elementos.nome.value.trim();
  const contacto = elementos.contacto.value.trim();
  const email = elementos.email.value.trim().toLowerCase();
  const mensagem = elementos.mensagem.value.trim();
  const estado = elementos.estado.value;

  definirTexto(elementos.erro, "");

  const erroValidacao = validarFormulario(
    nome,
    contacto,
    email,
    mensagem
  );

  if (erroValidacao) {
    definirTexto(elementos.erro, `❌ ${erroValidacao}`);
    return;
  }

  const estavaEditando = idAEditar !== null;

  elementos.btnEnviar.disabled = true;
  elementos.btnEnviar.textContent = "A processar...";

  mostrarElemento(elementos.carregando);

  try {
    const pedidoGuardado = await enviarParaServidor({
      nome,
      contacto: contacto.replace(/[\s-]/g, ""),
      email,
      mensagem,
      estado
    });

    console.log("Pedido guardado com sucesso:", pedidoGuardado);

    idAEditar = null;

    if (estavaEditando) {
      esconderElemento(elementos.formPedido);
      definirTexto(elementos.erro, "");

      alert(`Pedido #${pedidoGuardado.id} actualizado com sucesso!`);

    } else {
      mostrarConfirmacao(pedidoGuardado);
    }

    limparFormulario();

    // A gravação já foi confirmada pelo servidor.
    // Uma falha ao actualizar a lista não altera esse resultado.
    carregarPedidos().catch((erro) => {
      console.error("Erro ao actualizar a lista:", erro);
    });

  } catch (erro) {
    console.error("Erro ao guardar pedido:", erro);

    definirTexto(
      elementos.erro,
      `❌ ${erro.message}`
    );

  } finally {
    elementos.btnEnviar.disabled = false;

    elementos.btnEnviar.textContent = idAEditar !== null
      ? "Guardar Alterações"
      : "Registar pedido";

    esconderElemento(elementos.carregando);
  }
});

// ======================================================
// BOTÃO LIMPAR
// ======================================================

elementos.btnLimpar.addEventListener("click", () => {
  limparFormulario();
});

// ======================================================
// CANCELAR EDIÇÃO
// ======================================================

elementos.btnCancelarEdicao.addEventListener("click", () => {
  limparFormulario();
  esconderElemento(elementos.confirmacao);
});

// ======================================================
// NOVO PEDIDO APÓS CONFIRMAÇÃO
// ======================================================

elementos.btnNovoPedido.addEventListener("click", () => {
  esconderElemento(elementos.confirmacao);
  mostrarElemento(elementos.formPedido);

  limparFormulario();
});

// ======================================================
// ESTATÍSTICAS
// ======================================================

function atualizarEstatisticas(pedidos) {
  const total = pedidos.length;

  const pendentes = pedidos.filter(
    p => p.estado === "Pendente"
  ).length;

  const emAtendimento = pedidos.filter(
    p => p.estado === "Em Atendimento"
  ).length;

  const resolvidos = pedidos.filter(
    p => p.estado === "Resolvido"
  ).length;

  definirTexto(elementos.totalPedidos, total);
  definirTexto(elementos.totalPendentes, pendentes);
  definirTexto(elementos.totalAtendimento, emAtendimento);
  definirTexto(elementos.totalResolvidos, resolvidos);
}

// ======================================================
// CRIAR CARTÃO DE PEDIDO
// ======================================================

function criarCartaoPedido(pedido) {
  const card = criarElemento("article", undefined, "order-card");

  const cabecalho = criarElemento("div", undefined, "order-header");

  const titulo = criarElemento(
    "strong",
    `#${pedido.id} - ${pedido.nome}`,
    "order-title"
  );

  const categoria = criarElemento(
    "span",
    pedido.categoria || "Geral",
    "order-category"
  );

  cabecalho.append(titulo, categoria);

  const contacto = criarElemento(
    "p",
    `Contacto: ${pedido.contacto || "Não informado"}`
  );

  const email = criarElemento(
    "p",
    `Email: ${pedido.email || "Não informado"}`
  );

  const mensagem = criarElemento(
    "p",
    `Mensagem: ${pedido.mensagem || ""}`
  );

  const estado = criarElemento(
    "p",
    `Estado: ${pedido.estado || "Pendente"}`,
    "order-status"
  );

  const data = criarElemento(
    "small",
    `Data: ${formatarData(pedido.data)}`
  );

  const acoes = criarElemento("div", undefined, "order-actions");

  const btnEditar = criarElemento(
    "button",
    "Editar",
    "btn-outline"
  );

  btnEditar.type = "button";
  btnEditar.addEventListener("click", () => {
    editarPedido(pedido.id);
  });

  const btnAnalisar = criarElemento(
    "button",
    "Analisar com IA",
    "btn-primary"
  );

  btnAnalisar.type = "button";
  btnAnalisar.addEventListener("click", () => {
    analisarPedido(pedido.id, btnAnalisar);
  });

  const btnEliminar = criarElemento(
    "button",
    "Eliminar",
    "btn-light"
  );

  btnEliminar.type = "button";
  btnEliminar.addEventListener("click", () => {
    eliminarPedido(pedido.id);
  });

  acoes.append(btnEditar, btnAnalisar, btnEliminar);

  card.append(
    cabecalho,
    contacto,
    email,
    mensagem,
    estado,
    data,
    acoes
  );

  return card;
}

// ======================================================
// PESQUISA E FILTROS
// ======================================================

function filtrarPedidos() {
  const pesquisa = normalizarTexto(
    elementos.pesquisaPedidos.value
  );

  const estadoSelecionado = elementos.filtroEstado.value;

  const filtrados = pedidosCache.filter((pedido) => {
    const correspondePesquisa = [
      pedido.nome,
      pedido.email,
      pedido.contacto,
      pedido.mensagem,
      pedido.categoria,
      pedido.id
    ].some(valor =>
      normalizarTexto(valor).includes(pesquisa)
    );

    const correspondeEstado =
      !estadoSelecionado ||
      pedido.estado === estadoSelecionado;

    return correspondePesquisa && correspondeEstado;
  });

  renderizarPedidos(filtrados);
}

// ======================================================
// RENDERIZAR LISTA
// ======================================================

function renderizarPedidos(pedidos) {
  elementos.listaPedidos.replaceChildren();

  if (!pedidos.length) {
    const vazio = criarElemento(
      "p",
      pedidosCarregados
        ? "Nenhum pedido encontrado."
        : "A carregar pedidos...",
      "empty-state"
    );

    elementos.listaPedidos.appendChild(vazio);
    return;
  }

  pedidos.forEach((pedido) => {
    elementos.listaPedidos.appendChild(
      criarCartaoPedido(pedido)
    );
  });
}

// ======================================================
// CARREGAR PEDIDOS
// ======================================================

async function carregarPedidos() {
  try {
    const dados = await requisicaoAPI("/pedidos");

    pedidosCache = Array.isArray(dados.pedidos)
      ? dados.pedidos
      : [];

    pedidosCarregados = true;

    atualizarEstatisticas(pedidosCache);
    filtrarPedidos();

    return pedidosCache;

  } catch (erro) {
    console.error("Erro ao carregar pedidos:", erro);

    elementos.listaPedidos.replaceChildren();

    const mensagem = criarElemento(
      "p",
      `Não foi possível carregar os pedidos: ${erro.message}`,
      "empty-state"
    );

    elementos.listaPedidos.appendChild(mensagem);

    throw erro;
  }
}

// ======================================================
// EDITAR PEDIDO
// ======================================================

async function editarPedido(id) {
  try {
    let pedido = pedidosCache.find(
      p => Number(p.id) === Number(id)
    );

    if (!pedido) {
      await carregarPedidos();

      pedido = pedidosCache.find(
        p => Number(p.id) === Number(id)
      );
    }

    if (!pedido) {
      alert("Pedido não encontrado.");
      return;
    }

    idAEditar = pedido.id;

    elementos.nome.value = pedido.nome || "";
    elementos.contacto.value = pedido.contacto || "";
    elementos.email.value = pedido.email || "";
    elementos.mensagem.value = pedido.mensagem || "";
    elementos.estado.value = pedido.estado || "Pendente";

    definirTexto(
      elementos.tituloForm,
      `A editar pedido #${pedido.id}`
    );

    elementos.btnEnviar.textContent = "Guardar Alterações";

    mostrarElemento(elementos.formPedido);
    esconderElemento(elementos.confirmacao);
    mostrarElemento(elementos.btnCancelarEdicao);

    definirTexto(elementos.erro, "");

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  } catch (erro) {
    console.error("Erro ao preparar edição:", erro);

    alert(
      "Não foi possível carregar o pedido: " + erro.message
    );
  }
}

// ======================================================
// ELIMINAR PEDIDO
// ======================================================

async function eliminarPedido(id) {
  const confirmar = confirm(
    `Tens a certeza de que pretendes eliminar o pedido #${id}?`
  );

  if (!confirmar) return;

  try {
    await requisicaoAPI(`/pedidos/${id}`, {
      method: "DELETE"
    });

    pedidosCache = pedidosCache.filter(
      p => Number(p.id) !== Number(id)
    );

    atualizarEstatisticas(pedidosCache);
    filtrarPedidos();

    console.log(`Pedido #${id} eliminado.`);

  } catch (erro) {
    console.error("Erro ao eliminar pedido:", erro);

    alert(
      "Não foi possível eliminar o pedido: " + erro.message
    );
  }
}

// ======================================================
// BOTÕES DE ACTUALIZAÇÃO
// ======================================================

elementos.btnVerPedidos.addEventListener("click", () => {
  carregarPedidos().catch(() => {});
});

elementos.btnAtualizar.addEventListener("click", async () => {
  elementos.btnAtualizar.disabled = true;
  elementos.btnAtualizar.textContent = "A actualizar...";

  try {
    await verificarServidor();
    await carregarPedidos();

  } catch (erro) {
    console.error("Erro ao actualizar dados:", erro);

  } finally {
    elementos.btnAtualizar.disabled = false;
    elementos.btnAtualizar.textContent = "↻ Atualizar dados";
  }
});

// ======================================================
// EVENTOS DE PESQUISA E FILTRO
// ======================================================

elementos.pesquisaPedidos.addEventListener(
  "input",
  filtrarPedidos
);

elementos.filtroEstado.addEventListener(
  "change",
  filtrarPedidos
);

// ======================================================
// CHAT - ASSISTENTE DE INTELIGÊNCIA ARTIFICIAL
// ======================================================

function adicionarMensagemChat(texto, tipo = "ai-message") {
  const mensagem = criarElemento(
    "div",
    texto,
    `message ${tipo}`
  );

  elementos.chatMensagens.appendChild(mensagem);

  elementos.chatMensagens.scrollTop =
    elementos.chatMensagens.scrollHeight;

  return mensagem;
}

// ======================================================
// ENVIAR PERGUNTA PARA GEMINI
// ======================================================

elementos.formIA.addEventListener("submit", async (event) => {
  event.preventDefault();

  const pergunta = elementos.perguntaIA.value.trim();

  if (!pergunta) {
    definirTexto(
      elementos.estadoIA,
      "Escreve uma pergunta antes de enviar."
    );

    return;
  }

  if (pergunta.length > 5000) {
    definirTexto(
      elementos.estadoIA,
      "A pergunta não pode ultrapassar 5000 caracteres."
    );

    return;
  }

  adicionarMensagemChat(pergunta, "user-message");

  elementos.perguntaIA.value = "";

  elementos.btnPerguntar.disabled = true;
  elementos.btnPerguntar.textContent = "A pensar...";

  definirTexto(
    elementos.estadoIA,
    "A inteligência artificial está a preparar uma resposta..."
  );

  try {
    const resultado = await requisicaoAPI("/ia/perguntar", {
      method: "POST",
      body: JSON.stringify({ pergunta })
    });

    adicionarMensagemChat(
      resultado.resposta || "Não foi possível obter uma resposta."
    );

    definirTexto(
      elementos.estadoIA,
      `Resposta gerada por ${resultado.modelo || "Gemini"}.`
    );

  } catch (erro) {
    console.error("Erro no assistente IA:", erro);

    adicionarMensagemChat(
      `Não foi possível obter uma resposta: ${erro.message}`,
      "error-message"
    );

    definirTexto(
      elementos.estadoIA,
      "Verifica a ligação ao servidor e a configuração da API Gemini."
    );

  } finally {
    elementos.btnPerguntar.disabled = false;
    elementos.btnPerguntar.textContent = "Enviar pergunta ↑";
    elementos.perguntaIA.focus();
  }
});

// ======================================================
// ANÁLISE INDIVIDUAL DE PEDIDOS COM IA
// ======================================================

async function analisarPedido(id, botao) {
  const textoOriginal = botao.textContent;

  botao.disabled = true;
  botao.textContent = "A analisar...";

  definirTexto(
    elementos.resultadoAnalise,
    "A inteligência artificial está a analisar o pedido..."
  );

  mostrarElemento(elementos.painelAnalise);

  elementos.painelAnalise.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  try {
    const resultado = await requisicaoAPI(
      "/ia/analisar-pedido",
      {
        method: "POST",
        body: JSON.stringify({ id })
      }
    );

    elementos.resultadoAnalise.replaceChildren();

    const analise = criarElemento(
      "div",
      resultado.analise || "Não foi possível gerar a análise.",
      "analysis-content"
    );

    elementos.resultadoAnalise.appendChild(analise);

  } catch (erro) {
    console.error("Erro ao analisar pedido:", erro);

    definirTexto(
      elementos.resultadoAnalise,
      `Não foi possível analisar o pedido: ${erro.message}`
    );

  } finally {
    botao.disabled = false;
    botao.textContent = textoOriginal;
  }
}

// ======================================================
// FECHAR PAINEL DE ANÁLISE
// ======================================================

elementos.btnFecharAnalise.addEventListener("click", () => {
  esconderElemento(elementos.painelAnalise);
});

// ======================================================
// INICIALIZAÇÃO DO SISTEMA
// ======================================================

async function iniciarAplicacao() {
  console.log(
    "Sistema Inteligente de Atendimento iniciado."
  );

  await verificarServidor();

  try {
    await carregarPedidos();
  } catch (erro) {
    console.error(
      "A aplicação iniciou, mas não conseguiu carregar os pedidos:",
      erro.message
    );
  }
}

iniciarAplicacao();
