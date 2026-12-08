// ===== ETAPA 4 - Frontend com fetch real =====

function classificarPedido(mensagem) {
  const texto = mensagem.toLowerCase();
  if (texto.includes("urgente") || texto.includes("erro") || texto.includes("parado")) return "Urgente";
  if (texto.includes("preço") || texto.includes("orçamento") || texto.includes("comprar")) return "Comercial";
  return "Geral";
}

function validarFormulario(nome, contacto, email, mensagem, estado) {
  if (nome === "") return "Erro: O nome é obrigatório!";
  if (contacto === "") return "Erro: O contacto é obrigatório!";
  const contactoLimpo = contacto.replace(/[\s-]/g, "");
  if (contactoLimpo.length !== 9 || isNaN(contactoLimpo)) {
    return "Erro: O contacto tem de ter 9 dígitos.";
  }
  if (!email || !email.includes("@")) {
    return "Erro: Email inválido!";
  }
  if (mensagem === "") return "Erro: A mensagem é obrigatória!";
  if (estado === "") return "Erro: O estado é obrigatório!";
  return null;
}

// AGORA É REAL: faz fetch para o servidor Node.js
async function enviarParaServidor(dados) {
 
  const url = idAEditar 
  ? `http://localhost:3000/pedidos/${idAEditar}` 
  : "http://localhost:3000/pedidos";

  const metodo = idAEditar ? "PUT" : "POST";

  const resposta = await fetch(url, {
    method: metodo,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(dados)
  });

  const resultado = await resposta.json();

  if (!resposta.ok) {
    // Se o servidor devolveu 400, lançamos o erro dele
    throw new Error(resultado.erro || "Erro no servidor");
  }

  return resultado.pedido; // Devolve o pedido com ID real
}

document.getElementById("formPedido").addEventListener("submit", async function(event) {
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

  const erro = validarFormulario(nome, contacto, email, mensagem, estado);
  if (erro) {
    erroEl.textContent = "❌ " + erro;
    return;
  }

  btnEnviar.disabled = true;
  btnEnviar.textContent = "A enviar...";
  carregandoEl.classList.remove("escondido");

  try {
    // AWAIT aqui é obrigatório: espera que o servidor responda
    const pedidoGuardado = await enviarParaServidor({ nome, contacto, email, mensagem, estado });

    console.log("Servidor respondeu:", pedidoGuardado);

    document.getElementById("confNome").textContent = pedidoGuardado.nome;
    document.getElementById("confContacto").textContent = pedidoGuardado.contacto;
    document.getElementById("confMensagem").textContent = pedidoGuardado.mensagem;
    document.getElementById("confCategoria").textContent = pedidoGuardado.categoria;
    document.getElementById("confId").textContent = "#" + pedidoGuardado.id + " - " + pedidoGuardado.data;

    document.getElementById("formPedido").classList.add("escondido");
    document.getElementById("confirmacao").classList.remove("escondido");

    // Depois de guardar, volta ao modo Novo Pedido
    idAEditar = null;
    document.getElementById("tituloForm").textContent = "Novo Pedido";
    document.getElementById("btnEnviar").textContent = "Enviar Pedido";
    document.getElementById("btnCancelarEdicao").classList.add("escondido");
    carregarPedidos();

    // Depois de 3000ms = 3 segundo, volta sozinha para o novo pedido
    setTimeout(() => {
      document.getElementById("confirmacao").classList.add("escondido");
      document.getElementById("formPedido").classList.remove("escondido");
      document.getElementById("formPedido").reset();
    }, 3000);

  } catch (e) {
    console.error(e);
    erroEl.textContent = "❌ " + e.message + " (Verifica se o servidor está ligado na porta 3000)";
  } finally {
    btnEnviar.disabled = false;
    btnEnviar.textContent = "Enviar Pedido";
    carregandoEl.classList.add("escondido");
  }
});

document.getElementById("btnLimpar").addEventListener("click", function() {
  document.getElementById("formPedido").reset();
  document.getElementById("erro").textContent = "";
});

document.getElementById("btnNovoPedido").addEventListener("click", function() {
  document.getElementById("confirmacao").classList.add("escondido");
  document.getElementById("formPedido").reset();
  document.getElementById("formPedido").classList.remove("escondido");
});

// MOSTRAR PEDIDOS NA TELA
async function carregarPedidos() {
  const lista = document.getElementById("listaPedidos");
  try {
    const resposta = await fetch("http://localhost:3000/pedidos");
    const dados = await resposta.json();

    if (dados.pedidos.length === 0) {
      lista.innerHTML = "<p>Nenhum pedido ainda.</p>";
      return;
    }

    lista.innerHTML = dados.pedidos.map((p) => `
      <div style="border:1px solid #ccc; padding:10px; margin:10px 0;">
        <strong>#${p.id} - ${p.nome}</strong> - ${p.categoria}<br>
        Contacto: ${p.contacto}<br>
        Email: ${p.email || "Sem email"}<br>
        Mensagem: ${p.mensagem}<br>
        Estado: ${p.estado || "Pendente"}<br>
        Data: ${p.data}<br>
        <button onclick="editarPedido(${p.id})">Editar</button>
        <button onclick="eliminarPedido(${p.id})">Eliminar</button>
      </div>
    `).join("");
  } catch (e) {
    lista.innerHTML = "<p>Erro ao carregar pedidos. O servidor está ligado?</p>";
  }
}

// EDITAR - Pede os novos dados e envia
let idAEditar = null;

// EDITAR BONITO - Preenche o form
async function editarPedido(id) {
  // Vai buscar todos os pedidos e encontra o que clicaste
  const resposta = await fetch("http://localhost:3000/pedidos");
  const dados = await resposta.json();
  const pedido = dados.pedidos.find((p) => p.id === id);
  if (!pedido) return;

  // Preenche o form com os dados dele
  document.getElementById("nome").value = pedido.nome;
  document.getElementById("contacto").value = pedido.contacto;
  document.getElementById("email").value = pedido.email || "";
  document.getElementById("mensagem").value = pedido.mensagem;
  document.getElementById("pedidoId").value = pedido.id;
  document.getElementById("estado").value = pedido.estado || "Pendente";
  idAEditar = pedido.id;

  // Muda a cara do form para modo edição
  document.getElementById("tituloForm").textContent = `A editar pedido #${pedido.id}`;
  document.getElementById("btnEnviar").textContent = "Guardar Alterações";
  document.getElementById("btnCancelarEdicao").classList.remove("escondido");

  // Mostra o form e esconde a lista / confirmação
  document.getElementById("formPedido").classList.remove("escondido");
  document.getElementById("confirmacao").classList.add("escondido");

  // Leva o utilizador para o topo, onde está o form
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// CANCELAR EDIÇÃO - Volta ao normal
document.getElementById("btnCancelarEdicao").addEventListener("click", () => {
  idAEditar = null;
  document.getElementById("formPedido").reset();
  document.getElementById("tituloForm").textContent = "Novo Pedido";
  document.getElementById("btnEnviar").textContent = "Enviar Pedido";
  document.getElementById("btnCancelarEdicao").classList.add("escondido");
});

// ELIMINAR - Pede confirmação
async function eliminarPedido(id) {
  if (!confirm("Queres mesmo eliminar este pedido?")) return;
  await fetch(`http://localhost:3000/pedidos/${id}`, { method: "DELETE" });
  carregarPedidos();
}
//carregarPedidos();
document.getElementById("btnVerPedidos").addEventListener("click", carregarPedidos);
