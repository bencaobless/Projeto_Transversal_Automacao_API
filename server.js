// ======================================================
// SISTEMA INTELIGENTE DE ATENDIMENTO
// Node.js + MongoDB Atlas + Google Gemini
// Backend independente - Render
// CORS configurado para frontend externo
// ======================================================

const http = require("http");
const mongoose = require("mongoose");
const fs = require("fs");
const path = require("path");

// ======================================================
// CONFIGURAÇÕES
// ======================================================

const PORTA = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-3.8-flash";

// Domínios autorizados para comunicar com esta API.
// Aceita vários domínios separados por vírgula.
const FRONTEND_URL = process.env.FRONTEND_URL || "*";

const ORIGENS_PERMITIDAS = FRONTEND_URL
  .split(",")
  .map(origem => origem.trim().replace(/\/$/, ""))
  .filter(Boolean);

const ESTADOS_VALIDOS = [
  "Pendente",
  "Em Atendimento",
  "Resolvido",
  "Cancelado"
];

const PASTA_PUBLICA = __dirname;

if (!MONGODB_URI) {
  console.error("ERRO: MONGODB_URI não foi configurada.");
  process.exit(1);
}

// ======================================================
// MODELO DE PEDIDOS
// ======================================================

const pedidoSchema = new mongoose.Schema(
  {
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
      default: "Pendente"
    },
    data: {
      type: String,
      default: () => new Date().toLocaleString("pt-PT")
    }
  },
  {
    versionKey: false
  }
);

const Pedido = mongoose.model("Pedido", pedidoSchema);

// ======================================================
// CONTADOR AUTOMÁTICO
// ======================================================

const contadorSchema = new mongoose.Schema(
  {
    _id: String,
    sequencia: {
      type: Number,
      default: 0
    }
  },
  {
    versionKey: false
  }
);

const Contador = mongoose.model("Contador", contadorSchema);

async function sincronizarContador() {
  const ultimoPedido = await Pedido.findOne()
    .sort({ id: -1 })
    .select("id")
    .lean();

  const maiorId = ultimoPedido ? ultimoPedido.id : 0;

  await Contador.findOneAndUpdate(
    { _id: "pedidos" },
    {
      $max: {
        sequencia: maiorId
      }
    },
    {
      upsert: true,
      new: true,
      setDefaultsOnInsert: true
    }
  );

  console.log(`Contador sincronizado. Último ID: ${maiorId}`);
}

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

// ======================================================
// GEMINI IA
// ======================================================

let geminiClient = null;

async function obterGemini() {
  if (!GEMINI_API_KEY) {
    throw new Error("GEMINI_API_KEY não configurada no Render.");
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
      maxOutputTokens: 1200
    }
  });

  return resultado.text || "Não foi possível gerar uma resposta.";
}

// ======================================================
// CLASSIFICAÇÃO AUTOMÁTICA
// ======================================================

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

// ======================================================
// CORS - COMUNICAÇÃO ENTRE SERVIÇOS
// ======================================================

function configurarCORS(req, res) {
  const origem = req.headers.origin;

  // Permite chamadas sem Origin, como curl e ferramentas
  // de teste. Para browsers, valida a origem recebida.
  if (!origem) {
    return true;
  }

  const origemNormalizada = origem.replace(/\/$/, "");

  const permitirTodas = ORIGENS_PERMITIDAS.includes("*");

  const origemAutorizada =
    permitirTodas ||
    ORIGENS_PERMITIDAS.includes(origemNormalizada);

  if (!origemAutorizada) {
    console.warn(`Origem bloqueada pelo CORS: ${origem}`);

    res.writeHead(403, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Vary": "Origin"
    });

    res.end(JSON.stringify({
      sucesso: false,
      erro: "Origem não autorizada a comunicar com esta API."
    }));

    return false;
  }

  res.setHeader(
    "Access-Control-Allow-Origin",
    permitirTodas ? "*" : origemNormalizada
  );

  res.setHeader("Vary", "Origin");

  res.setHeader(
    "Access-Control-Allow-Methods",
    "GET, POST, PUT, DELETE, OPTIONS"
  );

  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization"
  );

  res.setHeader("Access-Control-Max-Age", "86400");

  return true;
}

// ======================================================
// RESPOSTAS JSON
// ======================================================

function responder(res, status, dados) {
  if (res.headersSent || res.destroyed) return;

  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });

  res.end(JSON.stringify(dados));
}

// ======================================================
// SERVIR FRONTEND SE EXISTIR NESTE SERVIÇO
// ======================================================

const FICHEIROS_PUBLICOS = {
  "/": "index.html",
  "/index.html": "index.html",
  "/style.css": "style.css",
  "/script.js": "script.js"
};

const TIPOS_CONTEUDO = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8"
};

function servirFrontend(req, res, rota) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    return false;
  }

  const nomeFicheiro = FICHEIROS_PUBLICOS[rota];

  if (!nomeFicheiro) {
    return false;
  }

  const caminho = path.join(PASTA_PUBLICA, nomeFicheiro);

  fs.readFile(caminho, (erro, conteudo) => {
    if (erro) {
      console.error("Erro ao carregar frontend:", erro.message);

      return responder(res, 500, {
        sucesso: false,
        erro: "Não foi possível carregar a interface."
      });
    }

    res.writeHead(200, {
      "Content-Type":
        TIPOS_CONTEUDO[path.extname(caminho)] ||
        "application/octet-stream",
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff"
    });

    if (req.method === "HEAD") {
      return res.end();
    }

    res.end(conteudo);
  });

  return true;
}

// ======================================================
// LEITURA DO CORPO DA REQUISIÇÃO
// ======================================================

function lerCorpo(req) {
  return new Promise((resolve, reject) => {
    let corpo = "";
    let tamanho = 0;
    const limite = 1024 * 1024;

    req.on("data", chunk => {
      tamanho += chunk.length;

      if (tamanho > limite) {
        reject(new Error("Corpo da requisição demasiado grande."));
        req.destroy();
        return;
      }

      corpo += chunk.toString("utf8");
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

// ======================================================
// VALIDAÇÃO DOS PEDIDOS
// ======================================================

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
    return {
      erro: "Todos os campos são obrigatórios."
    };
  }

  if (!/^\d{9}$/.test(contacto)) {
    return {
      erro: "O contacto tem de ter 9 dígitos."
    };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return {
      erro: "Email inválido."
    };
  }

  if (mensagem.length > 5000) {
    return {
      erro: "A mensagem não pode ultrapassar 5000 caracteres."
    };
  }

  return {
    nome,
    contacto,
    email,
    mensagem
  };
}

// ======================================================
// VERIFICAÇÃO DE PEDIDOS DUPLICADOS
// ======================================================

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

  return pedidos.some(
    pedido =>
      pedido.mensagem.toLowerCase() === mensagem.toLowerCase()
  );
}

// ======================================================
// SERVIDOR HTTP
// ======================================================

const server = http.createServer(async (req, res) => {
  const url = new URL(
    req.url,
    `http://${req.headers.host || "localhost"}`
  );

  const rota = decodeURIComponent(url.pathname);

  try {
    // --------------------------------------------------
    // CORS
    // --------------------------------------------------

    if (!configurarCORS(req, res)) {
      return;
    }

    // --------------------------------------------------
    // PRE-FLIGHT OPTIONS
    // --------------------------------------------------

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      return res.end();
    }

    // --------------------------------------------------
    // INTERFACE PRINCIPAL
    // --------------------------------------------------

    if (rota === "/" || FICHEIROS_PUBLICOS[rota]) {
      if (servirFrontend(req, res, rota)) return;
    }

    // --------------------------------------------------
    // SAÚDE DA API
    // --------------------------------------------------

    if (req.method === "GET" && rota === "/api/health") {
      return responder(res, 200, {
        sucesso: true,
        mensagem: "Sistema Inteligente de Atendimento ativo.",
        servidor: "Node.js",
        banco: mongoose.connection.readyState === 1
          ? "MongoDB conectado"
          : "MongoDB desconectado",
        modeloIA: GEMINI_MODEL
      });
    }

    // --------------------------------------------------
    // POST /ia/analisar-pedido
    // --------------------------------------------------

    if (req.method === "POST" && rota === "/ia/analisar-pedido") {
      if (!GEMINI_API_KEY) {
        return responder(res, 503, {
          sucesso: false,
          erro: "A API Gemini não está configurada."
        });
      }

      const dados = await lerCorpo(req);
      let pedido;

      if (dados.id !== undefined) {
        const id = Number(dados.id);

        if (!Number.isSafeInteger(id) || id < 1) {
          return responder(res, 400, {
            sucesso: false,
            erro: "ID inválido."
          });
        }

        pedido = await Pedido.findOne({ id }).lean();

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
És um assistente inteligente de gestão de atendimento ao cliente.

Analisa os pedidos recebidos e responde em português.

Deves:
1. Identificar o problema principal.
2. Explicar o que o cliente pretende.
3. Identificar o nível de prioridade.
4. Recomendar uma ação para a equipa de atendimento.
5. Criar uma sugestão de resposta profissional ao cliente.

Não inventes informações que não estejam presentes no pedido.
Não afirmes que um problema foi resolvido sem confirmação.
`;

      const prompt = `
Analisa o seguinte pedido:

Nome: ${pedido.nome}
Mensagem: ${pedido.mensagem}
Categoria atual: ${pedido.categoria || "Não definida"}
Estado: ${pedido.estado || "Novo"}

Apresenta a análise organizada com os seguintes títulos:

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
        analise,
        pedido: {
          id: pedido.id || null,
          nome: pedido.nome,
          categoria: pedido.categoria || "Geral"
        }
      });
    }

    // --------------------------------------------------
    // POST /ia/perguntar
    // --------------------------------------------------

    if (req.method === "POST" && rota === "/ia/perguntar") {
      if (!GEMINI_API_KEY) {
        return responder(res, 503, {
          sucesso: false,
          erro: "A API Gemini não está configurada."
        });
      }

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
          erro: "A pergunta não pode ultrapassar 5000 caracteres."
        });
      }

      const instrucao = `
És o assistente de Inteligência Artificial de um sistema
de gestão de pedidos e atendimento ao cliente.

Responde em português claro e profissional.
Ajuda com atendimento, organização de pedidos,
comunicação com clientes e resolução de problemas.

Não inventes dados da base de dados.
Não afirmes que executaste operações no sistema.
`;

      const resposta = await consultarGemini(pergunta, instrucao);

      return responder(res, 200, {
        sucesso: true,
        modelo: GEMINI_MODEL,
        resposta
      });
    }

    // --------------------------------------------------
    // POST /pedidos - CRIAR PEDIDO
    // --------------------------------------------------

    if (req.method === "POST" && rota === "/pedidos") {
      const dados = await lerCorpo(req);
      const validacao = validarPedido(dados);

      if (validacao.erro) {
        return responder(res, 400, {
          sucesso: false,
          erro: validacao.erro
        });
      }

      const { nome, contacto, email, mensagem } = validacao;

      const estado = dados.estado !== undefined
        ? String(dados.estado).trim()
        : "Pendente";

      if (!ESTADOS_VALIDOS.includes(estado)) {
        return responder(res, 400, {
          sucesso: false,
          erro: "Estado do pedido inválido."
        });
      }

      const duplicado = estado === "Pendente"
        ? await existeDuplicado(email, mensagem)
        : false;

      if (duplicado) {
        return responder(res, 409, {
          sucesso: false,
          erro: "Já existe um pedido pendente com este email e esta mensagem!"
        });
      }

      const novoPedido = await Pedido.create({
        id: await gerarId(),
        nome,
        contacto,
        email,
        mensagem,
        categoria: classificarPedido(mensagem),
        estado
      });

      console.log(
        `Novo pedido #${novoPedido.id}: ${novoPedido.nome}`
      );

      return responder(res, 201, {
        sucesso: true,
        pedido: novoPedido
      });
    }

    // --------------------------------------------------
    // GET /pedidos - LISTAR PEDIDOS
    // --------------------------------------------------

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

    // --------------------------------------------------
    // PUT E DELETE /pedidos/:id
    // --------------------------------------------------

    const correspondencia = rota.match(/^\/pedidos\/(\d+)$/);

    if (correspondencia) {
      const id = Number(correspondencia[1]);

      if (!Number.isSafeInteger(id) || id < 1) {
        return responder(res, 400, {
          sucesso: false,
          erro: "ID inválido."
        });
      }

      // ----------------------------------------------
      // PUT /pedidos/:id - EDITAR
      // ----------------------------------------------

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
          nome: dados.nome !== undefined
            ? dados.nome
            : pedidoAtual.nome,

          contacto: dados.contacto !== undefined
            ? dados.contacto
            : pedidoAtual.contacto,

          email: dados.email !== undefined
            ? dados.email
            : pedidoAtual.email,

          mensagem: dados.mensagem !== undefined
            ? dados.mensagem
            : pedidoAtual.mensagem
        };

        const validacao = validarPedido(campos);

        if (validacao.erro) {
          return responder(res, 400, {
            sucesso: false,
            erro: validacao.erro
          });
        }

        const estado = dados.estado !== undefined
          ? String(dados.estado).trim()
          : pedidoAtual.estado;

        if (!ESTADOS_VALIDOS.includes(estado)) {
          return responder(res, 400, {
            sucesso: false,
            erro: "Estado do pedido inválido."
          });
        }

        const duplicado = estado === "Pendente"
          ? await existeDuplicado(
              validacao.email,
              validacao.mensagem,
              id
            )
          : false;

        if (duplicado) {
          return responder(res, 409, {
            sucesso: false,
            erro: "Já existe um pedido pendente com este email e esta mensagem!"
          });
        }

        pedidoAtual.nome = validacao.nome;
        pedidoAtual.contacto = validacao.contacto;
        pedidoAtual.email = validacao.email;
        pedidoAtual.mensagem = validacao.mensagem;
        pedidoAtual.categoria = classificarPedido(validacao.mensagem);
        pedidoAtual.estado = estado;

        await pedidoAtual.save();

        return responder(res, 200, {
          sucesso: true,
          pedido: pedidoAtual
        });
      }

      // ----------------------------------------------
      // DELETE /pedidos/:id - ELIMINAR
      // ----------------------------------------------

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
          mensagem: "Pedido eliminado com sucesso."
        });
      }
    }

    // --------------------------------------------------
    // ROTA NÃO ENCONTRADA
    // --------------------------------------------------

    return responder(res, 404, {
      sucesso: false,
      erro: "Rota não encontrada."
    });

  } catch (erro) {
    console.error("Erro no servidor:", erro);

    if (!res.headersSent && !res.destroyed) {
      const status =
        erro.message === "JSON inválido." ? 400 :
        erro.message === "Corpo da requisição demasiado grande." ? 413 :
        500;

      return responder(res, status, {
        sucesso: false,
        erro: status === 500
          ? "Erro interno do servidor."
          : erro.message
      });
    }
  }
});

// ======================================================
// LIGAÇÃO AO MONGODB E ARRANQUE
// ======================================================

async function iniciarServidor() {
  try {
    console.log("A ligar ao MongoDB Atlas...");

    await mongoose.connect(MONGODB_URI, {
      serverSelectionTimeoutMS: 15000
    });

    console.log("MongoDB conectado com sucesso!");

    await sincronizarContador();

    server.listen(PORTA, "0.0.0.0", () => {
      console.log("----------------------------------------");
      console.log("SISTEMA INTELIGENTE DE ATENDIMENTO");
      console.log("----------------------------------------");
      console.log(`Servidor: porta ${PORTA}`);
      console.log(`Modelo IA: ${GEMINI_MODEL}`);
      console.log("Base de dados: MongoDB Atlas");
      console.log("API: /api/health");
      console.log("Pedidos: /pedidos");
      console.log("IA: /ia/perguntar");
      console.log("IA: /ia/analisar-pedido");
      console.log("CORS: ativo");
      console.log("----------------------------------------");
    });

  } catch (erro) {
    console.error("Falha ao iniciar o sistema:");
    console.error(erro.message);
    process.exit(1);
  }
}

// ======================================================
// MONITORIZAÇÃO DA BASE DE DADOS
// ======================================================

mongoose.connection.on("disconnected", () => {
  console.error("MongoDB desconectado!");
});

mongoose.connection.on("error", erro => {
  console.error("Erro na ligação MongoDB:", erro.message);
});

// ======================================================
// ENCERRAMENTO SEGURO
// ======================================================

process.on("SIGTERM", async () => {
  console.log("A encerrar o servidor...");

  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
});

process.on("SIGINT", async () => {
  console.log("Encerramento solicitado...");

  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
});

// ======================================================
// INICIAR APLICAÇÃO
// ======================================================

iniciarServidor();
