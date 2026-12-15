/* =====================================================
   SISTEMA INTELIGENTE DE ATENDIMENTO
   FRONTEND INTEGRADO COM NODE.JS
===================================================== */

const API = "";

// =====================================================
// ELEMENTOS
// =====================================================

const formPedido = document.getElementById("formPedido");
const listaPedidos = document.getElementById("listaPedidos");
const erroEl = document.getElementById("erro");
const btnEnviar = document.getElementById("btnEnviar");

let idAEditar = null;
let pedidosAtuais = [];

// =====================================================
// COMUNICAÇÃO COM O BACKEND
// =====================================================

async function apiRequest(rota, opcoes = {}) {
  const resposta = await fetch(API + rota, {
    ...opcoes,
    headers: {
      "Content-Type": "application/json",
      ...opcoes.headers
    }
  });

  const resultado = await resposta.json();

  if (!resposta.ok) {
    throw new Error(
      resultado.erro || "Ocorreu um erro no servidor."
    );
  }

  return resultado;
}

// =====================================================
// VERIFICAR SERVIDOR
// =====================================================

async function verificarServidor() {
  const indicador = document.getElementById("statusIndicador");
  const texto = document.getElementById("statusTexto");

  try {
    const dados = await apiRequest("/api/health");

    indicador.className = "status-dot online";

    texto.textContent = dados.banco === "MongoDB conectado"
      ? "Servidor e base de dados online"
      : "Servidor online · Base de dados desconectada";

  } catch (erro) {
    indicador.className = "status-dot offline";
    texto.textContent = "Servidor indisponível";
  }
}

// =====================================================
// VALIDAR FORMULÁRIO
// =====================================================

function validarFormulario(dados) {

  if (!dados.nome) {
    return "O nome do cliente é obrigatório.";
  }

  if (!dados.contacto) {
    return "O contacto é obrigatório.";
  }

  const contacto = dados.contacto.replace(/[\s-]/g, "");

  if (!/^\d{9}$/.test(contacto)) {
    return "O contacto deve conter 9 dígitos.";
  }

  if (!dados.email) {
    return "O email é obrigatório.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email)) {
    return "O email não é válido.";
  }

  if (!dados.mensagem) {
    return "Escreve a mensagem do cliente.";
  }

  return null;
}

// =====================================================
// RECOLHER DADOS DO FORMULÁRIO
// =====================================================

function obterDadosFormulario() {
  return {
    nome: document.getElementById("nome").value.trim(),
    contacto: document.getElementById("contacto").value.trim(),
    email: document.getElementById("email").value.trim().toLowerCase(),
    mensagem: document.getElementById("mensagem").value.trim(),
    estado: document.getElementById("estado").value
  };
}

// =====================================================
// LIMPAR FORMULÁRIO
// =====================================================

function limparFormulario() {
  formPedido.reset();

  idAEditar = null;

  erroEl.textContent = "";

  document.getElementById("tituloForm").textContent = "Novo pedido";

  btnEnviar.textContent = "Registar pedido";

  document.getElementById("btnCancelarEdicao")
    .classList.add("escondido");

  document.getElementById("confirmacao")
    .classList.add("escondido");

  formPedido.classList.remove("escondido");
}

// =====================================================
// CRIAR OU EDITAR PEDIDO
// =====================================================

formPedido.addEventListener("submit", async function(event) {

  event.preventDefault();

  erroEl.textContent = "";

  const dados = obterDadosFormulario();

  const erro = validarFormulario(dados);

  if (erro) {
    erroEl.textContent = erro;
    return;
  }

  btnEnviar.disabled = true;

  btnEnviar.textContent = "A processar...";

  document.getElementById("carregando")
    .classList.remove("escondido");

  try {

    let resultado;

    if (idAEditar !== null) {

      resultado = await apiRequest(
        `/pedidos/${idAEditar}`,
        {
          method: "PUT",
          body: JSON.stringify(dados)
        }
      );

    } else {

      resultado = await apiRequest(
        "/pedidos",
        {
          method: "POST",
          body: JSON.stringify(dados)
        }
      );

    }

    const pedido = resultado.pedido;

    document.getElementById("confNome").textContent = pedido.nome;

    document.getElementById("confContacto").textContent =
      pedido.contacto;

    document.getElementById("confCategoria").textContent =
      pedido.categoria;

    document.getElementById("confId").textContent =
      "#" + pedido.id + " · " + pedido.data;

    formPedido.classList.add("escondido");

    document.getElementById("confirmacao")
      .classList.remove("escondido");

    await carregarPedidos();

    idAEditar = null;

    document.getElementById("tituloForm").textContent =
      "Novo pedido";

    document.getElementById("btnCancelarEdicao")
      .classList.add("escondido");

  } catch (erro) {

    erroEl.textContent = erro.message;

  } finally {

    btnEnviar.disabled = false;

    btnEnviar.textContent = idAEditar !== null
      ? "Guardar alterações"
      : "Registar pedido";

    document.getElementById("carregando")
      .classList.add("escondido");

  }

});

// =====================================================
// CARREGAR PEDIDOS
// =====================================================

async function carregarPedidos() {

  listaPedidos.innerHTML =
    '<p class="empty-state">A carregar pedidos...</p>';

  try {

    const resultado = await apiRequest("/pedidos");

    pedidosAtuais = resultado.pedidos || [];

    atualizarEstatisticas();

    renderizarPedidos();

  } catch (erro) {

    listaPedidos.textContent =
      "Não foi possível carregar os pedidos: " + erro.message;

  }
}

// =====================================================
// ESTATÍSTICAS
// =====================================================

function atualizarEstatisticas() {

  document.getElementById("totalPedidos").textContent =
    pedidosAtuais.length;

  document.getElementById("totalPendentes").textContent =
    pedidosAtuais.filter(p => p.estado === "Pendente").length;

  document.getElementById("totalAtendimento").textContent =
    pedidosAtuais.filter(p => p.estado === "Em Atendimento").length;

  document.getElementById("totalResolvidos").textContent =
    pedidosAtuais.filter(p => p.estado === "Resolvido").length;

}

// =====================================================
// RENDERIZAR PEDIDOS
// =====================================================

function renderizarPedidos() {

  const pesquisa = document.getElementById("pesquisaPedidos")
    .value.toLowerCase().trim();

  const filtro = document.getElementById("filtroEstado").value;

  const filtrados = pedidosAtuais.filter(p => {

    const texto = [
      p.nome,
      p.email,
      p.contacto,
      p.mensagem,
      p.categoria
    ].join(" ").toLowerCase();

    const correspondePesquisa = texto.includes(pesquisa);

    const correspondeEstado = !filtro || p.estado === filtro;

    return correspondePesquisa && correspondeEstado;

  });

  listaPedidos.replaceChildren();

  if (filtrados.length === 0) {

    const vazio = document.createElement("p");

    vazio.className = "empty-state";

    vazio.textContent = "Nenhum pedido encontrado.";

    listaPedidos.appendChild(vazio);

    return;
  }

  filtrados.forEach(pedido => {

    const card = document.createElement("article");

    card.className = "order-card";

    const topo = document.createElement("div");
    topo.className = "order-top";

    const titulo = document.createElement("h4");

    titulo.textContent = `#${pedido.id} · ${pedido.nome}`;

    const estado = document.createElement("span");

    estado.className = "status-badge status-" +
      pedido.estado.toLowerCase().replace(/\s+/g, "-");

    estado.textContent = pedido.estado;

    topo.append(titulo, estado);

    const meta = document.createElement("p");

    meta.className = "order-meta";

    meta.textContent =
      `${pedido.contacto} · ${pedido.email || "Sem email"} · ${pedido.data}`;

    const categoria = document.createElement("p");

    categoria.className = "order-meta";

    categoria.textContent = "Categoria: " + pedido.categoria;

    const mensagem = document.createElement("p");

    mensagem.className = "order-message";

    mensagem.textContent = pedido.mensagem;

    const acoes = document.createElement("div");

    acoes.className = "order-actions";

    const btnEditar = document.createElement("button");

    btnEditar.textContent = "Editar";

    btnEditar.addEventListener("click", () => {
      editarPedido(pedido.id);
    });

    const btnAnalisar = document.createElement("button");

    btnAnalisar.textContent = "Analisar com IA";

    btnAnalisar.className = "analyze-btn";

    btnAnalisar.addEventListener("click", () => {
      analisarPedido(pedido.id);
    });

    const btnEliminar = document.createElement("button");

    btnEliminar.textContent = "Eliminar";

    btnEliminar.className = "delete-btn";

    btnEliminar.addEventListener("click", () => {
      eliminarPedido(pedido.id);
    });

    acoes.append(
      btnEditar,
      btnAnalisar,
      btnEliminar
    );

    card.append(
      topo,
      meta,
      categoria,
      mensagem,
      acoes
    );

    listaPedidos.appendChild(card);

  });

}

// =====================================================
// EDITAR PEDIDO
// =====================================================

function editarPedido(id) {

  const pedido = pedidosAtuais.find(p => p.id === id);

  if (!pedido) return;

  idAEditar = pedido.id;

  document.getElementById("nome").value = pedido.nome;

  document.getElementById("contacto").value = pedido.contacto;

  document.getElementById("email").value = pedido.email || "";

  document.getElementById("mensagem").value = pedido.mensagem;

  document.getElementById("estado").value =
    pedido.estado || "Pendente";

  document.getElementById("tituloForm").textContent =
    `Editar pedido #${pedido.id}`;

  btnEnviar.textContent = "Guardar alterações";

  document.getElementById("btnCancelarEdicao")
    .classList.remove("escondido");

  document.getElementById("confirmacao")
    .classList.add("escondido");

  formPedido.classList.remove("escondido");

  erroEl.textContent = "";

  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });

}

// =====================================================
// CANCELAR EDIÇÃO
// =====================================================

document.getElementById("btnCancelarEdicao")
  .addEventListener("click", limparFormulario);

// =====================================================
// LIMPAR
// =====================================================

document.getElementById("btnLimpar")
  .addEventListener("click", limparFormulario);

// =====================================================
// NOVO PEDIDO
// =====================================================

document.getElementById("btnNovoPedido")
  .addEventListener("click", limparFormulario);

// =====================================================
// ELIMINAR PEDIDO
// =====================================================

async function eliminarPedido(id) {

  const confirmar = confirm(
    `Tens a certeza de que pretendes eliminar o pedido #${id}?`
  );

  if (!confirmar) return;

  try {

    await apiRequest(`/pedidos/${id}`, {
      method: "DELETE"
    });

    await carregarPedidos();

  } catch (erro) {

    alert(erro.message);

  }

}

// =====================================================
// ANÁLISE INTELIGENTE DE PEDIDOS
// =====================================================

async function analisarPedido(id) {

  const painel = document.getElementById("painelAnalise");

  const resultado = document.getElementById("resultadoAnalise");

  painel.classList.remove("escondido");

  resultado.textContent = "A inteligência artificial está a analisar o pedido...";

  painel.scrollIntoView({
    behavior: "smooth",
    block: "start"
  });

  try {

    const dados = await apiRequest(
      "/ia/analisar-pedido",
      {
        method: "POST",
        body: JSON.stringify({ id })
      }
    );

    resultado.textContent = dados.analise;

  } catch (erro) {

    resultado.textContent = erro.message;

  }

}

// =====================================================
// FECHAR ANÁLISE
// =====================================================

document.getElementById("btnFecharAnalise")
  .addEventListener("click", () => {

    document.getElementById("painelAnalise")
      .classList.add("escondido");

  });

// =====================================================
// ASSISTENTE DE IA
// =====================================================

const formIA = document.getElementById("formIA");

const chatMensagens = document.getElementById("chatMensagens");

function adicionarMensagem(texto, tipo) {

  const mensagem = document.createElement("div");

  mensagem.className = "message " + tipo;

  mensagem.textContent = texto;

  chatMensagens.appendChild(mensagem);

  chatMensagens.scrollTop = chatMensagens.scrollHeight;

  return mensagem;
}

formIA.addEventListener("submit", async event => {

  event.preventDefault();

  const campo = document.getElementById("perguntaIA");

  const pergunta = campo.value.trim();

  const botao = document.getElementById("btnPerguntar");

  const estadoIA = document.getElementById("estadoIA");

  if (!pergunta) return;

  adicionarMensagem(pergunta, "user-message");

  campo.value = "";

  botao.disabled = true;

  botao.textContent = "A pensar...";

  estadoIA.textContent = "A aguardar resposta da inteligência artificial...";

  const mensagemIA = adicionarMensagem(
    "A analisar a tua pergunta...",
    "ai-message"
  );

  try {

    const dados = await apiRequest(
      "/ia/perguntar",
      {
        method: "POST",
        body: JSON.stringify({ pergunta })
      }
    );

    mensagemIA.textContent = dados.resposta;

    estadoIA.textContent =
      "Modelo utilizado: " + dados.modelo;

  } catch (erro) {

    mensagemIA.textContent = erro.message;

    estadoIA.textContent = "Não foi possível obter uma resposta.";

  } finally {

    botao.disabled = false;

    botao.textContent = "Enviar pergunta ↑";

  }

});

// =====================================================
// PESQUISA E FILTROS
// =====================================================

document.getElementById("pesquisaPedidos")
  .addEventListener("input", renderizarPedidos);

document.getElementById("filtroEstado")
  .addEventListener("change", renderizarPedidos);

// =====================================================
// BOTÕES DE ATUALIZAÇÃO
// =====================================================

document.getElementById("btnVerPedidos")
  .addEventListener("click", carregarPedidos);

document.getElementById("btnAtualizar")
  .addEventListener("click", async () => {

    await Promise.all([
      carregarPedidos(),
      verificarServidor()
    ]);

  });

// =====================================================
// ARRANQUE DO FRONTEND
// =====================================================

async function iniciarFrontend() {

  await verificarServidor();

  await carregarPedidos();

}

iniciarFrontend();
