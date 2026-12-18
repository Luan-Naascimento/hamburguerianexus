// Aplica HTML novo sobre a tela atual sem perder foco, cursor nem rolagem.
// Elementos com data-k são reconhecidos como "os mesmos" entre uma renderização e outra.
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else root.Dom = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function mesmo(a, b) {
    if (a.nodeType !== b.nodeType) return false;
    if (a.nodeType !== 1) return true;
    return a.tagName === b.tagName && a.getAttribute('data-k') === b.getAttribute('data-k');
  }
  function syncEl(a, b) {
    for (var i = a.attributes.length - 1; i >= 0; i--) { var n = a.attributes[i].name; if (!b.hasAttribute(n)) a.removeAttribute(n); }
    for (var j = 0; j < b.attributes.length; j++) { var at = b.attributes[j]; if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value); }
    if (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA') {
      if (a.type === 'checkbox' || a.type === 'radio') { a.checked = b.hasAttribute('checked'); return; }
      // Campo sem value no HTML pertence a quem está digitando (senha, login): não é apagado.
      if (a.tagName === 'INPUT' && !b.hasAttribute('value')) return;
      var v = a.tagName === 'INPUT' ? b.getAttribute('value') : b.textContent;
      if (a !== document.activeElement && a.value !== v) a.value = v;
      return;
    }
    syncKids(a, b);
    if (a.tagName === 'SELECT' && a !== document.activeElement) {
      var marcado = a.querySelector('option[selected]');
      if (marcado) a.value = marcado.value;
    }
  }
  function syncKids(pa, pb) {
    var a = pa.firstChild, b = pb.firstChild;
    while (b) {
      var nb = b.nextSibling;
      if (!a) pa.appendChild(b);
      else if (mesmo(a, b)) {
        if (a.nodeType === 1) syncEl(a, b); else if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
        a = a.nextSibling;
      } else if (a.nextSibling && mesmo(a.nextSibling, b) && !(nb && mesmo(a, nb))) {
        var morto = a; a = a.nextSibling; pa.removeChild(morto); continue;
      } else if (nb && mesmo(a, nb)) pa.insertBefore(b, a);
      else { var velho = a; a = a.nextSibling; pa.replaceChild(b, velho); }
      b = nb;
    }
    while (a) { var prox = a.nextSibling; pa.removeChild(a); a = prox; }
  }

  var molde = null;
  function patch(el, html) {
    molde = molde || document.createElement('template');
    molde.innerHTML = html;
    syncKids(el, molde.content);
  }

  return { patch: patch };
});
