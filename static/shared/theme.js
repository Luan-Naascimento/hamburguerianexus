// Identidade visual da loja. Cardápio e painel chamam Theme.aplicar() com a MESMA configuração,
// por isso cores, fundo, fontes e formato dos cartões saem sempre iguais nas duas telas.
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else root.Theme = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var PADRAO = { principal: '#E8590C', secundaria: '#1C1917', escuro: '#8A3B12', fundo: '#F7F4F0' };
  var FONTES = {
    'Onest': 'wght@400;500;600;700', 'Inter': 'wght@400;500;600;700', 'Poppins': 'wght@400;500;600;700',
    'Nunito': 'wght@400;500;600;700', 'Montserrat': 'wght@400;500;600;700', 'Roboto Slab': 'wght@400;500;600;700',
    'Playfair Display': 'wght@500;600;700', 'Bebas Neue': ''
  };
  var ESTILOS = {
    cartoes: [['arredondado', 'Arredondado'], ['suave', 'Suave'], ['reto', 'Reto']],
    categorias: [['pilulas', 'Pílulas'], ['abas', 'Abas'], ['blocos', 'Blocos']],
    banner: [['sobreposto', 'Texto sobre a imagem'], ['dividido', 'Texto ao lado'], ['imagem', 'Só a imagem']]
  };
  var RAIOS = { arredondado: ['20px', '14px', '999px'], suave: ['12px', '10px', '12px'], reto: ['3px', '2px', '3px'] };

  function hexValido(c) { return typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c); }
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.slice(i, i + 2), 16); }); }
  function hex(c) { return '#' + c.map(function (v) { return Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0'); }).join('').toUpperCase(); }
  function misturar(a, b, t) { var x = rgb(a), y = rgb(b); return hex(x.map(function (v, i) { return v + (y[i] - v) * t; })); }
  function luminancia(h) {
    var c = rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contraste(a, b) { var x = luminancia(a), y = luminancia(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // Texto sobre uma cor da marca: branco sempre que for legível (contraste 3,2+), senão quase preto
  function textoSobre(c) { return contraste(c, '#FFFFFF') >= 3.2 ? '#FFFFFF' : '#1C1917'; }

  function normalizar(loja) {
    var cores = {}, est = loja.estilo || {}, estilo = {};
    Object.keys(PADRAO).forEach(function (k) { var v = (loja.cores || {})[k]; cores[k] = hexValido(v) ? v.toUpperCase() : PADRAO[k]; });
    Object.keys(ESTILOS).forEach(function (k) {
      estilo[k] = ESTILOS[k].some(function (o) { return o[0] === est[k]; }) ? est[k] : ESTILOS[k][0][0];
    });
    estilo.fonte = Object.prototype.hasOwnProperty.call(FONTES, est.fonte) ? est.fonte : 'Onest';
    estilo.fonteTitulo = Object.prototype.hasOwnProperty.call(FONTES, est.fonteTitulo) ? est.fonteTitulo : estilo.fonte;
    return { cores: cores, estilo: estilo };
  }

  function variaveis(loja) {
    var t = normalizar(loja), c = t.cores, r = RAIOS[t.estilo.cartoes];
    var escuro = luminancia(c.fundo) < 0.2;
    var texto = escuro ? '#F7F5F2' : '#1C1917';
    var superficie = escuro ? misturar(c.fundo, '#FFFFFF', 0.08) : misturar(c.fundo, '#FFFFFF', 0.85);
    var selecao = contraste(c.secundaria, c.fundo) < 1.8 ? c.principal : c.secundaria;
    var detalhe = c.escuro;
    for (var i = 0; i < 8 && contraste(detalhe, superficie) < 4.5; i++) detalhe = misturar(detalhe, texto, 0.2);
    return {
      '--fundo': c.fundo,
      '--superficie': superficie,
      '--suave': misturar(c.fundo, texto, 0.055),
      '--borda': misturar(c.fundo, texto, 0.13),
      '--texto': texto,
      '--texto-2': misturar(texto, c.fundo, 0.28),
      '--principal': c.principal,
      '--sobre-principal': textoSobre(c.principal),
      '--secundaria': selecao,
      '--sobre-secundaria': textoSobre(selecao),
      '--detalhe': detalhe,
      '--ok': escuro ? '#4ADE80' : '#15803D',
      '--erro': escuro ? '#FCA5A5' : '#B91C1C',
      '--raio': r[0], '--raio-sm': r[1], '--raio-botao': r[2],
      '--fonte': "'" + t.estilo.fonte + "', system-ui, sans-serif",
      '--fonte-titulo': "'" + t.estilo.fonteTitulo + "', system-ui, sans-serif"
    };
  }

  function linkFontes(loja) {
    var e = normalizar(loja).estilo, nomes = [e.fonte];
    if (e.fonteTitulo !== e.fonte) nomes.push(e.fonteTitulo);
    return 'https://fonts.googleapis.com/css2?' + nomes.map(function (n) {
      return 'family=' + n.replace(/ /g, '+') + (FONTES[n] ? ':' + FONTES[n] : '');
    }).join('&') + '&display=swap';
  }

  // Só no navegador
  function aplicar(loja, doc) {
    var d = doc || document, h = d.documentElement, v = variaveis(loja), e = normalizar(loja).estilo;
    Object.keys(v).forEach(function (k) { h.style.setProperty(k, v[k]); });
    h.setAttribute('data-cartoes', e.cartoes);
    h.setAttribute('data-categorias', e.categorias);
    h.setAttribute('data-banner', e.banner);
    var link = d.getElementById('fontes-loja');
    if (!link) { link = d.createElement('link'); link.id = 'fontes-loja'; link.rel = 'stylesheet'; d.head.appendChild(link); }
    var href = linkFontes(loja);
    if (link.getAttribute('href') !== href) link.setAttribute('href', href);
    var meta = d.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', v['--fundo']);
  }

  return {
    PADRAO: PADRAO, FONTES: Object.keys(FONTES), ESTILOS: ESTILOS, hexValido: hexValido, misturar: misturar,
    luminancia: luminancia, contraste: contraste, textoSobre: textoSobre, normalizar: normalizar,
    variaveis: variaveis, linkFontes: linkFontes, aplicar: aplicar
  };
});
