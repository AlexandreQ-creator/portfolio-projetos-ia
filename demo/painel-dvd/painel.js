/* Assinado por: Claude Code — 2026-12-04 18:40 (Task 6: lógica da página do painel Novo DVD) */
/* Assinado por: Claude Code — 2026-12-04 18:54 (Task 6, correção 1: Iniciar só sem conversão, erro de desenho, estado desconhecido, PREPARAR só com aprovado) */
/* Assinado por: Claude Code — 2026-12-04 21:47 (revisão final: PREPARAR FILA com toda etapa pendente, aviso quando a tarefa iniciada falha) */
/* Lê GET /api/estado a cada 2,5 s e desenha; botões chamam POST /api/acao e /api/parar.
   Nenhum número fica escrito no HTML: tudo vem do dado. Só fala com o próprio painel (127.0.0.1). */
"use strict";

/* ================================================================ funções puras (testadas no navegador) */
(function (raiz) {
  const IDIOMA = {por: "PT", eng: "inglês", fra: "francês", fre: "francês", deu: "alemão", ger: "alemão",
    spa: "espanhol", ita: "italiano", jpn: "japonês", nor: "norueguês", nob: "norueguês", tha: "tailandês",
    zho: "chinês", chi: "chinês", kor: "coreano", rus: "russo", nld: "holandês", dut: "holandês", swe: "sueco",
    dan: "dinamarquês", fin: "finlandês", pol: "polonês", tur: "turco", hun: "húngaro", ces: "tcheco",
    heb: "hebraico", ara: "árabe", hin: "hindi", por_br: "PT"};
  const ETAPA = {"copiando ou falhou": "Copiando", "copiado": "Sem sugestão",
    "aguardando aprovacao": "Aguardando aprovação", "aprovado": "Aprovado",
    "na fila da janela": "Na fila do HandBrake", "convertendo": "Convertendo", "convertido": "Convertido",
    "instalado": "Instalado", "concluido": "Concluído"};
  const VERBO = {copiar: "copiar", converter: "converter", instalar: "instalar", legenda: "fazer a legenda",
    conferir: "conferir"};
  const LIVRO = {copiado: "copiado", aprovado: "aprovado", convertido: "convertido",
    instalado: "instalado no Jellyfin", legenda: "legenda pronta", apagado: "cópia apagada"};

  const dois = n => String(n).padStart(2, "0");

  function hms(seg) {
    seg = Math.max(0, Math.round(Number(seg) || 0));
    return dois(Math.floor(seg / 3600)) + ":" + dois(Math.floor(seg % 3600 / 60)) + ":" + dois(seg % 60);
  }
  /* bytes -> "5,3" (GB de 1024³, igual ao fmt_tamanho do kit) */
  function gb(bytes) {
    return (Number(bytes || 0) / 1073741824).toFixed(1).replace(".", ",");
  }
  const DESCONHECIDO = "Estado desconhecido; veja Detalhes técnicos";
  /* etapa ou verbo que o painel não conhece nunca vai cru para a tela: texto genérico (o cru fica nos Detalhes) */
  function rotuloEtapa(etapa) {
    const m = /\(falhou em ([^)]+)\)/.exec(etapa || "");
    if (m) return VERBO[m[1]] ? "Falhou ao " + VERBO[m[1]] : DESCONHECIDO;
    return ETAPA[etapa] || DESCONHECIDO;
  }
  function etapaConhecida(etapa) {
    return rotuloEtapa(etapa) !== DESCONHECIDO;
  }
  /* "Aperte Iniciar" só quando há disco esperando na janela E nada convertendo (senão a janela já está rodando) */
  function pedeIniciar(discos) {
    const ds = discos || [];
    return ds.some(d => d.etapa === "na fila da janela") && !ds.some(d => d.etapa === "convertendo");
  }
  /* disco aprovado com etapa pendente que o PREPARAR FILA retoma: aprovado*, convertido* (inclui "falhou em
     instalar"), na fila da janela, convertendo com a conversão parada. O resto o kit decide (e recusa se preciso). */
  function etapaPendente(d) {
    const e = d.etapa || "";
    if (d.erro) return false;
    return /^aprovado/.test(e) || /^convertido/.test(e) || e === "na fila da janela" ||
      (e === "convertendo" && !!(d.conversao && d.conversao.parada));
  }
  /* PREPARAR FILA: nada esperando aprovação e pelo menos um disco com etapa pendente */
  function podePreparar(discos) {
    const ds = discos || [];
    const falta = faltaAprovar(ds);
    if (falta.length) return {pode: false, motivo: "Falta aprovar: " + falta.join(", ")};
    if (!ds.some(etapaPendente))
      return {pode: false, motivo: "Nenhum disco aprovado esperando conversão."};
    return {pode: true, motivo: ""};
  }
  /* fim de uma tarefa longa que a página iniciou -> {texto, ok} para a plaqueta, ou null (rodando, sem rc
     no log, ou parada a pedido: o "Pedi para parar." já apareceu) */
  function avisoFimTarefa(t) {
    if (!t || !t.terminou || t.rc == null || t.parada_pedida) return null;
    if (t.rc === 0) return {texto: t.mensagem || "Pronto.", ok: true};
    return {texto: t.mensagem || "Não deu certo. Veja em Detalhes técnicos.", ok: false};
  }
  function idiomasAudio(lista) {
    if (!Array.isArray(lista) || !lista.length) return "";
    return "áudio " + lista.map(c => IDIOMA[String(c).toLowerCase()] || c).join(" + ");
  }
  function precisaAprovar(d) {
    return !d.erro && (d.etapa === "aguardando aprovacao" || d.etapa === "copiado");
  }
  function faltaAprovar(discos) {
    return (discos || []).filter(precisaAprovar).map(d => d.rotulo);
  }
  function tarefaViva(tarefas, acao, rotulo) {
    return (tarefas || []).find(t => t.acao === acao && !t.terminou &&
      (rotulo == null || t.rotulo === rotulo)) || null;
  }
  function dadoVelho(ultimoOkMs, agoraMs) {
    return agoraMs - ultimoOkMs > 15000;
  }
  const RE_DATA = /(\d{4})-(\d\d)-(\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/;
  function horaCurta(iso, referencia) {
    const m = RE_DATA.exec(iso || "");
    if (!m) return "";
    const r = RE_DATA.exec(referencia || "");
    const mesmoDia = r && r[1] === m[1] && r[2] === m[2] && r[3] === m[3];
    return (mesmoDia ? "" : m[3] + "/" + m[2] + " ") + m[4] + ":" + m[5];
  }
  function horaSeg(iso) {
    const m = RE_DATA.exec(iso || "");
    return m ? m[4] + ":" + m[5] + ":" + (m[6] || "00") : "";
  }
  function textoLivro(e) {
    return (e.rotulo || "?") + " " + (LIVRO[e.texto] || e.texto || "");
  }
  /* campo livre do diálogo: só dígitos = número do TMDb; texto = busca (ano no fim vira filtro) */
  function interpretarLivre(texto) {
    const s = String(texto || "").trim();
    if (!s) return null;
    if (/^\d+$/.test(s)) return {acao: "aprovar", tmdb: s};
    const m = /^(.*?)[\s(]+((?:18|19|20)\d\d)\)?$/.exec(s);
    if (m && m[1].trim()) return {acao: "buscar", busca: m[1].trim(), ano: Number(m[2])};
    return {acao: "buscar", busca: s};
  }
  /* botões do cartão pela tabela "Estados e botões" do desenho UX */
  function botoesDoDisco(d, tarefas) {
    const e = d.etapa || "";
    if (d.erro) return [];
    if (e.startsWith("copiando")) return tarefaViva(tarefas, "copiar_continuo", null) ? [] : ["copiar"];
    if (e === "copiado") return ["buscar"];
    if (e === "aguardando aprovacao") return ["aprovar", "alternativas", "digitar"];
    if (e.startsWith("instalado")) return tarefaViva(tarefas, "legenda", d.rotulo) ? [] : ["legenda"];
    if (e === "concluido") return ["concluir", "apagar"];
    return [];
  }
  /* texto da plaqueta: resposta da ação ({ok, mensagem}) ou erro HTTP do painel ({erro, proximo_passo}) */
  function mensagemDaResposta(r) {
    if (r && r.erro) return r.erro + (r.proximo_passo ? " " + r.proximo_passo : "");
    return (r && r.mensagem) || (r && r.ok ? "Feito." : "Não deu certo. Veja em Detalhes técnicos.");
  }
  /* passo seguinte para uma falha gravada pelo kit (nunca o texto técnico) */
  function proximoPassoFalha(etapa) {
    const m = /\(falhou em ([^)]+)\)/.exec(etapa || "");
    const onde = m ? m[1] : (String(etapa).startsWith("copiando") ? "copiar" : "");
    if (onde === "copiar") return "Falhou ao copiar. Aperte COPIAR DISCO de novo com o disco na gaveta: ele continua de onde parou.";
    if (onde === "legenda") return "Falhou ao fazer a legenda. Aperte REFAZER LEGENDA.";
    if (onde === "converter" || onde === "instalar")
      return "Falhou ao " + VERBO[onde] + ". Aperte PREPARAR FILA NO HANDBRAKE para tentar de novo.";
    return DESCONHECIDO + ".";
  }

  raiz.PainelPuro = {hms, gb, rotuloEtapa, idiomasAudio, faltaAprovar, tarefaViva, dadoVelho, horaCurta,
    horaSeg, textoLivro, interpretarLivre, botoesDoDisco, mensagemDaResposta, proximoPassoFalha, dois,
    pedeIniciar, podePreparar, etapaConhecida, avisoFimTarefa};
})(window);

/* ================================================================ página */
(function () {
  const raizEl = document.getElementById("painel-raiz");
  if (!raizEl) return;   // página de teste: só as funções puras
  const P = window.PainelPuro;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const INTERVALO_MS = 2500;
  const reduzido = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g,
    c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));

  let estado = null;          // último /api/estado
  let ultimoOkMs = 0;         // quando chegou a última resposta boa
  let falhouUltima = false;
  let erroDesenho = null;     // motivo técnico se a página não conseguiu desenhar o último estado
  const conferencia = {};     // rotulo -> "rodando" | dados de conferir
  const cartoes = new Map();  // rotulo -> {el, assinatura}
  let ultimaTarefaId = null;
  let tarefaAcompanhada = null; // tarefa longa iniciada por esta página: avisa na plaqueta quando terminar

  /* ---------- contadores de rolo (iguais aos da maquete; o desenho dos rolos segue o texto) */
  const FITA = "01234567890123456789".split("").map(d => `<b>${d}</b>`).join("");
  function montar(el, padrao) {
    el._f = []; el._pos = []; el._padrao = padrao; el.innerHTML = "";
    for (const ch of padrao) {
      const n = document.createElement("span"); n.setAttribute("aria-hidden", "true");
      if (ch === "d") {
        n.className = "rolo"; const f = document.createElement("span"); f.className = "fita"; f.innerHTML = FITA;
        n.appendChild(f); el._f.push(f); el._pos.push(0);
      } else { n.className = "s"; n.textContent = ch; }
      el.appendChild(n);
    }
  }
  function posicionar(f, p, anima) {
    if (!anima) f.style.transition = "none";
    f.style.transform = `translateY(calc(var(--h) * -${p}))`;
    if (!anima) { void f.offsetHeight; f.style.transition = ""; }
  }
  function girar(el, texto, rotulo) {
    if (!el) return;
    texto = String(texto);
    const padrao = texto.replace(/\d/g, "d");
    if (el._padrao !== padrao) montar(el, padrao);
    el.setAttribute("aria-label", (rotulo ? rotulo + ": " : "") + texto);
    const ds = texto.replace(/\D/g, "");
    el._f.forEach((f, i) => {
      let p = el._pos[i];
      if (p >= 10) { p -= 10; el._pos[i] = p; posicionar(f, p, false); }
      const delta = (Number(ds[i]) - p + 10) % 10;
      if (!delta) return;
      p += delta; el._pos[i] = p; posicionar(f, p, !reduzido);
      if (p >= 10) f.addEventListener("transitionend", () => {
        if (el._pos[i] >= 10) { el._pos[i] -= 10; posicionar(f, el._pos[i], false); }
      }, {once: true});
    });
  }

  /* ---------- luzes e tubos */
  function luz(el, cor, aceso, textoSr) {
    el.classList.remove("verde", "ambar", "rubi", "pisca");
    if (aceso) el.classList.add(...cor.split(" "));
    const sr = el.querySelector(".sr");
    if (sr) sr.textContent = textoSr || (aceso ? "acesa" : "apagada");
  }
  function htmlLuz(nome, cor, textoSr) {
    return `<div class="luz ${cor}"><i></i><span>${esc(nome)} <b class="sr">${esc(textoSr)}</b></span></div>`;
  }
  function tubo(el, pct) {
    if (!el) return;
    const p = Math.max(0, Math.min(100, Number(pct) || 0));
    el.querySelector(".liquido").style.setProperty("--p", p);
    el.setAttribute("aria-valuenow", String(Math.round(p)));
  }

  /* ---------- plaqueta de mensagens */
  let timerPlaqueta = null;
  function plaqueta(texto, ok) {
    const el = $("#plaqueta");
    $("#plaqueta-tx").textContent = texto;
    el.classList.toggle("erro", !ok);
    el.hidden = false;
    clearTimeout(timerPlaqueta);
    if (ok) timerPlaqueta = setTimeout(() => { el.hidden = true; }, 9000);
  }
  $("#plaqueta-fechar").addEventListener("click", () => { $("#plaqueta").hidden = true; });

  /* ---------- conversa com o painel */
  async function postar(rota, corpo, botao) {
    if (botao) { botao.disabled = true; botao.setAttribute("aria-busy", "true"); }
    try {
      const r = await fetch(rota, {method: "POST", headers: {"Content-Type": "application/json"},
        body: JSON.stringify(corpo), cache: "no-store"});
      let j;
      try { j = await r.json(); } catch (e) {
        j = {erro: "O painel respondeu algo que não entendi.", proximo_passo: "Recarregue a página."};
      }
      if (!r.ok) j.ok = false;
      if (j.tarefa && j.tarefa.id) ultimaTarefaId = j.tarefa.id;
      if (rota === "/api/acao" && j.ok && j.tarefa && j.tarefa.id) tarefaAcompanhada = j.tarefa.id;
      plaqueta(P.mensagemDaResposta(j), !!j.ok);
      return j;
    } catch (e) {
      plaqueta("O painel não respondeu. Confira se a janela do painel (o terminal) continua aberta e tente de novo.", false);
      return {ok: false};
    } finally {
      if (botao) { botao.removeAttribute("aria-busy"); botao.disabled = false; }
      atualizar();
    }
  }
  const acao = (corpo, botao) => postar("/api/acao", corpo, botao);

  let timerPoll = null;
  async function atualizar() {
    clearTimeout(timerPoll);
    const ctl = new AbortController();
    const corte = setTimeout(() => ctl.abort(), 10000);
    try {
      const r = await fetch("/api/estado", {cache: "no-store", signal: ctl.signal});
      if (!r.ok) throw new Error("http " + r.status);
      const novo = await r.json();
      falhouUltima = false;
      const anterior = estado;
      estado = novo;
      try {
        desenhar();
        erroDesenho = null;
        ultimoOkMs = Date.now();   // só conta como dado bom depois de desenhado (senão o "dado velho" nunca acenderia)
        avisarFimDaTarefa();
      } catch (e) {
        estado = anterior;
        erroDesenho = (e && e.name ? e.name + ": " : "") + (e && e.message || String(e));
        if ($("#detalhes").open) desenharAvisosTecnicos();
      }
    } catch (e) {
      falhouUltima = true;
    } finally {
      clearTimeout(corte);
      avisoGeral();
      timerPoll = setTimeout(atualizar, INTERVALO_MS);
    }
  }

  function avisarFimDaTarefa() {
    if (!tarefaAcompanhada) return;
    const t = (estado.tarefas || []).find(x => x.id === tarefaAcompanhada);
    if (!t) { tarefaAcompanhada = null; return; }   // saiu do registro: nada a dizer
    if (!t.terminou) return;
    tarefaAcompanhada = null;
    const a = P.avisoFimTarefa(t);
    if (a) plaqueta(a.texto, a.ok);
  }

  /* ---------- aviso geral (carregando, sem conexão, dado velho) e selo de hora */
  function avisoGeral() {
    const el = $("#aviso-geral"), forte = $("strong", el), tx = $("p span", el);
    const velho = estado && P.dadoVelho(ultimoOkMs, Date.now());
    raizEl.classList.toggle("velho", !!velho);
    $("#selo").classList.toggle("velho", !!velho);
    el.classList.remove("erro");
    if (erroDesenho) {
      el.hidden = false; el.classList.add("erro");
      forte.textContent = "Erro na página";
      tx.textContent = "A página não conseguiu mostrar o estado. Recarregue. O motivo está em Detalhes técnicos.";
    } else if (!estado && !falhouUltima) {
      el.hidden = false; forte.textContent = "Ligando o painel"; tx.textContent = "Lendo o estado dos discos…";
    } else if (!estado) {
      el.hidden = false; el.classList.add("erro");
      forte.textContent = "Sem resposta do painel";
      tx.textContent = "Confira se o painel está rodando (atalho Abrir painel) e recarregue a página.";
    } else if (velho) {
      el.hidden = false; el.classList.add("erro");
      const s = Math.round((Date.now() - ultimoOkMs) / 1000);
      forte.textContent = "Dado velho";
      tx.textContent = `Último dado lido às ${P.horaSeg(estado.atualizado_em)}; o painel não responde há ${s} s. ` +
        "Confira se a janela do painel (o terminal) continua aberta. A tela volta sozinha quando ele responder.";
    } else {
      el.hidden = true;
    }
    raizEl.setAttribute("aria-busy", estado ? "false" : "true");
  }

  function relogio() {
    const d = new Date();
    girar($("#c-relogio"), P.dois(d.getHours()) + ":" + P.dois(d.getMinutes()), "Hora");
  }

  /* ---------- desenho */
  function desenhar() {
    const e = estado;
    $("#selo").textContent = "Dado de " + P.horaSeg(e.atualizado_em);
    $$("[data-chave]").forEach(el => {
      const k = el.dataset.chave;
      girar(el, P.dois((e.letreiro || {})[k] || 0), el.nextElementSibling.textContent);
    });
    desenharGaveta(e);
    desenharAcoes(e);
    desenharCartoes(e);
    desenharLivro(e);
    if ($("#detalhes").open) desenharAvisosTecnicos();
  }

  const TEXTO_GAVETA = {
    sem_disco: "Gaveta vazia. Ponha um disco e feche a gaveta.",
    aberta: "Gaveta aberta. Ponha o disco e feche a gaveta.",
    nao_pronto: "O leitor está girando o disco. Espere alguns segundos.",
    lendo: "Lendo o disco… espere alguns segundos.",
    pronto: "Disco pronto para copiar.",
    copiando: "Copiando o disco para o NAS. Não abra a gaveta.",
    erro: "O leitor não respondeu. Abra e feche a gaveta; se continuar, tire o disco e confira se ele está limpo."
  };
  function desenharGaveta(e) {
    const g = e.gaveta || {}, st = g.estado || "erro";
    const l = k => $(`#luzes-gaveta [data-luz="${k}"]`);
    luz(l("aberta"), "ambar", st === "aberta");
    luz(l("lendo"), "verde pisca", ["nao_pronto", "lendo", "copiando"].includes(st));
    luz(l("pronto"), "verde", st === "pronto");
    luz(l("erro"), "rubi", st === "erro");
    $("#disco-gaveta").classList.toggle("parado", !["lendo", "copiando", "nao_pronto"].includes(st));
    $("#g-rotulo").textContent = g.rotulo || "—";
    $("#g-sugestao").textContent = g.sugestao || (g.rotulo ? "Sem sugestão" : "—");
    let texto = TEXTO_GAVETA[st] || "O leitor está num estado que o painel não conhece. Abra e feche a gaveta.";
    if (st === "pronto" && !P.tarefaViva(e.tarefas, "copiar_continuo", null))
      texto += " Aperte COPIAR DISCO para começar.";
    $("#g-texto").textContent = texto;
    const c = g.copia;
    $("#g-copia").hidden = !c;
    if (c) {
      tubo($("#tubo-copia"), c.pct_estimado);
      girar($("#c-gb"), P.gb(c.bytes), "Copiado em GB");
      $("#copia-tot").textContent = c.total ? `GB de ${P.gb(c.total)} GB` : "GB copiados (sem total para estimar)";
      $("#copia-pct").hidden = c.pct_estimado == null;
      if (c.pct_estimado != null) girar($("#c-cpct"), P.dois(Math.round(c.pct_estimado)), "Porcentagem estimada");
    }
  }

  function desenharAcoes(e) {
    const discos = e.discos || [];
    const copia = P.tarefaViva(e.tarefas, "copiar_continuo", null);
    const bc = $("#b-copiar");
    bc.setAttribute("aria-pressed", copia ? "true" : "false");
    $("#b-copiar-tx").textContent = copia ? "Parar cópia" : "Copiar disco";
    luz($("#luz-copia"), "verde", !!copia, copia ? "acesa" : "apagada");
    $("#copiar-dica").textContent = copia
      ? "A cópia automática está ligada: cada disco posto na gaveta é copiado. Aperte de novo para parar."
      : "Liga a cópia automática: cada disco posto na gaveta é copiado para o NAS.";
    $("#b-aprovar-todos").disabled = !discos.some(d => d.etapa === "aguardando aprovacao" && !d.erro);
    const prep = P.tarefaViva(e.tarefas, "preparar_fila", null);
    const pp = P.podePreparar(discos);
    $("#b-preparar").disabled = !pp.pode || !!prep;
    $("#falta").textContent = prep ? "A fila do HandBrake está sendo preparada e acompanhada…"
      : pp.pode ? "Monta a fila dos discos aprovados, abre o HandBrake e acompanha até instalar no Jellyfin." : pp.motivo;
    $("#aviso-espera").hidden = !P.pedeIniciar(discos);
  }

  /* ---------- cartões */
  const ETAPAS_REGUA = ["Copiado", "Aprovado", "Convertendo", "Instalado", "Concluído"];
  const NOME_BOTAO = {copiar: "Copiar de novo", buscar: "Buscar por nome", alternativas: "Ver alternativas",
    digitar: "Digitar nome/nº TMDb", legenda: "Fazer legenda", concluir: "Concluir", apagar: "Apagar backup"};
  const NOME_CONF = {duracao: "Duração", jellyfin: "Jellyfin e capa", srt: "Legenda"};

  function layout(i, total) {
    if (i === total - 1 && i % 2 === 0) return "c12";
    return ["c5", "c7 esp", "c7", "c5 esp"][i % 4];
  }
  function htmlConfere(txt) {
    if (!txt) return "";
    const s = String(txt), c = s[0];
    if (c === "✓") return `<span class="ok">✓</span>${esc(s.slice(1))}`;
    if (c === "✗") return `<span class="nao">✗</span>${esc(s.slice(1))}`;
    return esc(s);
  }
  function htmlRegua(d, alt) {
    const idx = Number(d.etapa_indice) || 0;
    return `<ol class="regua${alt ? " alt" : ""}" aria-label="Etapas">` + ETAPAS_REGUA.map((n, i) =>
      `<li${i < idx ? ' class="feito"' : ""}${i === idx ? ' aria-current="step"' : ""}>${n}</li>`).join("") + "</ol>";
  }
  function htmlBotoes(d, botoes) {
    const r = esc(d.rotulo);
    const conf = conferencia[d.rotulo];
    return botoes.map(b => {
      if (b === "aprovar") return `<button class="lever" type="button" data-botao="aprovar" data-rotulo="${r}" aria-label="Aprovar ${r}">
        <span class="caixa"><span class="fenda"></span><span class="haste"><span class="bola"></span></span></span>
        <span class="tx">Aprovar</span></button>`;
      if (b === "concluir") return `<button class="bt pequeno" type="button" data-botao="concluir" data-rotulo="${r}"${conf === "rodando" ? " disabled" : ""}>Concluir</button>`;
      if (b === "apagar") {
        const pode = conf && conf !== "rodando" && conf.pode_apagar;
        return `<button class="bt perigo pequeno" type="button" data-botao="apagar" data-rotulo="${r}"${pode ? "" : " disabled"}
          aria-describedby="nota-apagar-${r}">Apagar backup</button>`;
      }
      let nome = NOME_BOTAO[b];
      if (b === "legenda" && /falhou em legenda/.test(d.etapa)) nome = "Refazer legenda";
      return `<button class="bt escuro pequeno" type="button" data-botao="${b}" data-rotulo="${r}">${nome}</button>`;
    }).join("");
  }

  function corpoCartao(d, e, botoes) {
    const et = d.etapa || "";
    const partes = [];
    const copiaViva = P.tarefaViva(e.tarefas, "copiar_continuo", null);
    if (d.erro) {
      partes.push(`<div class="aviso-rubi" role="note"><b>Erro</b>Não consegui ler o estado deste disco. ` +
        `O motivo está em Detalhes técnicos, no fim da página.</div>`);
      return partes.join("");
    }
    if (d.falha || /falhou em/.test(et))
      partes.push(`<div class="aviso-rubi" role="note"><b>Erro</b>${esc(P.proximoPassoFalha(et))}</div>`);
    if (et.startsWith("copiando")) {
      if (d.copia) partes.push(htmlTubo("copia", "Cópia do disco (estimativa)") +
        `<div class="leitura"><span><span class="contador p" data-din="gb" role="img"></span> <span data-din="gbtot"></span></span>` +
        `<span data-din="cpct-caixa"><b style="margin-right:6px">~</b><span class="contador p" data-din="cpct" role="img"></span> <b>% estimado</b></span></div>`);
      if (!d.falha && !copiaViva)
        partes.push(`<p class="nota">A cópia parou no meio. Ponha o disco na gaveta e aperte COPIAR DE NOVO: ela continua de onde parou.</p>`);
    } else if (et === "copiado") {
      partes.push(`<p class="nota">A busca automática não achou o filme. Aperte BUSCAR POR NOME e digite o nome.</p>`);
    } else if (et === "aguardando aprovacao") {
      const n = Math.max(0, (d.alternativas || []).length - 1);
      partes.push(`<p class="nota" style="margin-top:0">${n ? `Há ${n} alternativa${n > 1 ? "s" : ""} para este disco.` : "Só há esta sugestão."} Puxe a alavanca para conferir e aprovar.</p>`);
    } else if (et.startsWith("aprovado")) {
      if (!/falhou em/.test(et)) partes.push(`<p class="lembrete">Aguarda o botão PREPARAR FILA NO HANDBRAKE.</p>`);
    } else if (et === "na fila da janela" || et === "convertendo") {
      if (et === "na fila da janela" && !P.pedeIniciar(e.discos))
        partes.push(`<p class="lembrete">Na fila do HandBrake: converte depois do disco atual. Nada a fazer.</p>`);
      else if (et === "na fila da janela")
        partes.push(`<div class="aviso-espera"><div class="luz ambar pisca" style="min-width:auto"><i></i><span class="sr">Espera</span></div>` +
          `<p><strong>Aguardando você</strong>Aperte Iniciar na janela do HandBrake.</p></div>`);
      const c = d.conversao || {};
      if (c.parada)
        partes.push(`<div class="aviso-rubi" role="note"><b>Parou</b>A conversão não anda há minutos e o HandBrake está fechado. ` +
          `Abra a janela do HandBrake; se ela não voltar, aperte PREPARAR FILA NO HANDBRAKE.</div>`);
      if (c.pct != null) {
        partes.push(htmlTubo("conv", "Conversão" + (c.estimado ? " (estimativa)" : "")) +
          `<div class="mini"><div class="leitura" style="margin:0">${c.estimado ? "<b>~</b>" : ""}<span class="contador p" data-din="pct" role="img"></span><b>%</b>` +
          `<span data-din="fps-caixa"><span class="contador p" data-din="fps" role="img"></span><b>fps</b></span>${c.estimado ? "<b>estimado</b>" : ""}</div>` +
          `<div style="display:flex;align-items:center;gap:12px" data-din="rest-caixa"><span class="gravado" style="font-size:12px">Faltam</span>` +
          `<span class="contador m" data-din="rest" role="img"></span></div></div>`);
        partes.push(`<p class="nota">${c.estimado ? "Estimativa pelo histórico de velocidade: a janela do HandBrake ainda não mostrou o número real. " : ""}Nada a fazer aqui: é só esperar a conversão terminar.</p>`);
      } else if (et === "convertendo") {
        partes.push(htmlTubo("indet", "Convertendo, sem porcentagem ainda", true) +
          `<p class="nota">Convertendo. A porcentagem aparece quando o HandBrake começar a contar.</p>`);
      }
    } else if (et.startsWith("convertido")) {
      partes.push(`<div class="lampadas">${htmlLuz("Jellyfin", "ambar pisca", "em andamento")}${htmlLuz("Legenda", "", "espera")}</div>` +
        htmlTubo("indet", "Instalando no Jellyfin, sem porcentagem", true) +
        `<p class="nota">Convertido. A instalação no Jellyfin segue sozinha enquanto a fila estiver rodando.</p>`);
    } else if (et.startsWith("instalado")) {
      const leg = P.tarefaViva(e.tarefas, "legenda", d.rotulo);
      const falhou = /falhou em legenda/.test(et);
      partes.push(`<div class="lampadas">${htmlLuz("Jellyfin", "verde", "pronto")}` +
        htmlLuz("Legenda", leg ? "ambar pisca" : falhou ? "rubi" : "", leg ? "em andamento" : falhou ? "falhou" : "espera") + `</div>`);
      if (leg) partes.push(htmlTubo("indet", "Fazendo a legenda, sem porcentagem", true));
      else if (!falhou) partes.push(`<p class="nota">Falta a legenda em português. Ela sai sozinha com a fila; se não sair, aperte FAZER LEGENDA.</p>`);
    } else if (et === "concluido") {
      partes.push(`<div class="lampadas">${htmlLuz("Jellyfin", "verde", "pronto")}${htmlLuz("Legenda", "verde", "pronta")}</div>`);
      const conf = conferencia[d.rotulo];
      if (conf === "rodando") {
        partes.push(`<div class="conferencias"><p class="gravado">Conferindo…</p>` +
          htmlTubo("indet", "Conferindo, sem porcentagem", true) + `</div>`);
      } else if (conf) {
        const luzes = (conf.conferencias || []).map(c =>
          htmlLuz(NOME_CONF[c.nome] || c.nome, c.ok ? "verde" : "rubi", c.ok ? "passou" : "falhou")).join("");
        partes.push(`<div class="conferencias"><p class="gravado">Conferências</p><div class="lampadas" style="margin:0">${luzes}</div>` +
          `<p class="nota">${conf.pode_apagar ? "As 3 conferências passaram: pode apagar o backup." :
            "Alguma conferência falhou: o backup fica guardado. O motivo está em Detalhes técnicos."}</p></div>`);
      }
      partes.push(`<p class="nota" id="nota-apagar-${esc(d.rotulo)}">${conf && conf !== "rodando" ? "" :
        "Aperte CONCLUIR para conferir; APAGAR BACKUP acende quando as 3 conferências passarem."}</p>`);
    }
    if (botoes.length) partes.push(`<div class="botoes">${htmlBotoes(d, botoes)}</div>`);
    return partes.join("");
  }
  function htmlTubo(tipo, rotulo, indet) {
    return `<div class="tubo${indet ? " indet" : ""}" data-tubo="${tipo}" role="progressbar" aria-label="${esc(rotulo)}"` +
      (indet ? "" : ' aria-valuemin="0" aria-valuemax="100"') + `><div class="liquido"></div><div class="graduado"></div></div>`;
  }

  function htmlCartao(d, e, botoes, lay) {
    const alt = lay.startsWith("c5");
    const et = d.etapa || "";
    let titulo = "", sub = "", confere = d.confere;
    if (d.titulo) {
      titulo = d.titulo;
      sub = [d.pasta_final ? "pasta: " + d.pasta_final : "", d.tmdb ? "tmdb " + d.tmdb : ""].filter(Boolean).join(" · ");
    } else if (et === "aguardando aprovacao" && (d.alternativas || [])[0]) {
      const a = d.alternativas[0];
      titulo = `${a.titulo_ptbr || "?"} (${a.ano || "?"})`;
      sub = ["sugestão 1", a.titulo_pasta ? "pasta: " + a.titulo_pasta : "", a.tmdbid ? "tmdb " + a.tmdbid : ""].filter(Boolean).join(" · ");
      confere = a.confere;
    } else if (et === "copiado") {
      titulo = "Sem sugestão";
    }
    const ruim = d.erro || d.falha || /falhou em/.test(et);
    const estadoTx = d.erro ? "Estado ilegível" : (et.startsWith("copiando") && d.falha) ? "Falhou ao copiar" : P.rotuloEtapa(et);
    const meta = [htmlConfere(confere), esc(P.idiomasAudio(d.idiomas_audio))].filter(Boolean);
    return `<div class="cartao-in"><div class="cartao-miolo">
      <div class="cab"><div class="num" role="img" aria-label="Número na fila: ${d.n == null ? "sem número" : esc(d.n)}">${d.n == null ? "–" : esc(d.n)}</div>
        <div class="rotulo${String(d.rotulo).length > 20 ? " longo" : ""}">${esc(d.rotulo)}</div>
        <span class="estado${ruim ? " ruim" : ""}">${esc(estadoTx)}</span></div>
      ${titulo ? `<div class="titfilme"><div class="t">${esc(titulo)}</div>${sub ? `<div class="p">${esc(sub)}</div>` : ""}</div>` : ""}
      ${d.erro ? "" : htmlRegua(d, alt)}
      ${meta.length ? `<p class="linha-meta">${meta.join(' <span style="color:#a7acb1">· </span>')}</p>` : ""}
      ${corpoCartao(d, e, botoes)}
    </div></div>`;
  }

  function assinatura(d, e, botoes, lay) {
    const c = d.conversao || {};
    return JSON.stringify([d.etapa, d.etapa_indice, d.n, d.titulo, d.pasta_final, d.tmdb, d.confere, d.idiomas_audio,
      (d.alternativas || []).map(a => a.tmdbid), d.erro, d.falha, botoes, lay, !!d.copia,
      d.copia && d.copia.pct_estimado == null, c.pct != null, !!c.estimado, !!c.parada, c.fps == null,
      c.restante_s == null, conferencia[d.rotulo] || null, !!P.tarefaViva(e.tarefas, "copiar_continuo", null),
      !!P.tarefaViva(e.tarefas, "legenda", d.rotulo), P.pedeIniciar(e.discos)]);
  }

  function dinamicos(el, d) {
    if (d.copia) {
      const c = d.copia;
      tubo($('[data-tubo="copia"]', el), c.pct_estimado);
      girar($('[data-din="gb"]', el), P.gb(c.bytes), "Copiado em GB");
      const tot = $('[data-din="gbtot"]', el);
      if (tot) tot.textContent = c.total ? `GB de ${P.gb(c.total)} GB` : "GB copiados";
      const caixa = $('[data-din="cpct-caixa"]', el);
      if (caixa) caixa.hidden = c.pct_estimado == null;
      if (c.pct_estimado != null) girar($('[data-din="cpct"]', el), P.dois(Math.round(c.pct_estimado)), "Porcentagem estimada");
    }
    const c = d.conversao;
    if (c && c.pct != null) {
      tubo($('[data-tubo="conv"]', el), c.pct);
      girar($('[data-din="pct"]', el), Number(c.pct).toFixed(1).replace(".", ",").padStart(4, "0"), "Porcentagem");
      const fc = $('[data-din="fps-caixa"]', el);
      if (fc) fc.hidden = c.fps == null;
      if (c.fps != null) girar($('[data-din="fps"]', el), P.dois(Math.round(c.fps)), "Quadros por segundo");
      const rc = $('[data-din="rest-caixa"]', el);
      if (rc) rc.hidden = c.restante_s == null;
      if (c.restante_s != null) girar($('[data-din="rest"]', el), P.hms(c.restante_s), "Tempo restante");
    }
  }

  function desenharCartoes(e) {
    const discos = e.discos || [];
    const grade = $("#grade");
    $("#discos-vazio").hidden = discos.length > 0;
    const vistos = new Set();
    discos.forEach((d, i) => {
      vistos.add(d.rotulo);
      const botoes = P.botoesDoDisco(d, e.tarefas);
      const lay = layout(i, discos.length);
      const ass = assinatura(d, e, botoes, lay);
      let c = cartoes.get(d.rotulo);
      if (!c) {
        const el = document.createElement("article");
        el.dataset.rotulo = d.rotulo;
        el.setAttribute("aria-label", "Disco " + d.rotulo);
        c = {el, ass: null};
        cartoes.set(d.rotulo, c);
      }
      if (c.ass !== ass) {
        const foco = c.el.contains(document.activeElement) ? document.activeElement.dataset.botao : null;
        c.el.className = "cartao " + lay;
        c.el.innerHTML = htmlCartao(d, e, botoes, lay);
        c.ass = ass;
        if (foco) { const b = $(`[data-botao="${foco}"]`, c.el); if (b) b.focus(); }
      }
      if (grade.children[i] !== c.el) grade.insertBefore(c.el, grade.children[i] || null);
      dinamicos(c.el, d);
    });
    for (const [rot, c] of cartoes) if (!vistos.has(rot)) { c.el.remove(); cartoes.delete(rot); delete conferencia[rot]; }
  }

  function desenharLivro(e) {
    const livro = e.livro || [];
    const ol = $("#livro");
    ol.innerHTML = livro.length ? livro.map(x =>
      `<li><time datetime="${esc(x.hora)}">${esc(P.horaCurta(x.hora, e.atualizado_em))}</time><span>${esc(P.textoLivro(x))}</span></li>`).join("")
      : `<li><span class="vaz">Nada registrado ainda. Os passos de cada disco aparecem aqui.</span></li>`;
  }

  /* ---------- detalhes técnicos (só quando a gaveta está aberta) */
  function desenharAvisosTecnicos() {
    const itens = erroDesenho ? [`Erro ao desenhar a página: ${erroDesenho}`] : [];
    for (const d of (estado && estado.discos) || []) {
      if (d.erro) itens.push(`${d.rotulo}: estado ilegível (${d.erro})`);
      else if (!P.etapaConhecida(d.etapa)) itens.push(`${d.rotulo}: etapa que o painel não conhece: ${d.etapa}`);
      if (d.falha) itens.push(`${d.rotulo}: ${d.falha}`);
      const conf = conferencia[d.rotulo];
      if (conf && conf !== "rodando") for (const c of conf.conferencias || [])
        itens.push(`${d.rotulo}: conferência ${c.nome} ${c.ok ? "ok" : "FALHOU"} (${c.detalhe})`);
    }
    $("#det-avisos").innerHTML = itens.length ? "<p>Avisos do kit:</p><ul>" + itens.map(t => `<li>${esc(t)}</li>`).join("") + "</ul>" : "";
  }
  async function carregarDetalhes() {
    desenharAvisosTecnicos();
    const sel = $("#det-tarefa"), pre = $("#det-linhas");
    const tarefas = ((estado && estado.tarefas) || []).slice().reverse();
    const atual = sel.value || ultimaTarefaId || (tarefas[0] && tarefas[0].id);
    sel.innerHTML = tarefas.map(t => `<option value="${esc(t.id)}">${esc(t.id)}${t.terminou ? " (terminou)" : " (rodando)"}</option>`).join("");
    if (!tarefas.length) { pre.textContent = "Nenhuma tarefa longa registrada pelo painel ainda."; sel.hidden = true; return; }
    sel.hidden = false;
    if (atual && tarefas.some(t => t.id === atual)) sel.value = atual;
    try {
      const r = await fetch("/api/detalhes?tarefa=" + encodeURIComponent(sel.value), {cache: "no-store"});
      const j = await r.json();
      pre.textContent = r.ok ? ((j.linhas || []).join("\n") || "(registro vazio)") : P.mensagemDaResposta(j);
    } catch (e) {
      pre.textContent = "Não consegui ler o registro agora. Aperte Ler de novo.";
    }
  }
  $("#detalhes").addEventListener("toggle", () => { if ($("#detalhes").open) carregarDetalhes(); });
  $("#det-ler").addEventListener("click", carregarDetalhes);
  $("#det-tarefa").addEventListener("change", carregarDetalhes);

  /* ---------- diálogos */
  const dNome = $("#dlg-nome"), dApagar = $("#dlg-apagar");
  let alvoNome = null, alvoApagar = null;
  function abrir(d, gatilho) { d._gatilho = gatilho; d.showModal(); }
  function fecharAoSair(d, extra) {
    d.addEventListener("close", () => {
      if (extra) extra();
      if (d._gatilho && document.contains(d._gatilho)) d._gatilho.focus();
    });
  }
  function discoPor(rotulo) { return ((estado && estado.discos) || []).find(d => d.rotulo === rotulo); }

  function abrirNome(rotulo, gatilho, focoLivre) {
    const d = discoPor(rotulo);
    if (!d) return;
    alvoNome = rotulo;
    const alts = d.etapa === "aguardando aprovacao" ? (d.alternativas || []) : [];
    $("#t-nome").textContent = "Qual é o filme deste disco?";
    $("#nome-intro").innerHTML = alts.length
      ? `Disco <b>${esc(rotulo)}</b>. Escolha o nome certo ou digite outro.`
      : `Disco <b>${esc(rotulo)}</b>. Digite o nome do filme (com o ano no fim, se souber) ou o número dele no TMDb.`;
    $("#livre-rot").textContent = alts.length ? "Outro nome ou número do TMDb" : "Nome do filme ou número do TMDb";
    const fs = $("#alts");
    fs.innerHTML = '<legend class="sr">Alternativas</legend>' + alts.map((a, i) => `
      <label><input type="radio" name="alt" value="${i}"${i === 0 ? " checked" : ""}>
        <span class="nome">${esc(a.titulo_ptbr || "?")} (${esc(a.ano || "?")})<span class="tm">${esc(["tmdb " + a.tmdbid, a.titulo_pasta ? "pasta " + a.titulo_pasta : ""].filter(Boolean).join(" · "))}</span></span>
        <span class="m ${String(a.confere || "").startsWith("✓") ? "ok" : "nao"}">${esc(a.confere || "")}</span></label>`).join("");
    fs.hidden = !alts.length;
    $("#livre").value = "";
    $("#b-nome-ok").textContent = alts.length ? "Aprovar este nome" : "Buscar";
    abrir(dNome, gatilho);
    if (focoLivre || !alts.length) $("#livre").focus();
  }
  $("#livre").addEventListener("input", () => {
    const d = discoPor(alvoNome), temAlts = d && d.etapa === "aguardando aprovacao" && (d.alternativas || []).length;
    const pedido = P.interpretarLivre($("#livre").value);
    $("#b-nome-ok").textContent = pedido ? (pedido.acao === "aprovar" ? "Aprovar este número" : "Buscar este nome")
      : (temAlts ? "Aprovar este nome" : "Buscar");
  });
  $("#f-nome").addEventListener("submit", ev => {
    ev.preventDefault();
    const d = discoPor(alvoNome);
    if (!d) { dNome.close(); return; }
    const pedido = P.interpretarLivre($("#livre").value);
    let corpo = null;
    if (pedido && pedido.acao === "aprovar") corpo = {acao: "aprovar", rotulo: d.rotulo, tmdb: pedido.tmdb};
    else if (pedido) corpo = Object.assign({acao: "buscar", rotulo: d.rotulo, busca: pedido.busca}, pedido.ano ? {ano: pedido.ano} : {});
    else {
      const marcado = $('input[name="alt"]:checked', dNome);
      const a = marcado && (d.alternativas || [])[Number(marcado.value)];
      if (!a) {   // a plaqueta ficaria atrás do diálogo: o aviso vai no próprio campo
        const campo = $("#livre");
        campo.setCustomValidity("Digite o nome do filme ou o número do TMDb.");
        campo.reportValidity();
        campo.addEventListener("input", () => campo.setCustomValidity(""), {once: true});
        return;
      }
      corpo = {acao: "aprovar", rotulo: d.rotulo, tmdb: String(a.tmdbid || ""), titulo: a.titulo_pasta || ""};
    }
    dNome.close();
    acao(corpo, null);
  });
  fecharAoSair(dNome, () => $$(".lever.jogado").forEach(l => l.classList.remove("jogado")));

  function abrirApagar(rotulo, gatilho) {
    const conf = conferencia[rotulo];
    if (!conf || conf === "rodando" || !conf.pode_apagar) return;
    alvoApagar = rotulo;
    $("#t-apagar").textContent = `Apagar a cópia de ${rotulo}?`;
    $("#apagar-texto").innerHTML = `Vai apagar a cópia do disco <b>${esc(rotulo)}</b> em ` +
      `<span class="caminho">${esc(conf.pasta || "")}</span> (${esc(P.gb(conf.tamanho))} GB). ` +
      "O filme já está no Jellyfin e conferido. Não dá para desfazer.";
    $("#sim").value = ""; $("#b-apagar-ok").disabled = true;
    abrir(dApagar, gatilho);
    $("#sim").focus();
  }
  $("#sim").addEventListener("input", () => {
    $("#b-apagar-ok").disabled = $("#sim").value.trim().toLowerCase() !== "sim";
  });
  $("#f-apagar").addEventListener("submit", ev => {
    ev.preventDefault();
    const confirmacao = $("#sim").value.trim();
    if (confirmacao.toLowerCase() !== "sim" || !alvoApagar) return;
    const rot = alvoApagar;
    dApagar.close();
    delete conferencia[rot];
    acao({acao: "apagar", rotulo: rot, confirmacao: confirmacao}, null);
  });
  fecharAoSair(dApagar);
  $$("[data-fechar]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
  $$("dialog").forEach(d => d.addEventListener("click", ev => { if (ev.target === d) d.close(); }));

  /* ---------- botões */
  $("#b-copiar").addEventListener("click", ev => {
    const viva = estado && P.tarefaViva(estado.tarefas, "copiar_continuo", null);
    if (viva) postar("/api/parar", {id: viva.id}, ev.currentTarget);
    else acao({acao: "copiar_continuo"}, ev.currentTarget);
  });
  $("#b-aprovar-todos").addEventListener("click", ev => acao({acao: "aprovar_todos"}, ev.currentTarget));
  $("#b-preparar").addEventListener("click", ev => acao({acao: "preparar_fila"}, ev.currentTarget));

  async function conferir(rotulo, botao) {
    conferencia[rotulo] = "rodando";
    desenharCartoes(estado);
    const j = await postar("/api/acao", {acao: "conferir", rotulo: rotulo}, botao);
    if (j && j.dados && typeof j.dados === "object") conferencia[rotulo] = j.dados;
    else delete conferencia[rotulo];
    if (estado) desenharCartoes(estado);
    if ($("#detalhes").open) desenharAvisosTecnicos();
  }

  $("#grade").addEventListener("click", ev => {
    const b = ev.target.closest("[data-botao]");
    if (!b || b.disabled) return;
    const rot = b.dataset.rotulo, qual = b.dataset.botao;
    if (qual === "aprovar") { b.classList.add("jogado"); setTimeout(() => abrirNome(rot, b, false), reduzido ? 0 : 220); }
    else if (qual === "alternativas") abrirNome(rot, b, false);
    else if (qual === "digitar" || qual === "buscar") abrirNome(rot, b, true);
    else if (qual === "copiar") acao({acao: "copiar_continuo"}, b);
    else if (qual === "legenda") acao({acao: "legenda", rotulo: rot}, b);
    else if (qual === "concluir") conferir(rot, b);
    else if (qual === "apagar") abrirApagar(rot, b);
  });

  /* ---------- partida */
  relogio();
  setInterval(relogio, 15000);
  setInterval(avisoGeral, 1000);
  atualizar();
})();
