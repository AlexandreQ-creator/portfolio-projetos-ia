const test = require("node:test"), assert = require("node:assert");
const {criarDemo} = require("../painel-dvd/demo.js");
const contrato = require("../painel-dvd/contrato-estado.json");

let t = 0;
const novo = () => { t = 0; return criarDemo(() => t); };
const estado = d => d.responder("/api/estado").corpo;
const post = (d, rota, c) => d.responder(rota, {method: "POST", body: JSON.stringify(c)});
const acao = (d, c) => post(d, "/api/acao", c).corpo;
const disco = (d, rot) => estado(d).discos.find(x => x.rotulo === rot);

test("estado segue o contrato do servidor real", () => {
  const e = estado(novo());
  assert.deepStrictEqual(Object.keys(e).sort(), contrato.estado);
  assert.deepStrictEqual(Object.keys(e.gaveta).sort(), contrato.gaveta);
  assert.deepStrictEqual(Object.keys(e.letreiro).sort(), contrato.letreiro);
  for (const d of e.discos) assert.deepStrictEqual(Object.keys(d).sort(), contrato.disco);
  assert.ok(e.discos.length >= 3);
});

test("clique repetido nao cria segunda tarefa", () => {
  const d = novo();
  assert.strictEqual(acao(d, {acao: "copiar_continuo"}).ok, true);
  assert.strictEqual(acao(d, {acao: "copiar_continuo"}).ok, false);
  assert.strictEqual(estado(d).tarefas.length, 1);
});

test("a copia avanca com o tempo e o disco passa a aguardar aprovacao", () => {
  const d = novo();
  acao(d, {acao: "copiar_continuo"});
  t = 8000;
  const meio = estado(d);
  assert.strictEqual(meio.gaveta.estado, "copiando");
  assert.ok(meio.gaveta.copia.pct_estimado > 0 && meio.gaveta.copia.pct_estimado < 100);
  t = 60000;
  assert.strictEqual(disco(d, "VERAO_NA_SERRA").etapa, "aguardando aprovacao");
  assert.strictEqual(estado(d).tarefas[0].terminou, true);
});

test("parar a copia congela o disco e permite copiar de novo", () => {
  const d = novo();
  const r = acao(d, {acao: "copiar_continuo"});
  t = 5000;
  assert.strictEqual(post(d, "/api/parar", {id: r.tarefa.id}).corpo.ok, true);
  t = 60000;
  assert.strictEqual(disco(d, "VERAO_NA_SERRA").etapa, "copiando ou falhou");
  assert.strictEqual(acao(d, {acao: "copiar_continuo"}).ok, true);
  t = 120000;
  assert.strictEqual(disco(d, "VERAO_NA_SERRA").etapa, "aguardando aprovacao");
});

test("aprovar, preparar a fila e esperar leva os discos ate concluido", () => {
  const d = novo();
  assert.strictEqual(acao(d, {acao: "preparar_fila"}).ok, false, "ha disco sem aprovacao");
  acao(d, {acao: "aprovar_todos"});
  assert.strictEqual(acao(d, {acao: "preparar_fila"}).ok, true);
  t = 10000;
  assert.ok(estado(d).discos.some(x => x.etapa === "convertendo" && x.conversao.pct > 0));
  t = 300000;
  assert.ok(estado(d).discos.every(x => x.etapa === "concluido"));
  assert.strictEqual(estado(d).letreiro.pronto, estado(d).discos.length);
});

test("buscar por nome troca a sugestao pelo texto digitado", () => {
  const d = novo();
  acao(d, {acao: "buscar", rotulo: "FAROL_DE_PAPEL", busca: "Outro Nome", ano: 1990});
  assert.strictEqual(disco(d, "FAROL_DE_PAPEL").alternativas[0].titulo_ptbr, "Outro Nome");
});

test("apagar exige conferencia e a palavra sim", () => {
  const d = novo();
  const c = acao(d, {acao: "conferir", rotulo: "MAPA_DE_INVERNO"});
  assert.strictEqual(c.dados.pode_apagar, true);
  assert.strictEqual(acao(d, {acao: "apagar", rotulo: "MAPA_DE_INVERNO", confirmacao: "nao"}).ok, false);
  assert.strictEqual(acao(d, {acao: "apagar", rotulo: "MAPA_DE_INVERNO", confirmacao: "sim"}).ok, true);
  assert.strictEqual(disco(d, "MAPA_DE_INVERNO"), undefined);
  assert.strictEqual(estado(d).livro[0].texto, "apagado");
});

test("nova instancia recomeca igual", () => {
  assert.deepStrictEqual(estado(novo()), estado(novo()));
});

test("rota desconhecida responde 404 e acao desconhecida recusa", () => {
  const d = novo();
  assert.strictEqual(d.responder("/api/nada").status, 404);
  assert.strictEqual(acao(d, {acao: "formatar"}).ok, false);
});

test("com a fila rodando o painel nunca pede Iniciar numa janela que nao existe", () => {
  const d = novo();
  acao(d, {acao: "aprovar_todos"});
  acao(d, {acao: "preparar_fila"});
  for (t = 0; t <= 90000; t += 500) {
    const ds = estado(d).discos;
    const parado = ds.some(x => x.etapa === "na fila da janela") && !ds.some(x => x.etapa === "convertendo");
    assert.ok(!parado, "fila parada em t=" + t);
  }
  assert.ok(estado(d).discos.every(x => x.etapa === "concluido"));
  assert.strictEqual(estado(d).tarefas[0].terminou, true);
});

test("copiar de novo depois de apagar o disco novo mostra o progresso", () => {
  const d = novo();
  acao(d, {acao: "copiar_continuo"});
  t = 30000;
  acao(d, {acao: "aprovar_todos"});
  acao(d, {acao: "preparar_fila"});
  t = 200000;
  assert.strictEqual(acao(d, {acao: "apagar", rotulo: "VERAO_NA_SERRA", confirmacao: "sim"}).ok, true);
  acao(d, {acao: "copiar_continuo"});
  t = 205000;
  assert.strictEqual(disco(d, "VERAO_NA_SERRA").etapa, "copiando ou falhou");
  assert.ok(estado(d).gaveta.copia.pct_estimado < 100);
});

test("nome ou numero digitado nao ganha ano inventado nem conferencia", () => {
  const d = novo();
  acao(d, {acao: "buscar", rotulo: "FAROL_DE_PAPEL", busca: "Matrix"});
  const a = disco(d, "FAROL_DE_PAPEL").alternativas[0];
  assert.deepStrictEqual([a.ano, a.titulo_pasta, a.confere], [null, "Matrix", null]);
  acao(d, {acao: "aprovar", rotulo: "FAROL_DE_PAPEL", tmdb: "603"});
  const f = disco(d, "FAROL_DE_PAPEL");
  assert.deepStrictEqual([f.titulo, f.pasta_final, f.confere], ["Filme nº 603 (?)", "Filme nº 603", null]);
});
