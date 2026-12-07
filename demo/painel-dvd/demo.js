/* Servidor de demonstração: responde às rotas /api/* dentro do navegador.
   Todos os filmes são inventados. Nenhum disco é lido, copiado ou convertido. */
"use strict";

(function (raiz) {
  const COPIA_MS = 20000, CONVERSAO_MS = 20000, INSTALA_MS = 3000, LEGENDA_MS = 3000;
  const TAMANHO = 4700000000;
  const NOVO = "VERAO_NA_SERRA";
  const INDICE = {"copiando ou falhou": 0, "copiado": 0, "aguardando aprovacao": 0, "aprovado": 1,
    "na fila da janela": 2, "convertendo": 2, "convertido": 3, "instalado": 3, "concluido": 4};

  function filme(titulo, ano, tmdbid) {
    return {tmdbid: String(tmdbid), titulo_ptbr: titulo, ano: ano, titulo_pasta: `${titulo} (${ano})`,
      confere: "✓ duração confere"};
  }

  function criarDemo(agora) {
    const inicio = agora();
    /* hora local no formato do servidor real (sem fuso) */
    const hora = ms => {
      const d = new Date(ms), dois = n => String(n).padStart(2, "0");
      return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}T` +
        `${dois(d.getHours())}:${dois(d.getMinutes())}:${dois(d.getSeconds())}`;
    };

    function disco(rotulo, n, etapa, alternativas) {
      return {rotulo, n, etapa, etapa_indice: INDICE[etapa], titulo: null, pasta_final: null, tmdb: null,
        confere: null, idiomas_audio: null, alternativas, erro: null, falha: null, eventos: [],
        tamanho_disco: TAMANHO, pasta: null, log_conversao: null, destino_conversao: null,
        conversao: null, copia: null};
    }
    function nomear(d, a) {
      Object.assign(d, {titulo: `${a.titulo_ptbr} (${a.ano || "?"})`, pasta_final: a.titulo_pasta,
        tmdb: a.tmdbid, confere: a.confere, idiomas_audio: ["por", "eng"]});
    }
    function mudar(d, etapa) {
      d.etapa = etapa;
      d.etapa_indice = INDICE[etapa];
    }
    function evento(d, texto, ms) {
      d.eventos.push({hora: hora(ms), texto});
    }

    const farol = disco("FAROL_DE_PAPEL", 1, "aguardando aprovacao",
      [filme("O Farol de Papel", 1987, 100001), filme("Farol de Papel: o Retorno", 1991, 100002)]);
    const vila = disco("SESSAO_DA_VILA", 2, "aprovado", [filme("A Última Sessão da Vila", 1994, 100003)]);
    nomear(vila, vila.alternativas[0]);
    const mapa = disco("MAPA_DE_INVERNO", 3, "concluido", [filme("Mapa de Inverno", 2002, 100004)]);
    nomear(mapa, mapa.alternativas[0]);
    evento(farol, "copiado", inicio - 900000);
    evento(vila, "aprovado", inicio - 600000);
    evento(mapa, "legenda", inicio - 3600000);

    let discos = [farol, vila, mapa];
    const apagados = [];
    const tarefas = [];
    let copiado = 0;        // milissegundos de cópia já feitos do disco novo
    let ultimaCopia = 0;    // instante em que a cópia foi contada pela última vez
    let fila = [];          // rótulos à espera de conversão
    let fase = null;        // {rotulo, etapa, desde}

    const viva = (acao, rotulo) => tarefas.find(t => t.acao === acao && !t.terminou &&
      (rotulo === undefined || t.rotulo === rotulo));

    function criarTarefa(acao, rotulo) {
      const t = {id: `${acao}-${rotulo || "geral"}-${tarefas.length + 1}`, acao, rotulo: rotulo || null,
        pid: 0, inicio: hora(agora()), log: ""};
      tarefas.push(t);
      return t;
    }
    function terminar(t, mensagem, ms) {
      Object.assign(t, {terminou: true, fim: hora(ms), rc: 0, mensagem});
    }

    function avancarCopia(ms) {
      const t = viva("copiar_continuo");
      if (!t) return;
      const d = discos.find(x => x.rotulo === NOVO);
      copiado += ms - ultimaCopia;
      ultimaCopia = ms;
      if (copiado < COPIA_MS) return;
      d.copia = null;
      d.n = 4;
      d.alternativas = [filme("Verão na Serra", 1998, 100005)];
      mudar(d, "aguardando aprovacao");
      evento(d, "copiado", ms);
      terminar(t, "Disco copiado.", ms);
    }

    function avancarFila(ms) {
      const t = viva("preparar_fila");
      for (;;) {
        if (!fase) {
          if (!fila.length) {
            if (t) terminar(t, "Fila terminada.", ms);
            return;
          }
          fase = {rotulo: fila.shift(), etapa: "convertendo", desde: fase ? fase.desde : ms};
          mudar(discos.find(d => d.rotulo === fase.rotulo), "convertendo");
        }
        const d = discos.find(x => x.rotulo === fase.rotulo);
        const duracao = {convertendo: CONVERSAO_MS, convertido: INSTALA_MS, instalado: LEGENDA_MS}[fase.etapa];
        const passado = ms - fase.desde;
        if (passado < duracao) {
          d.conversao = fase.etapa !== "convertendo" ? null : {pct: Math.round(passado / duracao * 1000) / 10,
            fps: 96, restante_s: Math.round((duracao - passado) / 1000), estimado: false, parada: false};
          return;
        }
        const fim = fase.desde + duracao;
        d.conversao = null;
        if (fase.etapa === "convertendo") {
          mudar(d, "convertido"); evento(d, "convertido", fim);
          fase = {rotulo: d.rotulo, etapa: "convertido", desde: fim};
        } else if (fase.etapa === "convertido") {
          mudar(d, "instalado"); evento(d, "instalado", fim);
          fase = {rotulo: d.rotulo, etapa: "instalado", desde: fim};
        } else {
          mudar(d, "concluido"); evento(d, "legenda", fim);
          if (!fila.length) { fase = null; continue; }
          fase = {rotulo: fila.shift(), etapa: "convertendo", desde: fim};
          mudar(discos.find(x => x.rotulo === fase.rotulo), "convertendo");
        }
      }
    }

    function avancar() {
      const ms = agora();
      avancarCopia(ms);
      avancarFila(ms);
    }

    function gaveta() {
      const d = discos.find(x => x.rotulo === NOVO);
      if (viva("copiar_continuo"))
        return {estado: "copiando", rotulo: NOVO, sugestao: "Verão na Serra (1998)", copia: d.copia};
      if (!d || d.etapa === "copiando ou falhou")
        return {estado: "pronto", rotulo: NOVO, sugestao: "Verão na Serra (1998)", copia: null};
      return {estado: "sem_disco", rotulo: null, sugestao: null, copia: null};
    }

    function estado() {
      const novo = discos.find(x => x.rotulo === NOVO);
      if (novo && novo.etapa === "copiando ou falhou") {
        const pct = Math.min(100, copiado / COPIA_MS * 100);
        novo.copia = {bytes: Math.round(TAMANHO * pct / 100), total: TAMANHO, pct_estimado: pct};
      }
      const livro = discos.flatMap(d => d.eventos.map(e => ({hora: e.hora, texto: e.texto, rotulo: d.rotulo})))
        .concat(apagados);
      livro.sort((a, b) => b.hora.localeCompare(a.hora));
      const conta = etapas => discos.filter(d => etapas.includes(d.etapa)).length;
      return {atualizado_em: hora(agora()),
        letreiro: {aprovar: conta(["aguardando aprovacao", "copiado"]),
          converter: conta(["aprovado", "na fila da janela", "convertendo", "convertido", "instalado"]),
          pronto: conta(["concluido"])},
        gaveta: gaveta(), discos, livro: livro.slice(0, 30), tarefas};
    }

    const res = (ok, mensagem, tarefa, dados) => ({ok, mensagem, tarefa: tarefa || null, dados: dados || null});

    function aprovar(d, a) {
      nomear(d, a);
      mudar(d, "aprovado");
      evento(d, "aprovado", agora());
    }

    function executar(c) {
      const d = discos.find(x => x.rotulo === c.rotulo);
      if (c.acao === "copiar_continuo") {
        if (viva("copiar_continuo")) return res(false, "A cópia automática já está ligada.");
        const novo = discos.find(x => x.rotulo === NOVO);
        if (novo && novo.etapa !== "copiando ou falhou")
          return res(false, "Na demonstração há um só disco novo. Recarregue a página para recomeçar.");
        if (!novo) discos.push(disco(NOVO, null, "copiando ou falhou", []));
        ultimaCopia = agora();
        return res(true, "Começou. Acompanhe pelo painel.", criarTarefa("copiar_continuo"));
      }
      if (c.acao === "aprovar_todos") {
        discos.filter(x => x.etapa === "aguardando aprovacao").forEach(x => aprovar(x, x.alternativas[0]));
        return res(true, "Feito.");
      }
      if (c.acao === "preparar_fila") {
        if (viva("preparar_fila")) return res(false, "A fila já está rodando.");
        if (discos.some(x => x.etapa === "aguardando aprovacao")) return res(false, "Falta aprovar um disco.");
        const prontos = discos.filter(x => x.etapa === "aprovado");
        if (!prontos.length) return res(false, "Nenhum disco aprovado esperando conversão.");
        prontos.forEach(x => mudar(x, "na fila da janela"));
        fila = prontos.map(x => x.rotulo);
        const t = criarTarefa("preparar_fila");
        avancarFila(agora());
        return res(true, "Começou. Acompanhe pelo painel.", t);
      }
      if (!d) return res(false, "Não conheço esse disco.");
      if (c.acao === "aprovar") {
        const a = d.alternativas.find(x => x.tmdbid === String(c.tmdb)) ||
          filme("Filme nº " + String(c.tmdb), 2000, c.tmdb);
        aprovar(d, a);
        return res(true, "Feito.");
      }
      if (c.acao === "buscar") {
        d.alternativas = [filme(String(c.busca), c.ano || 2000, 100099)];
        mudar(d, "aguardando aprovacao");
        return res(true, "Feito.");
      }
      if (c.acao === "legenda") return res(true, "Na demonstração a legenda sai sozinha com a fila.");
      if (c.acao === "conferir") {
        const conferencias = ["duracao", "jellyfin", "srt"].map(nome => ({nome, ok: true, detalhe: "demonstração"}));
        return res(true, "Pode apagar.", null,
          {pode_apagar: true, conferencias, pasta: "cópia de demonstração", tamanho: TAMANHO});
      }
      if (c.acao === "apagar") {
        if (String(c.confirmacao || "").trim().toLowerCase() !== "sim")
          return res(false, "Para apagar, confirme digitando sim.");
        if (d.etapa !== "concluido") return res(false, "Ainda não dá para apagar.");
        discos = discos.filter(x => x !== d);
        apagados.push({hora: hora(agora()), rotulo: d.rotulo, texto: "apagado", titulo: d.titulo, tamanho: TAMANHO});
        return res(true, "Feito.");
      }
      return res(false, "Ação desconhecida.");
    }

    function parar(id) {
      const t = tarefas.find(x => x.id === id && !x.terminou);
      if (!t) return res(false, "Essa tarefa não está rodando.");
      Object.assign(t, {terminou: true, fim: hora(agora()), rc: null, mensagem: null, parada_pedida: true});
      return res(true, "Pedi para parar.", t);
    }

    function responder(rota, opcoes) {
      avancar();
      const url = new URL(rota, "http://demo.invalid");
      const ok = corpo => ({status: 200, corpo: JSON.parse(JSON.stringify(corpo))});
      const nada = {status: 404, corpo: {erro: "Rota desconhecida.", proximo_passo: "Recarregue a página."}};
      if (opcoes && opcoes.method === "POST") {
        const c = JSON.parse(opcoes.body || "{}");
        if (url.pathname === "/api/acao") return ok(executar(c));
        if (url.pathname === "/api/parar") return ok(parar(c.id));
        return nada;
      }
      if (url.pathname === "/api/estado") return ok(estado());
      if (url.pathname === "/api/detalhes") {
        const id = url.searchParams.get("tarefa");
        if (tarefas.some(t => t.id === id))
          return ok({tarefa: id, linhas: ["Demonstração: nenhum comando foi executado."]});
      }
      return nada;
    }

    return {responder};
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {criarDemo};
  } else {
    const demo = criarDemo(() => Date.now());
    const original = raiz.fetch.bind(raiz);
    raiz.fetch = (rota, opcoes) => {
      if (typeof rota !== "string" || !rota.startsWith("/api/")) return original(rota, opcoes);
      const r = demo.responder(rota, opcoes);
      return Promise.resolve({ok: r.status < 400, status: r.status, json: () => Promise.resolve(r.corpo)});
    };
  }
})(typeof window !== "undefined" ? window : globalThis);
