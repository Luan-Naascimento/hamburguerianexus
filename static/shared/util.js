// Utilidades usadas pelo navegador (window.Util) e pelo servidor (require).
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else root.Util = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MAPA_HTML = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return MAPA_HTML[c]; });
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  // Dinheiro sempre em centavos (inteiro) nos cálculos
  function centavos(reais) { return Math.round((+reais || 0) * 100); }
  function brl(cent) { return ((cent || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); }
  function digitos(s) { return String(s == null ? '' : s).replace(/\D/g, ''); }

  // Telefone brasileiro -> "55" + DDD + número. Retorna '' se for inválido.
  function telefone(s) {
    var d = digitos(s);
    if ((d.length === 12 || d.length === 13) && d.indexOf('55') === 0) d = d.slice(2);
    if (d.length !== 10 && d.length !== 11) return '';
    if (+d.slice(0, 2) < 11) return '';
    if (d.length === 11 && d[2] !== '9') return '';
    return '55' + d;
  }
  function fmtTelefone(s) {
    var d = digitos(s);
    if (d.length >= 12 && d.indexOf('55') === 0) d = d.slice(2);
    d = d.slice(0, 11);
    if (!d) return '';
    if (d.length <= 2) return '(' + d;
    var ddd = d.slice(0, 2), r = d.slice(2);
    if (r.length <= 4) return '(' + ddd + ') ' + r;
    var corte = r.length >= 9 ? 5 : r.length - 4;
    return '(' + ddd + ') ' + r.slice(0, corte) + '-' + r.slice(corte);
  }
  function iniciais(nome) {
    return String(nome || '').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  }
  function slugify(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50);
  }
  function uuid() {
    var c = typeof crypto !== 'undefined' ? crypto : null;
    if (c && c.randomUUID) return c.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }
  function numeroPedido(n) { return '#' + String(n).padStart(4, '0'); }

  return {
    esc: esc, pad: pad, centavos: centavos, brl: brl, digitos: digitos, telefone: telefone,
    fmtTelefone: fmtTelefone, iniciais: iniciais, slugify: slugify, uuid: uuid, numeroPedido: numeroPedido
  };
});
