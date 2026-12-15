/* =====================================================
   SISTEMA INTELIGENTE DE ATENDIMENTO
   BACKEND + FRONTEND INTEGRADO
   NODE.JS + MONGODB ATLAS + GOOGLE GEMINI
===================================================== */

const http = require("http");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");

// =====================================================
// CONFIGURAÇÕES
// =====================================================

const PORTA = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

const PASTA_FRONTEND = __dirname;

if (!MONGODB_URI) {
  console.error("ERRO: MONGODB_URI não configurada.");
  process.exit(1);
}

// =====================================================
// MODELO DE PEDIDOS
// =====================================================

const pedidoSchema = new mongoose.Schema({
  id: {
    type: Number,
    unique: true,
    required: true
  },

  nome: {
    type: String,
    required: true,
    trim: true
  },

  contacto: {
    type: String,
    required: true,
    trim: true
  },

  email: {
    type: String,
    required: true,
    lowercase: true,
    trim: true
  },

  mensagem: {
    type: String,
    required: true,
    trim: true
  },

  categoria: {
    type: String,
    default: "Geral"
  },

  estado: {
    type: String,
    enum: [
      "Pendente",
      "Em Atendimento",
      "Resolvido",
      "Cancelado"
    ],
    default: "Pendente"
  },

  data: {
    type: String,
    default: () => new Date().toLocaleString("pt-PT")
  }

}, {
  versionKey: false
});

const Pedido = mongoose.model("Pedido", pedidoSchema);

// =====================================================
// CONTADOR AUTOMÁTICO
// =====================================================

const contadorSchema = new mongoose.Schema({
  _id: String,
  sequencia: {
    type: Number,
    default: 0
  }
}, {
  versionKey: false
});

const Contador = mongoose.model("Contador", contadorSchema);

async function gerarId() {
  const contador = await Contador.findOneAndUpdate(
    { _id: "pedidos" },
    { $inc: { sequencia: 1 } },
    {
      new: true,
      upsert: true,
      setDefaultsOnInsert: true
    }
  );

  return contador.sequencia;
}

// =====================================================
// CLASSIFICAÇÃO AUTOMÁTICA
// =====================================================

function classificarPedido(mensagem) {
  const texto = mensagem.toLowerCase();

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

// =====================================================
// GEMINI AI
// =====================================================

let geminiClient = null;

async function obterGemini() {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY não configurada.");
  }

  if (!geminiClient) {
    const { GoogleGenAI } = await import("@google/genai");

    geminiClient = new GoogleGenAI({
      apiKey: GEMINI_API_KEY
    });
  }

  return geminiClient;
}

async function consultarGemini(prompt, instrucaoSistema) {
  const ai = await obterGemini();

  const resultado = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      systemInstruction: instrucaoSistema,
      temperature: 0.4,
      maxOutputTokens: 1500
    }
  });

  return resultado.text || "Não foi possível gerar uma resposta.";
}

// =====================================================
// RESPOSTAS JSON
// =====================================================

function responder(res, status, dados) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });

  res.end(JSON.stringify(dados));
}

// =====================================================
// LER CORPO DA REQUISIÇÃO
// =====================================================

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let corpo = "";

    req.on("data", chunk => {
      corpo += chunk;

      if (Buffer.byteLength(corpo) > 1024 * 1024) {
        reject(new Error("Corpo demasiado grande."));
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(corpo ? JSON.parse(corpo) : {});
      } catch {
        reject(new Error("JSON inválido."));
      }
    });

    req.on("error", reject);
  });
}

// =====================================================
// VALIDAR PEDIDO
// =====================================================

function validarPedido(dados) {
  const nome = String(dados.nome || "").trim();

  const contacto = String(dados.contacto || "")
    .trim()
    .replace(/[\s-]/g, "");

  const email = String(dados.email || "")
    .trim()
    .toLowerCase();

  const mensagem = String(dados.mensagem || "").trim();

  if (!nome || !contacto || !email || !mensagem) {
    return { erro: "Preenche todos os campos obrigatórios." };
  }

  if (!/^\d{9}$/.test(contacto)) {
    return { erro: "O contacto deve ter 9 dígitos." };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { erro: "Email inválido." };
  }

  return {
    nome,
    contacto,
    email,
    mensagem
  };
}

// =====================================================
// VERIFICAR PEDIDOS DUPLICADOS
// =====================================================

async function existeDuplicado(email, mensagem, ignorarId = null) {
  const filtro = {
    email,
    estado: "Pendente"
  };

  if (ignorarId !== null) {
    filtro.id = { $ne: ignorarId };
  }

  const pedidos = await Pedido.find(filtro)
    .select("id mensagem")
    .lean();

  return pedidos.some(p =>
    p.mensagem.toLowerCase() === mensagem.toLowerCase()
  );
}

// =====================================================
// SERVIR FRONTEND
// =====================================================

const tiposMime = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp"
};

function servirFrontend(req, res, pathname) {
  let caminho;

  try {
    caminho = decodeURIComponent(pathname);
  } catch {
    return responder(res, 400, {
      sucesso: false,
      erro: "Endereço inválido."
    });
  }

  if (caminho === "/") {
    caminho = "/index.html";
  }

  const ficheiro = path.resolve(
    PASTA_FRONTEND,
    "." + caminho
  );

  if (
    ficheiro !== PASTA_FRONTEND &&
    !ficheiro.startsWith(PASTA_FRONTEND + path.sep)
  ) {
    return responder(res, 403, {
      sucesso: false,
      erro: "Acesso não permitido."
    });
  }

  fs.readFile(ficheiro, (erro, conteudo) => {
    if (erro) {
      return responder(res, 404, {
        sucesso: false,
        erro: "Página ou ficheiro não encontrado."
      });
    }

    const extensao = path.extname(ficheiro).toLowerCase();

    res.writeHead(200, {
      "Content-Type": tiposMime[extensao] || "application/octet-stream",
      "Cache-Control": extensao === ".html"
        ? "no-cache"
        : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff"
    });

    res.end(conteudo);
  });
}

// =====================================================
// SERVIDOR PRINCIPAL
// =====================================================

const server = http.createServer(async (req, res) => {

  const url = new URL(req.url, `http://${req.headers.host}`);
  const rota = url.pathname;

  // ---------------------------------------------------
  // PRE-FLIGHT
  // ---------------------------------------------------

  if (req.method === "OPTIONS") {
    res.writeHead(204);
    return res.end();
  }

  try {

    // =================================================
    // PÁGINA PRINCIPAL / SAÚDE DO SERVIDOR
    // =================================================

    if (req.method === "GET" && rota === "/api/health") {
      return responder(res, 200, {
        sucesso: true,
        servidor: "online",
        banco: mongoose.connection.readyState === 1
          ? "MongoDB conectado"
          : "MongoDB desconectado",
        ia: Boolean(GEMINI_API_KEY)
      });
    }

    // =================================================
    // CRIAR PEDIDO
    // POST /pedidos
    // =================================================

    if (req.method === "POST" && rota === "/pedidos") {

      const dados = await lerCorpo(req);
      const validacao = validarPedido(dados);

      if (validacao.erro) {
        return responder(res, 400, {
          sucesso: false,
          erro: validacao.erro
        });
      }

      const duplicado = await existeDuplicado(
        validacao.email,
        validacao.mensagem
      );

      if (duplicado) {
        return responder(res, 409, {
          sucesso: false,
          erro: "Já existe um pedido pendente com este email e esta mensagem."
        });
      }

      const pedido = await Pedido.create({
        id: await gerarId(),
        ...validacao,
        categoria: classificarPedido(validacao.mensagem),
        estado: "Pendente"
      });

      console.log(`Novo pedido #${pedido.id}`);

      return responder(res, 201, {
        sucesso: true,
        pedido
      });
    }

    // =================================================
    // CONSULTAR PEDIDOS
    // GET /pedidos
    // =================================================

    if (req.method === "GET" && rota === "/pedidos") {

      const pedidos = await Pedido.find()
        .sort({ id: -1 })
        .lean();

      return responder(res, 200, {
        sucesso: true,
        total: pedidos.length,
        pedidos
      });
    }

    // =================================================
    // ANALISAR PEDIDO COM GEMINI
    // POST /ia/analisar-pedido
    // =================================================

    if (req.method === "POST" && rota === "/ia/analisar-pedido") {

      const dados = await lerCorpo(req);

      let pedido;

      if (dados.id !== undefined) {
        pedido = await Pedido.findOne({
          id: Number(dados.id)
        }).lean();

        if (!pedido) {
          return responder(res, 404, {
            sucesso: false,
            erro: "Pedido não encontrado."
          });
        }
      } else {
        const mensagem = String(dados.mensagem || "").trim();

        if (!mensagem) {
          return responder(res, 400, {
            sucesso: false,
            erro: "Indica o ID ou a mensagem do pedido."
          });
        }

        pedido = {
          nome: String(dados.nome || "Cliente"),
          mensagem,
          categoria: classificarPedido(mensagem),
          estado: "Novo"
        };
      }

      const instrucao = `
És um especialista em atendimento ao cliente.

Analisa os pedidos em português claro e profissional.

Deves:
1. Identificar o problema.
2. Resumir o que o cliente pretende.
3. Identificar a prioridade.
4. Recomendar uma ação.
5. Criar uma resposta profissional ao cliente.

Não inventes informações.
Não afirmes que um problema foi resolvido sem confirmação.
`;

      const prompt = `
Analisa este pedido:

Nome: ${pedido.nome}
Mensagem: ${pedido.mensagem}
Categoria: ${pedido.categoria}
Estado: ${pedido.estado}

Organiza a análise com os seguintes títulos:

PROBLEMA IDENTIFICADO
RESUMO DO PEDIDO
PRIORIDADE
AÇÃO RECOMENDADA
RESPOSTA SUGERIDA AO CLIENTE
`;

      const analise = await consultarGemini(prompt, instrucao);

      return responder(res, 200, {
        sucesso: true,
        modelo: GEMINI_MODEL,
        analise
      });
    }

    // =================================================
    // ASSISTENTE DE IA
    // POST /ia/perguntar
    // =================================================

    if (req.method === "POST" && rota === "/ia/perguntar") {

      const dados = await lerCorpo(req);
      const pergunta = String(dados.pergunta || "").trim();

      if (!pergunta) {
        return responder(res, 400, {
          sucesso: false,
          erro: "Escreve uma pergunta."
        });
      }

      if (pergunta.length > 5000) {
        return responder(res, 400, {
          sucesso: false,
          erro: "A pergunta ultrapassa o limite permitido."
        });
      }

      const instrucao = `
És o assistente inteligente do Sistema de Atendimento.

Responde em português claro e profissional.

Ajuda com:
- Gestão de clientes.
- Organização de pedidos.
- Atendimento.
- Priorização.
- Comunicação profissional.
- Resolução de problemas.

Não inventes dados da base de dados.
Não afirmes que executaste operações no sistema.
`;

      const resposta = await consultarGemini(
        pergunta,
        instrucao
      );

      return responder(res, 200, {
        sucesso: true,
        modelo: GEMINI_MODEL,
        resposta
      });
    }

    // =================================================
    // ROTAS COM ID
    // =================================================

    const correspondencia = rota.match(/^\/pedidos\/(\d+)$/);

    if (correspondencia) {

      const id = Number(correspondencia[1]);

      if (!Number.isSafeInteger(id) || id < 1) {
        return responder(res, 400, {
          sucesso: false,
          erro: "ID inválido."
        });
      }

      // -----------------------------------------------
      // EDITAR PEDIDO
      // PUT /pedidos/:id
      // -----------------------------------------------

      if (req.method === "PUT") {

        const dados = await lerCorpo(req);

        const pedidoAtual = await Pedido.findOne({ id });

        if (!pedidoAtual) {
          return responder(res, 404, {
            sucesso: false,
            erro: "Pedido não encontrado."
          });
        }

        const campos = {
          nome: dados.nome ?? pedidoAtual.nome,
          contacto: dados.contacto ?? pedidoAtual.contacto,
          email: dados.email ?? pedidoAtual.email,
          mensagem: dados.mensagem ?? pedidoAtual.mensagem
        };

        const validacao = validarPedido(campos);

        if (validacao.erro) {
          return responder(res, 400, {
            sucesso: false,
            erro: validacao.erro
          });
        }

        const estadosPermitidos = [
          "Pendente",
          "Em Atendimento",
          "Resolvido",
          "Cancelado"
        ];

        const estado = dados.estado ?? pedidoAtual.estado;

        if (!estadosPermitidos.includes(estado)) {
          return responder(res, 400, {
            sucesso: false,
            erro: "Estado inválido."
          });
        }

        if (estado === "Pendente") {
          const duplicado = await existeDuplicado(
            validacao.email,
            validacao.mensagem,
            id
          );

          if (duplicado) {
            return responder(res, 409, {
              sucesso: false,
              erro: "Já existe um pedido pendente com esta mensagem."
            });
          }
        }

        Object.assign(pedidoAtual, validacao);

        pedidoAtual.estado = estado;
        pedidoAtual.categoria = classificarPedido(validacao.mensagem);

        await pedidoAtual.save();

        return responder(res, 200, {
          sucesso: true,
          pedido: pedidoAtual
        });
      }

      // -----------------------------------------------
      // ELIMINAR PEDIDO
      // DELETE /pedidos/:id
      // -----------------------------------------------

      if (req.method === "DELETE") {

        const eliminado = await Pedido.findOneAndDelete({ id });

        if (!eliminado) {
          return responder(res, 404, {
            sucesso: false,
            erro: "Pedido não encontrado."
          });
        }

        return responder(res, 200, {
          sucesso: true,
          mensagem: "Pedido eliminado."
        });
      }
    }

    // =================================================
    // ROTAS DESCONHECIDAS
    // =================================================

    if (
      req.method === "GET" &&
      !rota.startsWith("/api/") &&
      !rota.startsWith("/pedidos") &&
      !rota.startsWith("/ia/")
    ) {
      return servirFrontend(req, res, rota);
    }

    return responder(res, 404, {
      sucesso: false,
      erro: "Rota não encontrada."
    });

  } catch (erro) {

    console.error("Erro no servidor:", erro);

    if (!res.headersSent && !res.destroyed) {

      let status = 500;

      if (
        erro.message === "JSON inválido." ||
        erro.message === "Estado inválido."
      ) {
        status = 400;
      }

      if (erro.message.includes("GEMINI_API_KEY")) {
        status = 503;
      }

      return responder(res, status, {
        sucesso: false,
        erro: status === 500
          ? "Erro interno do servidor."
          : erro.message
      });
    }
  }
});

// =====================================================
// INICIALIZAÇÃO
// =====================================================

async function iniciarServidor() {

  try {

    console.log("A ligar ao MongoDB Atlas...");

    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 15000
    });

    console.log("MongoDB conectado.");

    // Evita repetir IDs caso já existam pedidos antigos.
    const ultimoPedido = await Pedido.findOne()
      .sort({ id: -1 })
      .select("id")
      .lean();

    const maiorId = ultimoPedido?.id || 0;

    await Contador.findOneAndUpdate(
      { _id: "pedidos" },
      { $max: { sequencia: maiorId } },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true
      }
    );

    server.listen(PORTA, "0.0.0.0", () => {

      console.log("-----------------------------------");
      console.log("SISTEMA INTELIGENTE DE ATENDIMENTO");
      console.log("-----------------------------------");
      console.log(`Porta: ${PORTA}`);
      console.log("Frontend: /");
      console.log("Pedidos: /pedidos");
      console.log("IA: /ia/perguntar");
      console.log("Análise IA: /ia/analisar-pedido");
      console.log("Base de dados: MongoDB Atlas");
      console.log("-----------------------------------");

    });

  } catch (erro) {

    console.error("Falha ao iniciar:", erro.message);
    process.exit(1);
  }
}

mongoose.connection.on("disconnected", () => {
  console.error("MongoDB desconectado.");
});

mongoose.connection.on("error", erro => {
  console.error("Erro MongoDB:", erro.message);
});

iniciarServidor();
