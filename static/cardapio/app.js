/* Cardápio do cliente — JavaScript puro. A loja vem de window.LOJA (servidor ou exportação)
   ou, na pré-visualização do admin, por mensagem. Preço, cupom e horário são conferidos no servidor. */
(function () {
  'use strict';

  const U = window.Util, Hours = window.Hours, Pricing = window.Pricing, Theme = window.Theme;
  const esc = U.esc, brl = U.brl;
  const root = document.getElementById('app');
  const aviso = document.getElementById('aviso');
  const PREVIA = location.pathname.indexOf('/preview/') === 0;
  const IOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const desktop = window.matchMedia('(min-width: 1100px)');
  const FINAIS = ['finalizado', 'cancelado'];
  // O leitor de QR Code só é baixado quando o cliente paga por Pix (fica na mesma pasta "static" do app)
  const QR_URL = document.currentScript && document.currentScript.src ? new URL('../vendor/qrcode.js', document.currentScript.src).href : '';

  let L = null, IDX = new Map(), API = '', CHAVE = '', statusForcado = '';

  const S = {
    tela: 'menu', token: '',
    cat: 'Todos', q: '', lines: [], ultimo: [], detalhe: null, sel: {}, detQty: 1, detObs: '',
    sacola: false, cupomIn: '', cupom: '', cupomInfo: null, cupomErro: '', cupomCarregando: false,
    enviando: false, erroEnvio: '', offline: false, sucesso: null, envio: null,
    pedidos: [], cardToken: '', ativo: null, meuCartao: null,
    pedido: null, pedidoErro: '', confirmando: false,
    cartao: null, cartaoErro: '', gerando: false,
    form: { nome: '', telefone: '', tipo: 'entrega', endereco: '', pagamento: '', troco: '', obs: '', optin: false }
  };

  // ---------------------------------------------------------------- servidor
  function api(caminho, corpo) {
    const ctrl = new AbortController();
    const limite = setTimeout(() => ctrl.abort(), 15000);
    return fetch(API + caminho, {
      method: corpo ? 'POST' : 'GET',
      headers: corpo ? { 'Content-Type': 'application/json' } : {},
      body: corpo ? JSON.stringify(corpo) : undefined,
      signal: ctrl.signal
    }).then((r) => r.json().catch(() => null).then((d) => {
      if (!r.ok || !d) {
        const e = new Error((d && d.erro) || 'Falha na comunicação.');
        e.status = r.ok ? 502 : r.status; e.dados = d || {};
        throw e;
      }
      return d;
    })).finally(() => clearTimeout(limite));
  }
  const urlImagem = (src) => (!src ? '' : src.indexOf('/media/') === 0 ? API + src : src);

  // ---------------------------------------------------------------- Pix
  const qrCache = new Map();
  let qrCarregando = null;
  function carregarQR() {
    if (window.qrcode) return Promise.resolve();
    if (!QR_URL) return Promise.reject(new Error('sem leitor'));
    if (!qrCarregando) {
      qrCarregando = new Promise((ok, erro) => {
        const el = document.createElement('script');
        el.src = QR_URL; el.onload = ok; el.onerror = () => { qrCarregando = null; erro(new Error('falha')); };
        document.head.appendChild(el);
      });
    }
    return qrCarregando;
  }
  function qrSvg(texto) {
    if (qrCache.has(texto)) return qrCache.get(texto);
    if (!window.qrcode) { carregarQR().then(() => set({})).catch(() => {}); return ''; }
    const q = window.qrcode(0, 'M'); q.addData(texto); q.make();
    const svg = q.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
    qrCache.set(texto, svg);
    return svg;
  }
  function blocoPix(valorCent, codigo) {
    const svg = qrSvg(codigo);
    return '<div class="pix" data-k="pix"><strong>Pague com Pix</strong><span class="valor">' + brl(valorCent) + '</span>' +
      '<div class="qr" role="img" aria-label="QR Code do Pix">' + (svg || '<small>Gerando QR Code…</small>') + '</div>' +
      '<small>No app do seu banco, escolha Pix e leia o QR Code, ou use o código abaixo.</small>' +
      '<input class="entrada" data-pix readonly value="' + esc(codigo) + '" aria-label="Código Pix copia e cola">' +
      '<button class="btn-principal cheio" data-a="copiarPix">Copiar código Pix</button>' +
      '<small>A loja começa a preparar assim que o pagamento chegar. Esta tela atualiza sozinha.</small></div>';
  }
  const codigoPix = () => (S.sucesso && S.sucesso.pagamento && S.sucesso.pagamento.copiaECola) || (S.pedido && S.pedido.pix && S.pedido.pix.copiaECola) || '';
  function copiarPix() {
    const texto = codigoPix();
    if (!texto) return;
    const ok = () => flash('Código Pix copiado');
    const manual = () => {
      const el = root.querySelector('[data-pix]');
      if (el) { el.focus(); el.select(); try { if (document.execCommand('copy')) return ok(); } catch (e) { /* segue */ } }
      flash('Segure o código para copiar');
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(texto).then(ok, manual);
    else manual();
  }
  // Com o código Pix na tela, pergunta ao servidor se a loja já confirmou o pagamento
  function atualizarPagamento() {
    const s = S.sucesso;
    if (!s || !s.pagamento || s.pagamento.status !== 'aguardando' || PREVIA) return;
    api('/api/public/orders/' + encodeURIComponent(s.token)).then((p) => {
      if (S.sucesso !== s) return;
      const status = p.payStatus === 'pago' ? 'pago' : (FINAIS.includes(p.status) ? 'encerrado' : 'aguardando');
      if (status !== 'aguardando') set({ sucesso: Object.assign({}, s, { pagamento: Object.assign({}, s.pagamento, { status }) }) });
    }).catch(() => {});
  }

  // ---------------------------------------------------------------- configuração
  function usarConfig(config) {
    L = config;
    L.produtos = L.produtos || []; L.grupos = L.grupos || {}; L.pagamentos = L.pagamentos || [];
    IDX = Pricing.indice(L);
    Theme.aplicar(L);
    S.lines = S.lines.filter(linhaValida);
    const tipos = Pricing.tiposPermitidos(L);
    if (!tipos[S.form.tipo]) S.form.tipo = tipos.entrega ? 'entrega' : 'retirada';
    if (L.pagamentos.indexOf(S.form.pagamento) < 0) S.form.pagamento = L.pagamentos[0] || '';
    if (S.cat !== 'Todos' && !categorias().includes(S.cat)) S.cat = 'Todos';
    if (S.detalhe && !IDX.has(S.detalhe)) S.detalhe = null;
    document.title = (L.seo && L.seo.titulo) || L.nome || 'Cardápio';
    atualizarFavicon();
  }
  function atualizarFavicon() {
    const src = urlImagem(L.favicon || L.logo);
    if (!src) return;
    let ic = document.querySelector('link[rel="icon"]');
    if (!ic) { ic = document.createElement('link'); ic.rel = 'icon'; document.head.appendChild(ic); }
    ic.href = src;
  }
  function linhaValida(l) {
    const p = l && IDX.get(l.id);
    return !!p && Pricing.disponivel(p, IDX) && l.qty >= 1 && !Pricing.validarSelecao(L, p, l.sel || {}).erro;
  }
  function categorias() {
    const cats = [];
    (L.categorias || []).forEach((nome) => { if (L.produtos.some((p) => p.categoria === nome)) cats.push(nome); });
    L.produtos.forEach((p) => { if (p.categoria && cats.indexOf(p.categoria) < 0) cats.push(p.categoria); });
    return ['Todos'].concat(cats);
  }

  // ---------------------------------------------------------------- armazenamento neste aparelho
  function carregar() {
    let sv = {};
    try { sv = JSON.parse(localStorage.getItem(CHAVE) || '{}') || {}; } catch (e) { /* sem armazenamento */ }
    if (Array.isArray(sv.lines)) S.lines = sv.lines;
    if (Array.isArray(sv.ultimo)) S.ultimo = sv.ultimo;
    if (Array.isArray(sv.pedidos)) S.pedidos = sv.pedidos.slice(0, 5);
    if (typeof sv.cardToken === 'string') S.cardToken = sv.cardToken;
    if (sv.envio && typeof sv.envio.chave === 'string') S.envio = sv.envio;
    if (typeof sv.cupom === 'string' && sv.cupom) { S.cupom = sv.cupom; S.cupomInfo = sv.cupomInfo || null; }
    if (sv.form) {
      Object.keys(S.form).forEach((k) => { if (typeof sv.form[k] === typeof S.form[k]) S.form[k] = sv.form[k]; });
    }
  }
  function salvar() {
    if (PREVIA || !CHAVE) return;
    try {
      localStorage.setItem(CHAVE, JSON.stringify({
        lines: S.lines, ultimo: S.ultimo, form: S.form, cupom: S.cupom, cupomInfo: S.cupomInfo,
        pedidos: S.pedidos, cardToken: S.cardToken, envio: S.envio
      }));
    } catch (e) { /* modo privado ou cota cheia */ }
  }

  let agendado = false;
  function set(patch) {
    Object.assign(S, patch);
    salvar();
    if (!agendado) { agendado = true; requestAnimationFrame(() => { agendado = false; render(); }); }
  }
  const setForm = (k, v) => set({ form: Object.assign({}, S.form, { [k]: v }), erroEnvio: '', offline: false });

  let toastT;
  function flash(texto) {
    clearTimeout(toastT);
    aviso.textContent = texto; aviso.hidden = false;
    toastT = setTimeout(() => { aviso.hidden = true; }, 2200);
  }

  // ---------------------------------------------------------------- sacola e cálculo
  const chaveLinha = (id, sel, obs) => id + '|' + JSON.stringify(sel) + '|' + obs;
  function addLinha(id, qty, sel, obs) {
    sel = sel || {}; obs = obs || '';
    const key = chaveLinha(id, sel, obs), lines = S.lines.slice();
    const i = lines.findIndex((l) => l.key === key);
    if (i >= 0) lines[i] = Object.assign({}, lines[i], { qty: Math.min(Pricing.MAX_QTD, lines[i].qty + qty) });
    else lines.push({ key, id, qty: Math.min(Pricing.MAX_QTD, qty), sel, obs });
    set({ lines, erroEnvio: '', offline: false });
  }
  function mudarLinha(key, d) {
    set({
      lines: S.lines.map((l) => (l.key === key ? Object.assign({}, l, { qty: Math.min(Pricing.MAX_QTD, l.qty + d) }) : l)).filter((l) => l.qty > 0),
      erroEnvio: '', offline: false
    });
  }

  const statusLoja = () => Hours.status(L, new Date(), statusForcado || undefined);
  const centavosDe = (txt) => { const d = U.digitos(txt); return d ? parseInt(d, 10) : 0; };
  const ehDinheiro = (pg) => /dinheiro/i.test(pg || '');

  function calcular() {
    const st = statusLoja(), f = S.form;
    const cupom = S.cupom ? (PREVIA ? (L.cupons || {})[S.cupom] : S.cupomInfo) : null;
    const q = Pricing.calcular(L, S.lines, { tipo: f.tipo, cupom, hoje: st.n.iso });
    const cupomAviso = S.cupom ? (cupom ? q.cupomAviso : 'Cupom inválido ou expirado.') : '';
    const dinheiro = ehDinheiro(f.pagamento);
    const trocoCent = dinheiro ? centavosDe(f.troco) : 0;
    const trocoErro = trocoCent && trocoCent < q.totalCent ? 'O valor precisa ser maior que o total (' + brl(q.totalCent) + ').' : '';
    const minimo = q.erros.find((e) => e.codigo === 'minimo');
    let dica = '';
    if (q.quantidade) {
      if (minimo) dica = minimo.msg;
      else if (f.nome.trim().length < 2) dica = 'Informe seu nome para continuar.';
      else if (!U.telefone(f.telefone)) dica = 'Informe seu WhatsApp com DDD.';
      else if (q.entrega && f.endereco.trim().length < 5) dica = 'Informe o endereço de entrega.';
      else if (trocoErro) dica = 'Confira o valor do troco.';
      else if (q.erros.length) dica = q.erros[0].msg;
    }
    return Object.assign(q, { st, cupomDados: cupomAviso ? null : cupom, cupomAviso, dinheiro, trocoCent, trocoErro, dica, pode: q.quantidade > 0 && !dica });
  }

  // ---------------------------------------------------------------- WhatsApp manual
  const waLink = (texto) => 'https://wa.me/' + (U.telefone(L.whatsapp) || U.digitos(L.whatsapp)) + '?text=' + encodeURIComponent(texto);

  // Usada só quando o sistema da loja não responde
  function mensagemPedido(c) {
    const n = c.st.n, f = S.form, out = [];
    out.push('*' + L.nome + ' - ' + (c.st.aberto ? 'Novo pedido' : 'PEDIDO AGENDADO') + '*');
    out.push('Data: ' + U.pad(n.d) + '/' + U.pad(n.mes) + '/' + n.ano + ' às ' + n.hora);
    if (!c.st.aberto) out.push('Agendado para: ' + Hours.agendamento(c.st));
    out.push('', '*Cliente:* ' + f.nome.trim() + ' - ' + U.fmtTelefone(f.telefone), '', '*Itens*');
    c.itens.forEach((i) => {
      const p = IDX.get(i.id);
      out.push(i.qty + 'x ' + i.nome + ': ' + brl(i.totalCent));
      if (i.combo) out.push('   Inclui: ' + i.inclui);
      Pricing.gruposDe(L, p).forEach((gid) => {
        const g = L.grupos[gid], vals = i.sel[gid] || [];
        if (!vals.length) return;
        const estilo = Pricing.estiloGrupo(g);
        if (estilo === 'escolha') out.push('   ' + g.titulo + ': ' + vals.join(', '));
        else vals.forEach((v) => {
          const o = (g.opcoes || []).find((x) => x.nome === v) || {};
          out.push('   ' + (estilo === 'remocao' ? '- ' : '+ ') + v + (o.preco ? ' (' + brl(U.centavos(o.preco)) + ')' : ''));
        });
      });
      if (i.obs) out.push('   Obs: ' + i.obs);
    });
    out.push('');
    if (c.entrega) out.push('*Entrega*', f.endereco.trim());
    else out.push('*Retirada no local*', L.endereco);
    out.push('', '*Pagamento:* ' + f.pagamento);
    if (c.dinheiro) out.push(c.trocoCent > c.totalCent ? 'Troco para ' + brl(c.trocoCent) : 'Não precisa de troco');
    if (f.obs.trim()) out.push('', '*Observações:* ' + f.obs.trim());
    out.push('', 'Subtotal: ' + brl(c.subtotalCent));
    if (c.cupomDados) out.push('Cupom ' + S.cupom + ': - ' + brl(c.descontoCent));
    if (c.entrega) out.push('Taxa de entrega: ' + (c.taxaCent ? brl(c.taxaCent) : 'Grátis'));
    out.push('*Total: ' + brl(c.totalCent) + '*');
    return out.join('\n');
  }

  // ---------------------------------------------------------------- envio do pedido
  function enviarPedido() {
    const c = calcular();
    if (!c.pode || S.enviando) return;
    if (PREVIA) return flash('Pré-visualização: nenhum pedido é enviado.');
    const f = S.form;
    const corpo = {
      nome: f.nome.trim(), telefone: f.telefone, tipo: c.tipo, endereco: c.entrega ? f.endereco.trim() : '',
      pagamento: f.pagamento, trocoCent: c.trocoCent, obs: f.obs.trim(), cupom: c.cupomDados ? S.cupom : '',
      itens: S.lines.map((l) => ({ id: l.id, qty: l.qty, sel: l.sel, obs: l.obs })),
      totalCent: c.totalCent, whatsappOptin: f.optin
    };
    // A mesma tentativa reaproveita a identificação: se a internet cair no meio, o pedido não duplica
    const assinatura = JSON.stringify(corpo);
    const envio = S.envio && S.envio.assinatura === assinatura ? S.envio : { assinatura, chave: U.uuid().slice(0, 60) };
    set({ envio, enviando: true, erroEnvio: '', offline: false });
    api('/api/public/stores/' + encodeURIComponent(L.slug) + '/orders',
      Object.assign({ idempotencyKey: envio.chave, cardToken: S.cardToken || undefined }, corpo))
      .then((r) => {
        const registro = { token: r.token, number: r.number, criadoEm: Date.now() };
        set({
          enviando: false, envio: null, sacola: false,
          sucesso: { number: r.number, token: r.token, agendado: Hours.agendamento(c.st), pagamento: r.pagamento || null },
          pedidos: [registro].concat(S.pedidos.filter((p) => p.token !== r.token)).slice(0, 5),
          cardToken: r.cardToken || S.cardToken,
          ultimo: S.lines, lines: [], cupom: '', cupomIn: '', cupomInfo: null,
          form: Object.assign({}, S.form, { obs: '', troco: '' })
        });
        carregarAcompanhamento();
        carregarMeuCartao();
        focar('[data-foco="sucesso"]');
      })
      .catch((e) => {
        if (!e.status || e.status >= 500) return set({ enviando: false, offline: true });
        if (e.dados.codigo === 'preco' || e.dados.codigo === 'indisponivel') {
          return recarregarConfig().then(() => set({ enviando: false, envio: null, erroEnvio: e.message }));
        }
        set({ enviando: false, erroEnvio: e.message });
        if (e.dados.campo) focar('[data-f="' + e.dados.campo + '"]');
      });
  }
  function recarregarConfig() {
    return api('/api/public/stores/' + encodeURIComponent(L.slug))
      .then((config) => { usarConfig(Object.assign(config, { api: API })); set({}); })
      .catch(() => {});
  }

  function aplicarCupom() {
    const codigo = S.cupomIn.trim().toUpperCase();
    if (!codigo || S.cupomCarregando) return;
    const subtotalCent = calcular().subtotalCent;
    if (PREVIA) {
      const cp = (L.cupons || {})[codigo];
      const erro = Pricing.erroCupom(cp, subtotalCent, statusLoja().n.iso);
      return set(erro ? { cupomErro: erro } : { cupom: codigo, cupomErro: '' });
    }
    set({ cupomCarregando: true, cupomErro: '' });
    api('/api/public/stores/' + encodeURIComponent(L.slug) + '/coupon', { codigo, subtotalCent })
      .then((info) => set({ cupom: codigo, cupomInfo: info, cupomCarregando: false }))
      .catch((e) => set({ cupomCarregando: false, cupomErro: e.status && e.status < 500 ? e.message : 'Não foi possível conferir o cupom agora.' }));
  }

  // ---------------------------------------------------------------- acompanhamento e cartão
  function carregarAcompanhamento() {
    const ult = S.pedidos[0];
    if (PREVIA || !ult || Date.now() - ult.criadoEm > 36 * 3600e3) return;
    api('/api/public/orders/' + encodeURIComponent(ult.token))
      .then((p) => set({ ativo: FINAIS.includes(p.status) ? null : { token: ult.token, number: p.number, status: p.status, type: p.type } }))
      .catch(() => {});
  }
  function carregarMeuCartao() {
    if (PREVIA || !S.cardToken) return;
    api('/api/public/cards/' + encodeURIComponent(S.cardToken))
      .then((c) => set({ meuCartao: c.enabled && c.store.slug === L.slug ? c : null }))
      .catch(() => {});
  }
  function carregarPedido() {
    const token = S.token;
    api('/api/public/orders/' + encodeURIComponent(token))
      .then((p) => { if (S.token === token) set({ pedido: p, pedidoErro: '' }); })
      .catch((e) => { if (S.token === token) set({ pedidoErro: e.status === 404 ? 'Pedido não encontrado.' : 'Sem conexão com a loja. Vamos tentar de novo.' }); });
  }
  function carregarCartao() {
    const token = S.token;
    api('/api/public/cards/' + encodeURIComponent(token))
      .then((c) => { if (S.token === token) set({ cartao: c, cartaoErro: '' }); })
      .catch((e) => { if (S.token === token) set({ cartaoErro: e.status === 404 ? 'Cartão não encontrado.' : 'Sem conexão com a loja. Tente de novo.' }); });
  }
  function baixarCartao() {
    const c = S.cartao;
    if (!c || S.gerando) return;
    set({ gerando: true });
    window.StampCard.desenhar({
      loja: L, logo: urlImagem(L.logo), cliente: c.name, saldo: c.balance, selos: c.cardSize, premios: c.prizes
    }).then((blob) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'cartao-fidelidade-' + L.slug + '.png';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      set({ gerando: false });
    }).catch(() => { set({ gerando: false }); flash('Não foi possível gerar a imagem.'); });
  }

  // ---------------------------------------------------------------- navegação (?pedido= e ?cartao=)
  function lerEndereco() {
    const q = new URLSearchParams(location.search);
    const pedido = q.get('pedido'), cartao = q.get('cartao');
    if (pedido) {
      Object.assign(S, { tela: 'pedido', token: pedido, pedido: null, pedidoErro: '', confirmando: false, sucesso: null, sacola: false, detalhe: null });
      carregarPedido();
    } else if (cartao) {
      Object.assign(S, { tela: 'cartao', token: cartao, cartao: null, cartaoErro: '', sucesso: null, sacola: false, detalhe: null });
      carregarCartao();
    } else {
      Object.assign(S, { tela: 'menu', token: '' });
      carregarAcompanhamento();
      carregarMeuCartao();
    }
    set({});
  }
  function irPara(parametros) {
    history.pushState(null, '', parametros ? '?' + parametros : location.pathname);
    lerEndereco();
    window.scrollTo(0, 0);
  }

  let focoPendente = '', voltarFoco = '';
  const focar = (seletor) => { focoPendente = seletor; };

  // ---------------------------------------------------------------- ícones
  const svg = (d, t, extra) => '<svg width="' + (t || 18) + '" height="' + (t || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (extra || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>';
  const I = {
    mais: (t) => svg('M12 5v14M5 12h14', t, 2.4),
    menos: (t) => svg('M5 12h14', t, 2.4),
    x: () => svg('M6 6l12 12M18 6 6 18', 18, 2.2),
    certo: (t) => svg('M5 12.5 10 17 19 7', t || 16, 2.8),
    erro: () => svg('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 8v5M12 16h.01', 15, 2.2),
    relogio: (t) => svg('M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2', t || 16),
    local: () => svg('M12 21s-7-6.2-7-12a7 7 0 1 1 14 0c0 5.8-7 12-7 12zM12 11.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z', 13),
    busca: () => svg('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-3.5-3.5', 18),
    repetir: () => svg('M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2'),
    lixo: () => svg('M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', 17),
    voltar: () => svg('M19 12H5M11 6l-6 6 6 6', 18, 2.2),
    cartao: () => svg('M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM8 12h.01M12 12h.01M16 12h.01'),
    zap: (t) => '<svg width="' + (t || 20) + '" height="' + (t || 20) + '" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z"/></svg>'
  };

  // ---------------------------------------------------------------- peças
  const foto = (src, nome) => (src
    ? '<img src="' + esc(urlImagem(src)) + '" alt="" loading="lazy">'
    : '<span class="sem-foto" aria-hidden="true">' + esc(U.iniciais(nome)) + '</span>');
  const erroLinha = (texto) => '<p class="erro" role="alert">' + I.erro() + '<span>' + esc(texto) + '</span></p>';

  function cabecalho() {
    return '<header class="topo">' +
      '<div class="logo">' + (L.logo ? '<img src="' + esc(urlImagem(L.logo)) + '" alt="Logo ' + esc(L.nome) + '">' : '<span>' + esc(U.iniciais(L.nome)) + '</span>') + '</div>' +
      '<div class="topo-texto"><h1>' + esc(L.nome) + '</h1>' +
      (L.endereco ? '<p class="endereco">' + I.local() + '<span>' + esc(L.endereco) + '</span></p>' : '') + '</div>' +
      (L.whatsapp ? '<a class="fale" href="' + esc(waLink('Olá! Vim pelo cardápio da ' + L.nome + '.')) + '" target="_blank" rel="noopener">' +
        '<span class="redondo">' + I.zap() + '</span><small>Fale conosco</small></a>' : '') +
      '</header>';
  }

  function textoStatus(st) {
    if (st.aberto) return st.atual ? (st.atual.ini === st.atual.fim ? '24 horas' : Hours.hora(st.atual.ini) + ' às ' + Hours.hora(st.atual.fim)) : 'Agora';
    const p = st.prox;
    if (!p) return 'Sem previsão';
    if (p.off === 0) return 'Abre às ' + Hours.hora(p.ini);
    if (p.off === 1) return 'Abre amanhã, ' + Hours.hora(p.ini);
    return 'Abre ' + Hours.DIAS[p.dia] + ', ' + Hours.hora(p.ini);
  }

  function resumoLoja(st) {
    const tipos = Pricing.tiposPermitidos(L);
    const cel = (a, b) => '<div><strong>' + a + '</strong><small>' + esc(b) + '</small></div>';
    const cels = [cel('<i class="ponto ' + (st.aberto ? 'aberto' : 'fechado') + '"></i>' + (st.aberto ? 'Aberto' : 'Fechado'), textoStatus(st))];
    if (tipos.entrega && L.tempoEntrega) cels.push(cel(esc(L.tempoEntrega), 'Entrega'));
    if (tipos.retirada && L.tempoRetirada) cels.push(cel(esc(L.tempoRetirada), 'Retirada'));
    if (tipos.entrega) cels.push(cel(L.taxaEntrega ? brl(U.centavos(L.taxaEntrega)) : 'Grátis', 'Taxa'));
    return '<div class="resumo-loja">' + cels.join('') + '</div>';
  }

  function banner() {
    const b = L.banner || {};
    const estilo = Theme.normalizar(L).estilo.banner;
    if (L.mostrarBanner === false || (estilo === 'imagem' ? !b.imagem : !b.titulo)) return '';
    return '<div class="banner' + (b.imagem ? '' : ' sem-imagem') + '">' +
      (b.imagem ? '<img src="' + esc(urlImagem(b.imagem)) + '" alt="' + esc(estilo === 'imagem' ? b.titulo || '' : '') + '">' : '') +
      (estilo === 'imagem' ? '' : '<div class="banner-texto"><h2>' + esc(b.titulo) + '</h2><p>' + esc(b.subtitulo || '') + '</p></div>') +
      '</div>';
  }

  const ROTULOS = { novo: 'Recebido pela loja', preparo: 'Em preparo', pronto: 'Pronto', rota: 'Saiu para entrega' };
  function avisosDoCliente() {
    let h = '';
    if (S.ativo) {
      h += '<button class="faixa destaque" data-a="verPedido" data-v="' + esc(S.ativo.token) + '">' + I.relogio(20) +
        '<span><strong>Acompanhar pedido ' + U.numeroPedido(S.ativo.number) + '</strong><small>' + esc(ROTULOS[S.ativo.status] || '') + '</small></span><b>Ver</b></button>';
    }
    if (S.meuCartao) {
      const n = S.meuCartao.balance;
      h += '<button class="faixa" data-a="verCartao">' + I.cartao() +
        '<span><strong>Meu cartão fidelidade</strong><small>' + n + (n === 1 ? ' selo' : ' selos') + (S.meuCartao.prizes.some((p) => p.available) ? ' · prêmio disponível!' : '') + '</small></span><b>Ver</b></button>';
    }
    const ult = S.ultimo.filter(linhaValida);
    if (ult.length) {
      h += '<div class="faixa">' + I.repetir() +
        '<span><strong>Repetir seu último pedido</strong><small>' + esc(ult.map((l) => l.qty + 'x ' + IDX.get(l.id).nome).join(', ')) + '</small></span>' +
        '<button class="btn-mini" data-a="repetir">Adicionar</button></div>';
    }
    return h;
  }

  const qtyDe = (id) => S.lines.filter((l) => l.id === id).reduce((a, l) => a + l.qty, 0);
  const botaoAdd = (p) => '<button class="btn-add" data-a="add" data-v="' + esc(p.id) + '" aria-label="Adicionar ' + esc(p.nome) + '">' + I.mais(17) + '</button>';
  const esgotado = '<span class="selo-esgotado">Esgotado</span>';

  function cartaoCombo(p) {
    const cheio = Pricing.comboPrecoCheio(p, IDX), preco = U.centavos(p.preco), disp = Pricing.disponivel(p, IDX);
    const economia = disp && cheio > preco;
    return '<article class="combo" data-k="c-' + esc(p.id) + '">' +
      '<button class="abrir" data-a="open" data-v="' + esc(p.id) + '"><span class="foto">' + foto(p.imagem, p.nome) +
      (economia ? '<em>Economize ' + brl(cheio - preco) + '</em>' : '') + '</span>' +
      '<span class="nome">' + esc(p.nome) + '</span><span class="desc">' + esc(Pricing.comboInclui(p, IDX)) + '</span></button>' +
      '<div class="rodape">' + (economia ? '<s>' + brl(cheio) + '</s>' : '') + '<strong>' + brl(preco) + '</strong>' +
      (disp ? '<button class="btn-principal" data-a="add" data-v="' + esc(p.id) + '">Adicionar</button>' : esgotado) +
      '</div></article>';
  }

  function itemProduto(p, layout) {
    const disp = Pricing.disponivel(p, IDX), qty = qtyDe(p.id), preco = brl(U.centavos(p.preco));
    let controle = '';
    if (disp && qty === 0) controle = botaoAdd(p);
    else if (disp) {
      controle = '<div class="passo"><button data-a="dec" data-v="' + esc(p.id) + '" aria-label="Menos ' + esc(p.nome) + '">' + I.menos(15) + '</button>' +
        '<span>' + qty + '</span><button data-a="inc" data-v="' + esc(p.id) + '" aria-label="Mais ' + esc(p.nome) + '">' + I.mais(15) + '</button></div>';
    }
    return '<article class="item' + (disp ? '' : ' indisponivel') + '" data-k="' + layout + '-' + esc(p.id) + '">' +
      '<button class="abrir" data-a="open" data-v="' + esc(p.id) + '">' +
      '<span class="foto">' + foto(p.imagem, p.nome) + '</span>' +
      '<span class="texto"><span class="nome">' + esc(p.nome) + '</span><span class="desc">' + esc(p.descricao || '') + '</span>' +
      '<span class="preco">' + (disp ? preco : esgotado) + '</span></span></button>' + controle + '</article>';
  }

  // ---------------------------------------------------------------- cardápio
  function telaMenu(c) {
    const st = c.st;
    const q = S.q.trim().toLowerCase();
    const combina = (p) => !q || (p.nome + ' ' + (p.descricao || '') + ' ' + (Pricing.ehCombo(p) ? Pricing.comboInclui(p, IDX) : '')).toLowerCase().indexOf(q) >= 0;
    const naCat = (p) => S.cat === 'Todos' || p.categoria === S.cat;
    const combos = L.produtos.filter((p) => Pricing.ehCombo(p) && naCat(p) && combina(p));
    const lista = L.produtos.filter((p) => !Pricing.ehCombo(p) && naCat(p) && combina(p));
    const destaques = L.produtos.filter((p) => p.destaque && !Pricing.ehCombo(p) && Pricing.disponivel(p, IDX));
    const layout = L.layout === 'grade' || L.layout === 'vitrine' ? L.layout : 'lista';

    let h = '';
    if (!st.aberto) h += '<div class="aviso-fechado">' + I.relogio() + '<span>Estamos fechados agora, mas você pode deixar seu pedido para quando abrirmos.</span></div>';
    h += cabecalho() + resumoLoja(st) + banner() + avisosDoCliente();
    h += '<div class="busca">' + I.busca() + '<input type="search" data-f="q" enterkeyhint="search" value="' + esc(S.q) + '" placeholder="Buscar no cardápio" aria-label="Buscar no cardápio"></div>';
    h += '<nav class="categorias" aria-label="Categorias">' + categorias().map((nome) =>
      '<button data-a="cat" data-v="' + esc(nome) + '" aria-pressed="' + (nome === S.cat) + '">' + esc(nome) + '</button>').join('') + '</nav>';

    if (destaques.length && S.cat === 'Todos' && !q) {
      h += '<h2 class="titulo">Destaques</h2><div class="destaques">' + destaques.map((p) =>
        '<article class="destaque-card" data-k="d-' + esc(p.id) + '"><button class="abrir" data-a="open" data-v="' + esc(p.id) + '"><span class="foto">' + foto(p.imagem, p.nome) + '</span><span class="nome">' + esc(p.nome) + '</span></button>' +
        '<div class="rodape"><strong>' + brl(U.centavos(p.preco)) + '</strong>' + botaoAdd(p) + '</div></article>').join('') + '</div>';
    }
    if (combos.length) {
      h += '<h2 class="titulo">' + esc(combos[0].categoria || 'Combos') + '</h2><div class="combos">' + combos.map(cartaoCombo).join('') + '</div>';
    }
    if (lista.length) {
      h += '<h2 class="titulo">' + esc(q ? 'Resultados' : S.cat === 'Todos' ? 'Cardápio' : S.cat) + '</h2>' +
        '<div class="produtos ' + layout + '">' + lista.map((p) => itemProduto(p, layout)).join('') + '</div>';
    } else if (!combos.length) {
      h += '<div class="vazio">' + I.busca() + '<strong>Nenhum item encontrado</strong><span>Tente outra palavra ou categoria.</span></div>';
    }
    const insta = String(L.instagram || '').replace(/^@/, '').trim();
    if (insta) h += '<a class="insta" href="https://instagram.com/' + esc(encodeURIComponent(insta)) + '" target="_blank" rel="noopener">@' + esc(insta) + '</a>';
    return h;
  }

  function folha(chave, rotulo, fecha, conteudo) {
    return '<div class="veu" data-k="veu-' + chave + '" data-a="' + fecha + '"></div>' +
      '<div class="folha" data-k="folha-' + chave + '" role="dialog" aria-modal="true" aria-label="' + esc(rotulo) + '">' + conteudo + '</div>';
  }

  function detalhe(p) {
    const falta = Pricing.faltando(L, p, S.sel), disp = Pricing.disponivel(p, IDX), ok = !falta.length && disp;
    const combo = Pricing.ehCombo(p);
    const descricao = combo ? (p.descricao ? p.descricao + ' ' : '') + 'Inclui: ' + Pricing.comboInclui(p, IDX) + '.' : p.descricao || '';
    let h = '<div class="det-foto">' + foto(p.imagem, p.nome) +
      '<button class="fechar" data-a="fecharDetalhe" data-foco="detalhe" aria-label="Fechar">' + I.x() + '</button></div>' +
      '<div class="det-info"><small>' + esc(p.categoria || '') + '</small><h2>' + esc(p.nome) + '</h2><p>' + esc(descricao) + '</p><strong>' + brl(U.centavos(p.preco)) + '</strong></div>';

    const grupos = Pricing.gruposDe(L, p);
    if (grupos.length) {
      h += '<h3 class="titulo">Monte do seu jeito</h3>' + grupos.map((gid) => {
        const g = L.grupos[gid], atual = S.sel[gid] || [], pendente = falta.indexOf(gid) >= 0, lim = Pricing.limites(g);
        return '<fieldset class="grupo' + (pendente ? ' pendente' : '') + '" id="grupo-' + esc(gid) + '"><legend>' + esc(g.titulo) + '</legend>' +
          '<div class="grupo-info"><small>' + (pendente ? (lim.min > 1 ? 'Escolha pelo menos ' + lim.min + ' opções' : 'Escolha uma opção para continuar') : Pricing.textoLimite(g)) + '</small>' +
          (lim.min > 0 ? '<em>Obrigatório</em>' : '') + '</div><div class="opcoes">' +
          (g.opcoes || []).map((o, i) => {
            const marcado = atual.indexOf(o.nome) >= 0;
            return '<button type="button" class="chip" data-a="opt" data-v="' + esc(gid) + '" data-o="' + i + '" aria-pressed="' + marcado + '">' +
              (marcado ? I.certo(14) : '') + '<span>' + esc(o.nome) + '</span>' + (o.preco ? '<b>+ ' + brl(U.centavos(o.preco)) + '</b>' : '') + '</button>';
          }).join('') + '</div></fieldset>';
      }).join('');
    }
    h += '<label class="campo"><span>Alguma observação?</span><textarea data-f="detObs" rows="2" maxlength="' + Pricing.MAX_OBS + '" placeholder="Ex.: pão sem gergelim, molho à parte">' + esc(S.detObs) + '</textarea></label>';
    h += '<div class="folha-rodape linha"><div class="passo grande"><button data-a="detDec" aria-label="Menos">' + I.menos() + '</button><span>' + S.detQty + '</span><button data-a="detInc" aria-label="Mais">' + I.mais() + '</button></div>' +
      '<button class="btn-principal cheio" data-a="detAdd" aria-disabled="' + !ok + '"' + (disp ? '' : ' disabled') + '>' +
      (disp ? 'Adicionar · ' + brl(Pricing.precoUnitario(L, p, S.sel) * S.detQty) : 'Esgotado') + '</button></div>';
    return h;
  }

  function sacola(c, lateral) {
    const f = S.form, tipos = Pricing.tiposPermitidos(L);
    let h = '<div class="sacola-topo"><h2>Sua sacola</h2>' +
      (lateral ? '' : '<button class="fechar" data-a="fecharSacola" data-foco="sacola" aria-label="Fechar">' + I.x() + '</button>') + '</div>';
    if (!c.quantidade) {
      return h + '<div class="vazio"><strong>Sua sacola está vazia</strong><span>Escolha os itens no cardápio.</span></div>';
    }
    h += c.itens.map((i, n) => {
      const linha = S.lines[n], k = esc(linha.key), p = IDX.get(i.id);
      return '<div class="linha-sacola" data-k="it-' + k + '"><span class="foto">' + foto(p.imagem, p.nome) + '</span><div>' +
        '<div class="cab"><strong>' + esc(i.nome) + '</strong><button class="icone" data-a="lineDel" data-v="' + k + '" aria-label="Remover ' + esc(i.nome) + '">' + I.lixo() + '</button></div>' +
        (i.detalhes.length ? '<small>' + esc(i.detalhes.join(' · ')) + '</small>' : '') +
        (i.obs ? '<small>Obs: ' + esc(i.obs) + '</small>' : '') +
        '<div class="cab"><b>' + brl(i.totalCent) + '</b><div class="passo contorno"><button data-a="lineDec" data-v="' + k + '" aria-label="Menos">' + I.menos(14) + '</button><span>' + i.qty + '</span>' +
        '<button data-a="lineInc" data-v="' + k + '" aria-label="Mais">' + I.mais(14) + '</button></div></div></div></div>';
    }).join('');

    if (tipos.entrega && tipos.retirada) {
      h += '<h3>Como quer receber?</h3><div class="alternar">' +
        '<button data-a="tipo" data-v="entrega" aria-pressed="' + c.entrega + '">Entrega</button>' +
        '<button data-a="tipo" data-v="retirada" aria-pressed="' + !c.entrega + '">Retirar no local</button></div>';
    } else h += '<h3>' + (tipos.entrega ? 'Entrega' : 'Retirada no local') + '</h3>';
    if (!c.entrega) {
      h += '<div class="caixa"><strong>Retirar em ' + esc(L.nome) + '</strong><small>' + esc(L.endereco) + '</small>' +
        (L.tempoRetirada ? '<small>Pronto em ' + esc(L.tempoRetirada) + '</small>' : '') + '</div>';
    }

    h += '<h3>Seus dados</h3>' +
      '<input class="entrada" data-f="nome" value="' + esc(f.nome) + '" maxlength="80" autocomplete="name" placeholder="Seu nome" aria-label="Seu nome">' +
      '<input class="entrada" data-f="telefone" value="' + esc(f.telefone) + '" type="tel" inputmode="tel" autocomplete="tel-national" placeholder="WhatsApp com DDD" aria-label="WhatsApp com DDD">';
    if (c.entrega) h += '<textarea class="entrada" data-f="endereco" rows="2" maxlength="300" autocomplete="street-address" placeholder="Endereço completo (rua, número, bairro, complemento)" aria-label="Endereço de entrega">' + esc(f.endereco) + '</textarea>';
    h += '<label class="marcar"><input type="checkbox" data-f="optin"' + (f.optin ? ' checked' : '') + '><span>Quero receber as atualizações deste pedido pelo WhatsApp</span></label>';

    h += '<h3>Pagamento</h3><div class="opcoes">' + L.pagamentos.map((nome) =>
      '<button class="chip" data-a="pag" data-v="' + esc(nome) + '" aria-pressed="' + (nome === f.pagamento) + '">' + esc(nome) + '</button>').join('') + '</div>';
    if (f.pagamento === 'Pix' && L.pix && L.pix.online && !PREVIA) h += '<p class="suave">Depois de enviar o pedido, mostramos o QR Code do Pix. A loja começa a preparar quando o pagamento chegar.</p>';
    if (c.dinheiro) {
      h += '<input class="entrada" data-f="troco" inputmode="numeric" value="' + esc(f.troco) + '" placeholder="Troco para quanto?" aria-label="Troco para quanto">';
      if (c.trocoErro) h += erroLinha(c.trocoErro);
    }
    h += '<textarea class="entrada" data-f="obs" rows="2" maxlength="300" placeholder="Observações do pedido (opcional)" aria-label="Observações do pedido">' + esc(f.obs) + '</textarea>';

    if (L.temCupons || Object.keys(L.cupons || {}).length) {
      h += '<h3>Cupom de desconto</h3>';
      if (!S.cupom) {
        h += '<div class="cupom"><input data-f="cupomIn" value="' + esc(S.cupomIn) + '" maxlength="30" autocapitalize="characters" enterkeyhint="done" placeholder="Digite o código" aria-label="Código do cupom">' +
          '<button class="btn-mini" data-a="aplicarCupom">' + (S.cupomCarregando ? 'Conferindo…' : 'Aplicar') + '</button></div>';
        if (S.cupomErro) h += erroLinha(S.cupomErro);
      } else {
        h += '<div class="cupom aplicado"><div><strong>' + esc(S.cupom) + '</strong>' +
          (c.cupomDados ? '<small class="ok">Desconto de ' + brl(c.descontoCent) + ' aplicado</small>' : '<small class="ruim">' + esc(c.cupomAviso) + '</small>') +
          '</div><button class="btn-texto" data-a="removerCupom">Remover</button></div>';
      }
    }

    h += '<dl class="totais"><div><dt>Subtotal</dt><dd>' + brl(c.subtotalCent) + '</dd></div>' +
      (c.entrega ? '<div><dt>Taxa de entrega</dt><dd>' + (c.taxaCent ? brl(c.taxaCent) : 'Grátis') + '</dd></div>' : '') +
      (c.descontoCent ? '<div class="ok"><dt>Desconto</dt><dd>- ' + brl(c.descontoCent) + '</dd></div>' : '') +
      '<div class="total"><dt>Total</dt><dd>' + brl(c.totalCent) + '</dd></div></dl>';

    const rotulo = S.enviando ? 'Enviando…' : c.st.aberto ? 'Fazer pedido' : c.st.prox ? 'Agendar para ' + Hours.quando(c.st.prox) : 'Agendar pedido';
    h += '<div class="folha-rodape">';
    if (S.erroEnvio) h += erroLinha(S.erroEnvio);
    if (S.offline) {
      h += '<div class="caixa alerta" role="alert"><strong>Não conseguimos falar com o sistema da loja.</strong>' +
        '<small>Confira sua internet e tente de novo, ou envie o pedido direto pelo WhatsApp.</small>' +
        (L.whatsapp ? '<a class="btn-zap" data-a="enviarZap" href="' + esc(waLink(mensagemPedido(c))) + '" target="_blank" rel="noopener">' + I.zap() + 'Enviar pelo WhatsApp</a>' : '') + '</div>';
    }
    if (c.dica) h += '<p class="dica">' + esc(c.dica) + '</p>';
    h += '<button class="btn-principal cheio" data-a="enviar"' + (c.pode && !S.enviando ? '' : ' disabled') + '>' + esc(rotulo) + '</button></div>';
    return h;
  }

  function telaSucesso() {
    const s = S.sucesso;
    return '<div class="sucesso" role="dialog" aria-modal="true" aria-label="Pedido recebido" data-k="sucesso">' +
      '<span class="redondo grande">' + I.certo(44) + '</span>' +
      '<h2>' + (s.agendado ? 'Pedido agendado!' : 'Pedido recebido!') + '</h2>' +
      '<p class="numero">' + U.numeroPedido(s.number) + '</p>' +
      '<p>' + (s.agendado ? 'A ' + esc(L.nome) + ' recebeu seu pedido para ' + esc(s.agendado) + '.' : 'A ' + esc(L.nome) + ' já recebeu seu pedido.') + '</p>' +
      (s.pagamento && s.pagamento.status === 'aguardando' ? blocoPix(s.pagamento.valorCent, s.pagamento.copiaECola) : '') +
      (s.pagamento && s.pagamento.status === 'pago' ? '<div class="caixa pago"><strong>Pagamento confirmado</strong><small>A loja recebeu seu Pix. Já vamos cuidar do pedido.</small></div>' : '') +
      (S.meuCartao ? '<p class="suave">Você ganha selos no cartão fidelidade quando o pedido for entregue.</p>' : '') +
      '<button class="btn-principal cheio" data-a="verPedido" data-v="' + esc(s.token) + '" data-foco="sucesso">Acompanhar pedido</button>' +
      (S.meuCartao ? '<button class="btn-contorno" data-a="verCartao">Ver meu cartão fidelidade</button>' : '') +
      '<button class="btn-texto" data-a="voltarMenu">Voltar ao cardápio</button></div>';
  }

  // ---------------------------------------------------------------- acompanhamento
  function telaPedido() {
    let h = '<div class="subtela"><button class="btn-texto voltar" data-a="voltarMenu">' + I.voltar() + 'Cardápio</button>' + cabecalho();
    const p = S.pedido;
    if (!p) return h + '<div class="vazio">' + (S.pedidoErro ? '<strong>' + esc(S.pedidoErro) + '</strong>' : '<span>Carregando o pedido…</span>') + '</div></div>';
    const entrega = p.type === 'entrega';
    const etapas = entrega
      ? [['novo', 'Recebido'], ['preparo', 'Em preparo'], ['pronto', 'Pronto'], ['rota', 'Saiu para entrega'], ['finalizado', 'Entregue']]
      : [['novo', 'Recebido'], ['preparo', 'Em preparo'], ['pronto', 'Pronto para retirada'], ['finalizado', 'Retirado']];
    const atual = etapas.findIndex((e) => e[0] === p.status);
    h += '<h2 class="titulo">Pedido ' + U.numeroPedido(p.number) + '</h2>';
    if (p.status === 'cancelado') h += '<div class="caixa alerta"><strong>Pedido cancelado</strong><small>Se tiver alguma dúvida, fale com a loja.</small></div>';
    else if (p.status === 'finalizado' && p.outcome === 'nao_entregue') h += '<div class="caixa alerta"><strong>' + (entrega ? 'Pedido não entregue' : 'Pedido não retirado') + '</strong><small>Fale com a loja para entender o que houve.</small></div>';
    else {
      h += '<ol class="etapas">' + etapas.map((e, i) =>
        '<li class="' + (i < atual || p.status === 'finalizado' ? 'feita' : i === atual ? 'atual' : '') + '"' + (i === atual ? ' aria-current="step"' : '') + '><i>' + (i < atual || p.status === 'finalizado' ? I.certo(14) : '') + '</i><span>' + e[1] + '</span></li>').join('') + '</ol>';
    }
    if (!FINAIS.includes(p.status)) {
      if (p.etaAt) {
        const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: L.fuso || 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(p.etaAt);
        h += '<div class="caixa"><strong>Previsão: por volta das ' + hora + '</strong><small>' + (entrega ? 'Entrega' : 'Retirada') + '</small></div>';
      } else if (p.scheduledFor) h += '<div class="caixa"><strong>Agendado</strong><small>' + esc(p.scheduledFor) + '</small></div>';
    }
    if (S.pedidoErro) h += erroLinha(S.pedidoErro);
    if (p.payStatus === 'aguardando' && p.pix) h += blocoPix(p.pix.valorCent, p.pix.copiaECola);
    else if (p.payStatus === 'pago') h += '<div class="caixa pago"><strong>Pagamento confirmado</strong><small>A loja recebeu seu Pix.</small></div>';
    h += '<div class="caixa">' + p.items.map((i) =>
      '<div class="item-resumo"><span>' + i.qty + 'x ' + esc(i.nome) + (i.detalhes && i.detalhes.length ? '<small>' + esc(i.detalhes.join(' · ')) + '</small>' : '') + (i.obs ? '<small>Obs: ' + esc(i.obs) + '</small>' : '') + '</span><b>' + brl(i.totalCent) + '</b></div>').join('') + '</div>';
    h += '<dl class="totais"><div><dt>Subtotal</dt><dd>' + brl(p.subtotalCent) + '</dd></div>' +
      (p.feeCent ? '<div><dt>Taxa de entrega</dt><dd>' + brl(p.feeCent) + '</dd></div>' : '') +
      (p.discountCent ? '<div class="ok"><dt>Desconto</dt><dd>- ' + brl(p.discountCent) + '</dd></div>' : '') +
      '<div class="total"><dt>Total</dt><dd>' + brl(p.totalCent) + '</dd></div><div><dt>Pagamento</dt><dd>' + esc(p.payment) + '</dd></div></dl>';
    if (L.whatsapp) h += '<a class="btn-zap" href="' + esc(waLink('Olá! É sobre o meu pedido ' + U.numeroPedido(p.number) + '.')) + '" target="_blank" rel="noopener">' + I.zap() + 'Falar com a loja</a>';
    if (S.meuCartao) h += '<button class="btn-contorno" data-a="verCartao">Ver meu cartão fidelidade</button>';
    if (p.canCancel) {
      h += S.confirmando
        ? '<div class="caixa alerta"><strong>Cancelar este pedido?</strong><div class="linha"><button class="btn-contorno" data-a="naoCancelar">Não</button><button class="btn-perigo" data-a="cancelarSim">Sim, cancelar</button></div></div>'
        : '<button class="btn-texto perigo" data-a="cancelar">Cancelar pedido</button>';
    }
    return h + '</div>';
  }

  // ---------------------------------------------------------------- cartão fidelidade
  function telaCartao() {
    let h = '<div class="subtela"><button class="btn-texto voltar" data-a="voltarMenu">' + I.voltar() + 'Cardápio</button>' + cabecalho();
    const c = S.cartao;
    if (!c) return h + '<div class="vazio">' + (S.cartaoErro ? '<strong>' + esc(S.cartaoErro) + '</strong>' : '<span>Carregando o cartão…</span>') + '</div></div>';
    if (c.store.slug !== L.slug) return h + '<div class="vazio"><strong>Este cartão é de outra loja.</strong></div></div>';
    if (!c.enabled) h += '<div class="caixa alerta"><strong>O cartão fidelidade está pausado.</strong><small>Seus selos continuam guardados.</small></div>';
    h += '<h2 class="titulo">Cartão de ' + esc(c.name) + '</h2><div class="cartao-selos"><p><strong>' + c.balance + '</strong> ' + (c.balance === 1 ? 'selo' : 'selos') + '</p>' +
      '<div class="selos" role="img" aria-label="' + c.balance + ' de ' + c.cardSize + ' selos">' +
      Array.from({ length: c.cardSize }, (_, i) => {
        const premio = c.prizes.some((p) => p.stamps === i + 1);
        return '<span class="' + (i < c.balance ? 'cheio' : '') + (premio ? ' premio' : '') + '">' + (i < c.balance ? I.certo(18) : i + 1) + '</span>';
      }).join('') + '</div>' +
      (c.balance > c.cardSize ? '<small>+ ' + (c.balance - c.cardSize) + ' selos além do cartão (continuam valendo)</small>' : '') + '</div>';
    h += '<div class="caixa">' + (c.prizes.length ? c.prizes.map((p) =>
      '<div class="item-resumo"><span>' + esc(p.name) + '<small>' + p.stamps + ' selos</small></span><b class="' + (p.available ? 'ok' : '') + '">' + (p.available ? 'Disponível!' : 'Faltam ' + (p.stamps - c.balance)) + '</b></div>').join('') : '<small>Nenhum prêmio cadastrado.</small>') + '</div>';
    h += '<p class="suave">Para resgatar, fale com a loja e informe seu telefone. A loja confirma o resgate no sistema.</p>';
    // Google Wallet: só onde o app existe (no iPhone ele só está disponível nos EUA; lá fica a imagem do cartão)
    const wallet = !PREVIA && c.wallet && c.wallet.disponivel && !IOS;
    if (wallet) {
      h += c.wallet.botaoOficial
        ? '<button class="btn-wallet-oficial" data-a="adicionarWallet"' + (S.walletOcupado ? ' disabled' : '') + ' aria-label="Adicionar ao Google Wallet"><img src="' + esc(API + '/static/vendor/google-wallet-button.svg') + '" alt="Adicionar ao Google Wallet"></button>'
        : '<button class="btn-principal cheio" data-a="adicionarWallet"' + (S.walletOcupado ? ' disabled' : '') + '>' + (S.walletOcupado ? 'Abrindo o Google Wallet…' : 'Salvar no Google Wallet') + '</button>';
      h += '<p class="suave">Fica no seu celular e os selos atualizam sozinhos.</p>';
    }
    h += '<button class="' + (wallet ? 'btn-contorno cheio' : 'btn-principal cheio') + '" data-a="baixarCartao">' + (S.gerando ? 'Gerando…' : 'Baixar imagem do cartão') + '</button>';
    if (c.history.length) {
      h += '<h3>Histórico</h3><div class="caixa">' + c.history.map((x) =>
        '<div class="item-resumo"><span>' + esc(x.description) + '<small>' + new Date(x.createdAt).toLocaleDateString('pt-BR') + '</small></span><b>' + (x.delta > 0 ? '+' : '') + x.delta + '</b></div>').join('') + '</div>';
    }
    return h + '</div>';
  }

  // ---------------------------------------------------------------- montagem
  function render() {
    if (!L) return;
    let h = '';
    let modal = false;
    if (S.tela === 'pedido') h = '<main class="pagina estreita" data-k="p-pedido">' + telaPedido() + '</main>';
    else if (S.tela === 'cartao') h = '<main class="pagina estreita" data-k="p-cartao">' + telaCartao() + '</main>';
    else {
      const c = calcular();
      const p = S.detalhe && IDX.get(S.detalhe);
      const largo = desktop.matches;
      h = '<div class="pagina' + (largo ? ' duas-colunas' : '') + '" data-k="p-menu"><main class="menu">' + telaMenu(c) + '</main>' +
        (largo ? '<aside class="lateral" aria-label="Sacola">' + sacola(c, true) + '</aside>' : '') + '</div>';
      if (!largo && c.quantidade && !S.sacola && !p && !S.sucesso) {
        h += '<div class="barra" data-k="barra"><button data-a="abrirSacola"><span>Ver sacola</span><small>' + c.quantidade + (c.quantidade === 1 ? ' item' : ' itens') + '</small><b>' + brl(c.subtotalCent) + '</b></button></div>';
      }
      if (p) { h += folha('det-' + esc(p.id), p.nome, 'fecharDetalhe', detalhe(p)); modal = true; }
      if (!largo && S.sacola) { h += folha('sacola', 'Sacola', 'fecharSacola', sacola(c, false)); modal = true; }
      if (S.sucesso) { h += telaSucesso(); modal = true; }
    }
    document.body.classList.toggle('travado', modal);
    window.Dom.patch(root, h);
    if (focoPendente) {
      const el = root.querySelector(focoPendente);
      if (el) { el.focus(); focoPendente = ''; }
    }
  }

  // ---------------------------------------------------------------- eventos
  function abrirDetalhe(id) {
    const p = IDX.get(id);
    if (!p) return;
    const sel = {};
    Pricing.gruposDe(L, p).forEach((gid) => { const g = L.grupos[gid]; sel[gid] = g.tipo === 'unico' && g.padrao ? [g.padrao] : []; });
    voltarFoco = '[data-a="open"][data-v="' + CSS.escape(id) + '"]';
    focar('[data-foco="detalhe"]');
    set({ detalhe: id, sel, detQty: 1, detObs: '' });
  }
  function fecharModal() {
    if (voltarFoco) focar(voltarFoco);
    voltarFoco = '';
    set({ detalhe: null, sacola: false });
  }

  const acoes = {
    cat: (v) => set({ cat: v }),
    open: (v) => abrirDetalhe(v),
    add: (v) => {
      const p = IDX.get(v);
      if (!p) return;
      if (!Pricing.disponivel(p, IDX) || Pricing.gruposDe(L, p).length) return abrirDetalhe(v);
      addLinha(p.id, 1); flash(p.nome + ' adicionado');
    },
    inc: (v) => { const p = IDX.get(v); if (Pricing.gruposDe(L, p).length) abrirDetalhe(v); else addLinha(v, 1); },
    dec: (v) => { const ls = S.lines.filter((l) => l.id === v); if (ls.length) mudarLinha(ls[ls.length - 1].key, -1); },
    repetir: () => { S.ultimo.filter(linhaValida).forEach((l) => addLinha(l.id, l.qty, l.sel, l.obs)); flash('Itens adicionados à sacola'); },
    abrirSacola: () => { voltarFoco = '[data-a="abrirSacola"]'; focar('[data-foco="sacola"]'); set({ sacola: true }); },
    fecharSacola: fecharModal,
    fecharDetalhe: fecharModal,
    opt: (gid, el) => {
      const g = L.grupos[gid], o = g.opcoes[+el.getAttribute('data-o')], atual = S.sel[gid] || [], max = Pricing.limites(g).max;
      let novo;
      if (g.tipo === 'unico') novo = [o.nome];
      else if (atual.indexOf(o.nome) >= 0) novo = atual.filter((x) => x !== o.nome);
      else if (max && atual.length >= max) return flash('Máximo de ' + max + (max === 1 ? ' opção' : ' opções'));
      else novo = atual.concat(o.nome);
      set({ sel: Object.assign({}, S.sel, { [gid]: novo }) });
    },
    detInc: () => set({ detQty: Math.min(Pricing.MAX_QTD, S.detQty + 1) }),
    detDec: () => set({ detQty: Math.max(1, S.detQty - 1) }),
    detAdd: () => {
      const p = IDX.get(S.detalhe), falta = Pricing.faltando(L, p, S.sel);
      if (!Pricing.disponivel(p, IDX)) return;
      if (falta.length) {
        flash('Escolha: ' + L.grupos[falta[0]].titulo);
        const g = document.getElementById('grupo-' + falta[0]);
        if (g) g.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      const v = Pricing.validarSelecao(L, p, S.sel);
      if (v.erro) return flash(v.erro);
      addLinha(p.id, S.detQty, v.sel, S.detObs.trim());
      fecharModal();
      flash(p.nome + ' adicionado');
    },
    lineInc: (k) => mudarLinha(k, 1),
    lineDec: (k) => mudarLinha(k, -1),
    lineDel: (k) => { const l = S.lines.find((x) => x.key === k); if (l) mudarLinha(k, -l.qty); },
    tipo: (v) => setForm('tipo', v),
    pag: (v) => setForm('pagamento', v),
    aplicarCupom,
    removerCupom: () => set({ cupom: '', cupomIn: '', cupomInfo: null }),
    enviar: enviarPedido,
    enviarZap: (v, el) => {
      el.setAttribute('href', waLink(mensagemPedido(calcular())));
      setTimeout(() => set({ ultimo: S.lines, lines: [], sacola: false, offline: false, envio: null, cupom: '', cupomIn: '', cupomInfo: null }), 400);
    },
    verPedido: (v) => irPara('pedido=' + encodeURIComponent(v)),
    verCartao: () => irPara('cartao=' + encodeURIComponent(S.cardToken)),
    voltarMenu: () => { S.sucesso = null; irPara(''); },
    copiarPix,
    cancelar: () => set({ confirmando: true }),
    naoCancelar: () => set({ confirmando: false }),
    cancelarSim: () => {
      set({ confirmando: false });
      api('/api/public/orders/' + encodeURIComponent(S.token) + '/cancel', {})
        .then((p) => { set({ pedido: p }); flash('Pedido cancelado'); })
        .catch((e) => { flash(e.status && e.status < 500 ? e.message : 'Sem conexão. Tente de novo.'); carregarPedido(); });
    },
    baixarCartao,
    adicionarWallet: () => {
      if (S.walletOcupado) return;
      set({ walletOcupado: true });
      api('/api/public/cards/' + encodeURIComponent(S.token) + '/wallet', {})
        .then((r) => { set({ walletOcupado: false }); window.location.assign(r.url); })
        .catch((e) => { set({ walletOcupado: false }); flash(e.status && e.status < 500 ? e.message : (e.status === 503 ? e.message : 'Sem conexão. Tente de novo.')); });
    }
  };

  root.addEventListener('click', (e) => {
    const el = e.target.closest('[data-a]');
    if (!el || !root.contains(el) || el.disabled) return;
    const fn = acoes[el.getAttribute('data-a')];
    if (fn) fn(el.getAttribute('data-v'), el, e);
  });
  root.addEventListener('input', (e) => {
    const el = e.target, k = el.getAttribute('data-f');
    if (!k) return;
    let v = el.value;
    if (k === 'q') return set({ q: v });
    if (k === 'detObs') return set({ detObs: v });
    if (k === 'cupomIn') return set({ cupomIn: v, cupomErro: '' });
    if (k === 'optin') return setForm('optin', el.checked);
    if (k === 'troco' || k === 'telefone') {
      const m = k === 'troco' ? (centavosDe(v) ? brl(centavosDe(v)) : '') : U.fmtTelefone(v);
      if (m !== v && el.selectionStart === v.length) { el.value = m; v = m; }
    }
    setForm(k, v);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (S.detalhe || S.sacola)) return fecharModal();
    if (e.key !== 'Enter') return;
    const k = e.target.getAttribute && e.target.getAttribute('data-f');
    if (k === 'cupomIn') { e.preventDefault(); aplicarCupom(); }
    else if (k === 'q') e.target.blur();
  });

  // ---------------------------------------------------------------- início
  function iniciar(config) {
    API = String(config.api || '').replace(/\/+$/, '');
    CHAVE = 'cardapio-' + (config.slug || 'loja');
    carregar();
    usarConfig(config);
    window.addEventListener('popstate', lerEndereco);
    desktop.addEventListener('change', () => set({}));
    lerEndereco();
    // cópia publicada em outro endereço: busca a versão mais nova no servidor
    if (API) recarregarConfig();

    // mantém horário, status do pedido e cartão em dia
    setInterval(() => { if (!document.hidden) render(); }, 30000);
    setInterval(() => {
      if (document.hidden || PREVIA) return;
      if (S.tela === 'pedido' && (!S.pedido || !FINAIS.includes(S.pedido.status))) carregarPedido();
      else if (S.tela === 'menu' && S.ativo) carregarAcompanhamento();
      atualizarPagamento();
    }, 10000);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || PREVIA) return;
      if (S.tela === 'pedido') carregarPedido();
      else if (S.tela === 'cartao') carregarCartao();
      else { carregarAcompanhamento(); render(); }
    });
  }

  if (PREVIA) {
    let iniciado = false;
    window.addEventListener('message', (e) => {
      if (e.origin !== location.origin || !e.data || e.data.type !== 'preview-config') return;
      statusForcado = e.data.status || '';
      if (!iniciado) { iniciado = true; usarConfig(e.data.config); desktop.addEventListener('change', () => set({})); }
      else usarConfig(e.data.config);
      set({});
    });
    if (window.parent !== window) window.parent.postMessage({ type: 'preview-ready', tela: 'cardapio' }, location.origin);
  } else if (window.LOJA) {
    iniciar(window.LOJA);
  } else {
    root.innerHTML = '<p class="sem-js">Não encontrei a configuração da loja.</p>';
  }
})();
