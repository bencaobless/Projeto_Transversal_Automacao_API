// ===== ETAPA 4 - Servidor Real com Node.js =====
const http = require("http");
const fs = require("fs");
const path = require("path");

const PORTA = 3000;
const FICHEIRO_PEDIDOS = path.join(__dirname, "pedidos.json");

// Função para ler os pedidos que já existem
function lerPedidos() {
  try {
    if (!fs.existsSync(FICHEIRO_PEDIDOS)) {
      return [];
    }
    const conteudo = fs.readFileSync(FICHEIRO_PEDIDOS, "utf-8");
    if (conteudo.trim() === "") return [];
    return JSON.parse(conteudo);
  } catch (e) {
    console.log("Erro a ler pedidos.json, a começar vazio:", e.message);
    return [];
  }
}

// Função para guardar pedidos no ficheiro
function guardarPedidos(pedidos) {
  fs.writeFileSync(FICHEIRO_PEDIDOS, JSON.stringify(pedidos, null, 2), "utf-8");
}

// Função para classificar - igual à que tens no frontend
function classificarPedido(mensagem) {
  const texto = mensagem.toLowerCase();
  if (texto.includes("urgente") || texto.includes("erro") || texto.includes("parado") || texto.includes("não funciona")) {
    return "Urgente";
  }
  if (texto.includes("preço") || texto.includes("preco") || texto.includes("orçamento") || texto.includes("comprar") || texto.includes("quanto custa")) {
    return "Comercial";
  }
  if (texto.includes("como") || texto.includes("ajuda") || texto.includes("dúvida") || texto.includes("duvida")) {
    return "Suporte";
  }
  return "Geral";
}

const server = http.createServer((req, res) => {
  // Permite que o frontend (Live Server na porta 5500) fale com este servidor (porta 3000)
  // Isto chama-se CORS. Sem isto, o navegador bloqueia o fetch.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  // O navegador manda primeiro um OPTIONS para perguntar se pode enviar
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }

  // ROTA 1: POST /pedidos - Receber um novo pedido
  if (req.method === "POST" && req.url === "/pedidos") {
    let corpo = "";
    req.on("data", (chunk) => { corpo += chunk; });
    req.on("end", () => {
      try {
        const dados = JSON.parse(corpo);
        const nome = (dados.nome || "").trim();
        const contacto = (dados.contacto || "").trim().replace(/[\s-]/g, "");
        const email = (dados.email || "").trim().toLowerCase();
        const mensagem = (dados.mensagem || "").trim();
        const estado = dados.estado || "Pendente";

        // Validação também no servidor - nunca confies só no frontend
        if (!nome || !contacto || !mensagem) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ sucesso: false, erro: "Todos os campos são obrigatórios!" }));
          return;
        }
        if (contacto.length !== 9 || isNaN(contacto)) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ sucesso: false, erro: "O contacto tem de ter 9 dígitos." }));
          return;
        }

        if (!email || !email.includes("@") || !email.includes(".")) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ sucesso: false, erro: "Email inválido!" }));
          return;
        }

        const pedidos = lerPedidos();

        // NOVA REGRA: Bloquear só se for mesmo email + mesma mensagem + ainda Pendente
        const duplicadoPendente = pedidos.some((p) => 
          p.email && p.email.toLowerCase() === email &&
          p.mensagem.toLowerCase() === mensagem.toLowerCase() &&
          p.estado === "Pendente"
        );

        if (duplicadoPendente) {
          res.writeHead(409, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ sucesso: false, erro: "Já existe um pedido pendente com este email e esta mensagem!" }));
          return;
        }

        const novoPedido = {
          id: pedidos.length > 0 ? pedidos[pedidos.length - 1].id + 1 : 1,
          nome,
          contacto,
          email,
          mensagem,
          categoria: classificarPedido(mensagem),
          estado: estado,
          data: new Date().toLocaleString("pt-PT")
        };

        pedidos.push(novoPedido);
        guardarPedidos(pedidos);

        console.log(`✅ Novo pedido #${novoPedido.id} - ${novoPedido.nome} - ${novoPedido.categoria}`);

        res.writeHead(201, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sucesso: true, pedido: novoPedido }));
      } catch (e) {
        res.writeHead(400, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sucesso: false, erro: "JSON inválido" }));
      }
    });
    return;
  }

  // ROTA 2: GET /pedidos - Ver todos os pedidos (para testares)
  if (req.method === "GET" && req.url === "/pedidos") {
    const pedidos = lerPedidos();
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ sucesso: true, total: pedidos.length, pedidos }));
    return;
  }

  // ROTA 3: PUT /pedidos/1 - Editar um pedido
if (req.method === "PUT" && req.url.startsWith("/pedidos/")) {
  const id = parseInt(req.url.split("/")[2]);
  let corpo = "";
  req.on("data", (chunk) => { corpo += chunk; });
  req.on("end", () => {
    try {
      const dados = JSON.parse(corpo);
      const pedidos = lerPedidos();
      const index = pedidos.findIndex((p) => p.id === id);

      if (index === -1) {
        res.writeHead(404, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sucesso: false, erro: "Pedido não encontrado" }));
        return;
      }

      pedidos[index].nome = (dados.nome || pedidos[index].nome).trim();
      pedidos[index].contacto = (dados.contacto || pedidos[index].contacto).trim().replace(/[\s-]/g, "");
      pedidos[index].email = (dados.email || pedidos[index].email).trim().toLowerCase();
      pedidos[index].mensagem = (dados.mensagem || pedidos[index].mensagem).trim();
      pedidos[index].categoria = classificarPedido(pedidos[index].mensagem);
      pedidos[index].estado = dados.estado || pedidos[index].estado || "Pendente";

      const duplicadoPendente = pedidos.some((p) => 
        p.id !== id &&
        p.email && p.email.toLowerCase() === (dados.email || pedidos[index].email).toLowerCase() &&
        p.mensagem.toLowerCase() === (dados.mensagem || pedidos[index].mensagem).toLowerCase() &&
        p.estado === "Pendente"
      );

      if (duplicadoPendente) {
        res.writeHead(409, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ sucesso: false, erro: "Já existe um pedido pendente com este email e esta mensagem!" }));
        return;
      }

      guardarPedidos(pedidos);
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ sucesso: true, pedido: pedidos[index] }));
    } catch (e) {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ sucesso: false, erro: "JSON inválido" }));
    }
  });
  return;
}

// ROTA 4: DELETE /pedidos/1 - Eliminar um pedido
if (req.method === "DELETE" && req.url.startsWith("/pedidos/")) {
  const id = parseInt(req.url.split("/")[2]);
  let pedidos = lerPedidos();
  const antes = pedidos.length;
  pedidos = pedidos.filter((p) => p.id !== id);

  if (pedidos.length === antes) {
    res.writeHead(404, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ sucesso: false, erro: "Pedido não encontrado" }));
    return;
  }

  guardarPedidos(pedidos);
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ sucesso: true, mensagem: "Pedido eliminado" }));
  return;
}

  // Rota não encontrada
  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ sucesso: false, erro: "Rota não encontrada" }));
});

server.listen(PORTA, () => {
  console.log(`🚀 Servidor a correr em http://localhost:${PORTA}`);
  console.log(`📝 POST /pedidos - para criar pedido`);
  console.log(`📋 GET  /pedidos - para ver todos os pedidos`);
});
