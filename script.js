// ======================================================
// SISTEMA INTELIGENTE DE ATENDIMENTO
// FRONTEND INTEGRADO COM O BACKEND NO RENDER
// ======================================================

// O frontend e o backend estão no mesmo domínio.
// Não utilizar localhost:3000.
const API_BASE = "";

// ======================================================
// CLASSIFICAÇÃO
// ======================================================

function classificarPedido(mensagem) {
  const texto = mensagem.toLowerCase();

  if (
    texto.includes("urgente") ||
    texto.includes("erro") ||
    texto.includes("parado") ||
    texto.includes("não funciona")
  ) return "Urgente";

  if (
    texto.includes("preço") ||
    texto.includes("preco") ||
    texto.includes("orçamento") ||
    texto.includes("comprar")
  ) return "Comercial";

  return "Geral";
}

// ======================================================
// VALIDAÇÃO
// ======================================================

function validarFormulario(nome, contacto, email, mensagem, estado) {
  if (!nome) return "O nome é obrigatório.";

  const contactoLimpo = contacto.replace(/[\s-]/g, "");

  if (!/^\d{9}$/.test(contactoLimpo)) {
    return "O contacto tem de ter 9 dígitos.";
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return "Email inválido.";
  }

  if (!mensagem) return "A mensagem é obrigatória.";

  if (!estado) return "O estado é obrigatório.";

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
      `O servidor respondeu com um formato inesperado (${resposta.status}).`
    );
  }

  if (!resposta.ok) {
    throw new Error(
      resultado.erro || `Erro HTTP ${resposta.status}.`
    );
  }

  return resultado;
}

// ======================================================
// ENVIAR OU EDITAR PEDIDO
// ======================================================

let idAEditar = null;

async function enviarParaServidor(dados) {
  const endpoint = idAEditar
    ? `/pedidos/${idAEditar}`
    : "/pedidos";

  const metodo = idAEditar ? "PUT" : "POST";

  const resultado = await requisicaoAPI(endpoint, {
    method: metodo,
    body: JSON.stringify(dados)
  });

  return resultado.pedido;
}

// ======================================================
// FORMULÁRIO
// ======================================================

document.getElementById("formPedido").addEventListener(
  "submit",
  async function(event) {
    event.preventDefault();

    const nome = document.getElementById("nome").value.trim();
    const contacto = document.getElementById("contacto").value.trim();
    const email = document.getElementById("email").value.trim().toLowerCase();
    const mensagem = document.getElementById("mensagem").value.trim();
    const estado = document.getElementById("estado").value;

    const erroEl = document.getElementById("erro");
    const btnEnviar = document.getElementById("btnEnviar");
    const carregandoEl = document.getElementById("carregando");

    erroEl.textContent = "";

    const erro = validarFormulario(
      nome,
      contacto,
      email,
      mensagem,
      estado
    );

    if (erro) {
      erroEl.textContent = "❌ " + erro;
      return;
    }

    const estavaEditando = idAEditar !== null;

    btnEnviar.disabled = true;
    btnEnviar.textContent = "A enviar...";
    carregandoEl.classList.remove("escondido");

    try {
      const pedidoGuardado = await enviarParaServidor({
        nome,
        contacto,
        email,
        mensagem,
        estado
      });

      console.log("Pedido guardado:", pedidoGuardado);

      document.getElementById("confNome").textContent =
        pedidoGuardado.nome;

      document.getElementById("confContacto").textContent =
        pedidoGuardado.contacto;

      document.getElementById("confMensagem").textContent =
        pedidoGuardado.mensagem;

      document.getElementById("confCategoria").textContent =
        pedidoGuardado.categoria;

      document.getElementById("confId").textContent =
        "#" + pedidoGuardado.id + " - " + pedidoGuardado.data;

      document.getElementById("formPedido").classList.add("escondido");
      document.getElementById("confirmacao").classList.remove("escondido");

      idAEditar = null;

      document.getElementById("tituloForm").textContent = "Novo Pedido";
      document.getElementById("btnCancelarEdicao").classList.add("escondido");

      await carregarPedidos();

    } catch (erro) {
      console.error("Erro ao registar pedido:", erro);

      erroEl.textContent = "❌ " + erro.message;

    } finally {
      btnEnviar.disabled = false;
      btnEnviar.textContent = "Enviar Pedido";
      carregandoEl.classList.add("escondido");
    }
  }
);

// ======================================================
// LIMPAR FORMULÁRIO
// ======================================================

document.getElementById("btnLimpar").addEventListener("click", function() {
  idAEditar = null;

  document.getElementById("formPedido").reset();
  document.getElementById("erro").textContent = "";
  document.getElementById("tituloForm").textContent = "Novo Pedido";
  document.getElementById("btnEnviar").textContent = "Enviar Pedido";

  document.getElementById("btnCancelarEdicao")
    .classList.add("escondido");
});

// ======================================================
// NOVO PEDIDO APÓS CONFIRMAÇÃO
// ======================================================

document.getElementById("btnNovoPedido").addEventListener("click", function() {
  document.getElementById("confirmacao").classList.add("escondido");
  document.getElementById("formPedido").classList.remove("escondido");
  document.getElementById("formPedido").reset();
  document.getElementById("erro").textContent = "";
});

// ======================================================
// LISTAR PEDIDOS
// ======================================================

async function carregarPedidos() {
  const lista = document.getElementById("listaPedidos");

  lista.textContent = "A carregar pedidos...";

  try {
    const dados = await requisicaoAPI("/pedidos");

    lista.replaceChildren();

    if (!dados.pedidos || dados.pedidos.length === 0) {
      lista.textContent = "Nenhum pedido registado.";
      return;
    }

    dados.pedidos.forEach(p => {
      const card = document.createElement("div");

      card.style.border = "1px solid #ccc";
      card.style.padding = "12px";
      card.style.margin = "10px 0";
      card.style.borderRadius = "8px";

      const titulo = document.createElement("strong");
      titulo.textContent = `#${p.id} - ${p.nome} (${p.categoria})`;

      const detalhes = document.createElement("p");
      detalhes.textContent =
        `Contacto: ${p.contacto} | Email: ${p.email || "Sem email"}`;

      const mensagem = document.createElement("p");
      mensagem.textContent = `Mensagem: ${p.mensagem}`;

      const estado = document.createElement("p");
      estado.textContent = `Estado: ${p.estado || "Pendente"}`;

      const data = document.createElement("p");
      data.textContent = `Data: ${p.data}`;

      const btnEditar = document.createElement("button");
      btnEditar.textContent = "Editar";

      btnEditar.addEventListener("click", () => editarPedido(p.id));

      const btnEliminar = document.createElement("button");
      btnEliminar.textContent = "Eliminar";

      btnEliminar.addEventListener("click", () => eliminarPedido(p.id));

      card.append(
        titulo,
        detalhes,
        mensagem,
        estado,
        data,
        btnEditar,
        btnEliminar
      );

      lista.appendChild(card);
    });

  } catch (erro) {
    console.error("Erro ao carregar pedidos:", erro);
    lista.textContent = "Não foi possível carregar os pedidos: " + erro.message;
  }
}

// ======================================================
// EDITAR PEDIDO
// ======================================================

async function editarPedido(id) {
  try {
    const dados = await requisicaoAPI("/pedidos");
    const pedido = dados.pedidos.find(p => p.id === id);

    if (!pedido) {
      alert("Pedido não encontrado.");
      return;
    }

    document.getElementById("nome").value = pedido.nome;
    document.getElementById("contacto").value = pedido.contacto;
    document.getElementById("email").value = pedido.email || "";
    document.getElementById("mensagem").value = pedido.mensagem;
    document.getElementById("pedidoId").value = pedido.id;
    document.getElementById("estado").value = pedido.estado || "Pendente";

    idAEditar = pedido.id;

    document.getElementById("tituloForm").textContent =
      `A editar pedido #${pedido.id}`;

    document.getElementById("btnEnviar").textContent =
      "Guardar Alterações";

    document.getElementById("btnCancelarEdicao")
      .classList.remove("escondido");

    document.getElementById("formPedido").classList.remove("escondido");
    document.getElementById("confirmacao").classList.add("escondido");

    window.scrollTo({
      top: 0,
      behavior: "smooth"
    });

  } catch (erro) {
    console.error(erro);
    alert("Não foi possível carregar o pedido: " + erro.message);
  }
}

// ======================================================
// CANCELAR EDIÇÃO
// ======================================================

document.getElementById("btnCancelarEdicao").addEventListener("click", () => {
  idAEditar = null;

  document.getElementById("formPedido").reset();
  document.getElementById("tituloForm").textContent = "Novo Pedido";
  document.getElementById("btnEnviar").textContent = "Enviar Pedido";
  document.getElementById("btnCancelarEdicao").classList.add("escondido");
  document.getElementById("erro").textContent = "";
});

// ======================================================
// ELIMINAR PEDIDO
// ======================================================

async function eliminarPedido(id) {
  if (!confirm("Queres mesmo eliminar este pedido?")) return;

  try {
    await requisicaoAPI(`/pedidos/${id}`, {
      method: "DELETE"
    });

    await carregarPedidos();

  } catch (erro) {
    console.error(erro);
    alert("Não foi possível eliminar o pedido: " + erro.message);
  }
}

// ======================================================
// BOTÃO VER PEDIDOS
// ======================================================

document.getElementById("btnVerPedidos")
  .addEventListener("click", carregarPedidos);
