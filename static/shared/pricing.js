// Cálculo do pedido. O cardápio usa para mostrar; o servidor usa para VALER.
// O preço que o navegador mostra nunca é confiado: o servidor recalcula tudo a partir da loja publicada.
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./util'));
  else root.Pricing = fabrica(root.Util);
})(typeof self !== 'undefined' ? self : this, function (U) {
  'use strict';

  var MAX_LINHAS = 50, MAX_QTD = 99, MAX_OBS = 200;
  var tem = function (o, k) { return Object.prototype.hasOwnProperty.call(o || {}, k); };

  function indice(loja) {
    var m = new Map();
    (loja.produtos || []).forEach(function (p) { m.set(p.id, p); });
    return m;
  }
  function ehCombo(p) { return p.tipo === 'combo'; }
  function comboItens(p, idx) { return (p.itens || []).filter(function (i) { return idx.has(i.id); }); }
  function comboPrecoCheio(p, idx) {
    return comboItens(p, idx).reduce(function (a, i) { return a + U.centavos(idx.get(i.id).preco) * (i.qtd || 1); }, 0);
  }
  function comboInclui(p, idx) {
    return comboItens(p, idx).map(function (i) { return (i.qtd > 1 ? i.qtd + 'x ' : '') + idx.get(i.id).nome; }).join(' + ');
  }
  // Esgotado (disponivel: false) ou combo com algum item esgotado/removido
  function disponivel(p, idx) {
    if (!p || p.disponivel === false) return false;
    return !ehCombo(p) || (p.itens || []).every(function (i) { return idx.has(i.id) && idx.get(i.id).disponivel !== false; });
  }
  function grupo(loja, gid) { return tem(loja.grupos, gid) ? loja.grupos[gid] : null; }
  function gruposDe(loja, p) { return (p.grupos || []).filter(function (gid) { return grupo(loja, gid); }); }
  // Mínimo e máximo de escolhas (máximo 0 = sem limite)
  function limites(g) {
    var min = g.min != null ? +g.min : (g.obrigatorio ? 1 : 0);
    if (g.obrigatorio && min < 1) min = 1;
    return { min: min, max: g.tipo === 'unico' ? 1 : (+g.max || 0) };
  }
  function textoLimite(g) {
    if (g.tipo === 'unico') return 'Escolha 1 opção';
    var l = limites(g);
    if (l.min && l.max) return l.min === l.max ? 'Escolha ' + l.min + (l.min === 1 ? ' opção' : ' opções') : 'Escolha de ' + l.min + ' a ' + l.max;
    if (l.max) return 'Escolha até ' + l.max;
    if (l.min) return 'Escolha pelo menos ' + l.min;
    return 'Escolha quantos quiser';
  }
  function estiloGrupo(g) { return g.estilo || (g.tipo === 'unico' ? 'escolha' : 'adicional'); }
  function opcao(g, nome) { return (g.opcoes || []).find(function (o) { return o.nome === nome; }); }

  function precoUnitario(loja, p, sel) {
    return gruposDe(loja, p).reduce(function (total, gid) {
      var g = grupo(loja, gid);
      return total + ((sel || {})[gid] || []).reduce(function (a, nome) {
        var o = opcao(g, nome); return a + (o ? U.centavos(o.preco) : 0);
      }, 0);
    }, U.centavos(p.preco));
  }
  function faltando(loja, p, sel) {
    return gruposDe(loja, p).filter(function (gid) { return ((sel || {})[gid] || []).length < limites(grupo(loja, gid)).min; });
  }
  // Linhas legíveis das escolhas ("Ponto: Ao ponto", "+ Bacon", "- Sem cebola")
  function detalhes(loja, p, sel) {
    var out = [];
    gruposDe(loja, p).forEach(function (gid) {
      var g = grupo(loja, gid), vals = (sel || {})[gid] || [];
      if (!vals.length) return;
      var e = estiloGrupo(g);
      if (e === 'escolha') out.push(g.titulo + ': ' + vals.join(', '));
      else vals.forEach(function (v) { out.push((e === 'remocao' ? '- ' : '+ ') + v); });
    });
    return out;
  }
  // Confere as escolhas; devolve a seleção limpa ou uma mensagem de erro
  function validarSelecao(loja, p, sel) {
    var limpa = {}, permitidos = gruposDe(loja, p);
    var chaves = Object.keys(sel || {});
    for (var i = 0; i < chaves.length; i++) {
      if (permitidos.indexOf(chaves[i]) < 0 && (sel[chaves[i]] || []).length) return { erro: 'Opção não disponível para ' + p.nome + '.' };
    }
    for (var k = 0; k < permitidos.length; k++) {
      var gid = permitidos[k], g = grupo(loja, gid), l = limites(g);
      var vals = tem(sel, gid) ? sel[gid] : [];
      if (!Array.isArray(vals)) return { erro: 'Escolhas inválidas em ' + p.nome + '.' };
      var unicos = vals.filter(function (v, j) { return vals.indexOf(v) === j; });
      if (unicos.length !== vals.length || vals.some(function (v) { return !opcao(g, v); })) return { erro: 'Uma opção de "' + g.titulo + '" não existe mais. Escolha de novo.' };
      if (vals.length < l.min) return { erro: p.nome + ': ' + textoLimite(g).toLowerCase() + ' em "' + g.titulo + '".' };
      if (l.max && vals.length > l.max) return { erro: p.nome + ': máximo de ' + l.max + ' em "' + g.titulo + '".' };
      if (vals.length) limpa[gid] = vals.slice();
    }
    return { sel: limpa };
  }

  // Retorna a mensagem de erro do cupom, ou '' se pode ser usado com esse subtotal
  function erroCupom(cupom, subtotalCent, hojeIso) {
    if (!cupom || cupom.ativo === false) return 'Cupom inválido ou expirado.';
    if (cupom.validade && hojeIso > cupom.validade) return 'Este cupom expirou.';
    if (cupom.minimo && subtotalCent < U.centavos(cupom.minimo)) return 'Válido para pedidos a partir de ' + U.brl(U.centavos(cupom.minimo)) + '.';
    return '';
  }
  function descontoCupom(cupom, subtotalCent) {
    if (!cupom) return 0;
    var v = cupom.tipo === 'percentual' ? Math.round(subtotalCent * (+cupom.valor || 0) / 100) : U.centavos(cupom.valor);
    return Math.max(0, Math.min(subtotalCent, v));
  }

  function tiposPermitidos(loja) {
    var entrega = loja.aceitaEntrega !== false, retirada = loja.aceitaRetirada !== false;
    if (!entrega && !retirada) entrega = true;
    return { entrega: entrega, retirada: retirada };
  }

  // linhas: [{ id, qty, sel, obs }]  op: { tipo, cupom, hoje }
  function calcular(loja, linhas, op) {
    var idx = indice(loja), erros = [], itens = [];
    var tipos = tiposPermitidos(loja);
    var tipo = op.tipo === 'retirada' ? 'retirada' : 'entrega';
    if (!tipos[tipo]) erros.push({ codigo: 'tipo', msg: tipo === 'entrega' ? 'A loja não está fazendo entregas.' : 'A loja não está aceitando retirada.' });
    if (!Array.isArray(linhas) || linhas.length > MAX_LINHAS) { erros.push({ codigo: 'itens', msg: 'Lista de itens inválida.' }); linhas = []; }
    linhas.forEach(function (l, i) {
      var p = l && idx.get(l.id);
      if (!p || !disponivel(p, idx)) { erros.push({ codigo: 'indisponivel', msg: (p ? p.nome : 'Um item') + ' não está disponível agora.', linha: i }); return; }
      var qty = Math.floor(+l.qty);
      if (!(qty >= 1 && qty <= MAX_QTD)) { erros.push({ codigo: 'quantidade', msg: 'Quantidade inválida em ' + p.nome + '.', linha: i }); return; }
      var v = validarSelecao(loja, p, l.sel || {});
      if (v.erro) { erros.push({ codigo: 'selecao', msg: v.erro, linha: i }); return; }
      var unit = precoUnitario(loja, p, v.sel);
      itens.push({
        id: p.id, nome: p.nome, categoria: ehCombo(p) ? 'Combos' : (p.categoria || 'Outros'), combo: ehCombo(p),
        qty: qty, unitCent: unit, totalCent: unit * qty, sel: v.sel, obs: String(l.obs || '').trim().slice(0, MAX_OBS),
        inclui: ehCombo(p) ? comboInclui(p, idx) : '', detalhes: detalhes(loja, p, v.sel)
      });
    });
    var subtotal = itens.reduce(function (a, i) { return a + i.totalCent; }, 0);
    var entrega = tipo === 'entrega';
    var taxa = entrega && itens.length ? U.centavos(loja.taxaEntrega) : 0;
    var minimo = U.centavos(loja.pedidoMinimo);
    if (itens.length && entrega && minimo && subtotal < minimo) erros.push({ codigo: 'minimo', msg: 'Pedido mínimo para entrega: ' + U.brl(minimo) });
    var cupomAviso = op.cupom ? erroCupom(op.cupom, subtotal, op.hoje) : '';
    var desconto = op.cupom && !cupomAviso ? descontoCupom(op.cupom, subtotal) : 0;
    return {
      tipo: tipo, entrega: entrega, itens: itens, erros: erros, cupomAviso: cupomAviso,
      quantidade: itens.reduce(function (a, i) { return a + i.qty; }, 0),
      subtotalCent: subtotal, taxaCent: taxa, descontoCent: desconto, totalCent: subtotal + taxa - desconto
    };
  }

  // Resumo em UMA linha (parâmetros de modelo do WhatsApp não aceitam quebra de linha)
  function resumo(itens, limite) {
    var s = itens.map(function (i) { return i.qty + 'x ' + i.nome; }).join('; ');
    var max = limite || 600;
    return s.length > max ? s.slice(0, max - 1) + '…' : s;
  }

  return {
    indice: indice, ehCombo: ehCombo, comboItens: comboItens, comboPrecoCheio: comboPrecoCheio, comboInclui: comboInclui,
    disponivel: disponivel, grupo: grupo, gruposDe: gruposDe, limites: limites, textoLimite: textoLimite, estiloGrupo: estiloGrupo,
    precoUnitario: precoUnitario, faltando: faltando, detalhes: detalhes, validarSelecao: validarSelecao,
    erroCupom: erroCupom, descontoCupom: descontoCupom, tiposPermitidos: tiposPermitidos, calcular: calcular, resumo: resumo,
    MAX_OBS: MAX_OBS, MAX_QTD: MAX_QTD
  };
});
