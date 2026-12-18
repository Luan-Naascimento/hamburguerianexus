// Imagem do cartão fidelidade (canvas), nas cores e fontes da loja.
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./theme'));
  else root.StampCard = fabrica(root.Theme);
})(typeof self !== 'undefined' ? self : this, function (Theme) {
  'use strict';

  var LARG = 1080, MARGEM = 64;

  function carregarImagem(src) {
    return new Promise(function (ok) {
      if (!src) return ok(null);
      var img = new Image();
      if (!/^data:/.test(src)) img.crossOrigin = 'anonymous';
      img.onload = function () { ok(img); };
      img.onerror = function () { ok(null); };
      img.src = src;
    });
  }

  function retangulo(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  // Corta o texto com reticências para caber na largura
  function caber(c, texto, largura) {
    var t = String(texto);
    if (c.measureText(t).width <= largura) return t;
    while (t.length > 1 && c.measureText(t + '…').width > largura) t = t.slice(0, -1);
    return t + '…';
  }

  // dados: { loja, logo, cliente, saldo, selos, premios: [{name, stamps}] }
  function desenhar(dados) {
    var v = Theme.variaveis(dados.loja);
    var selos = Math.max(1, dados.selos), saldo = Math.max(0, dados.saldo), premios = dados.premios || [];
    var colunas = selos <= 5 ? selos : selos <= 15 ? 5 : 6;
    var linhas = Math.ceil(selos / colunas);
    var passo = (LARG - MARGEM * 2 - 40) / Math.max(colunas, 5);
    var raio = passo * 0.38;
    var altura = 300 + 120 + linhas * passo + 40 + (saldo > selos ? 60 : 0) + premios.length * 84 + 150;

    var fontes = document.fonts ? Promise.all([
      document.fonts.load('700 48px ' + v['--fonte-titulo']),
      document.fonts.load('500 32px ' + v['--fonte'])
    ]).catch(function () {}) : Promise.resolve();

    return Promise.all([carregarImagem(dados.logo), fontes]).then(function (r) {
      var logo = r[0];
      var canvas = document.createElement('canvas');
      canvas.width = LARG; canvas.height = Math.round(altura);
      var c = canvas.getContext('2d');
      var titulo = function (px) { return '700 ' + px + 'px ' + v['--fonte-titulo']; };
      var corpo = function (px, peso) { return (peso || 500) + ' ' + px + 'px ' + v['--fonte']; };

      c.fillStyle = v['--fundo']; c.fillRect(0, 0, LARG, canvas.height);
      c.fillStyle = v['--principal']; c.fillRect(0, 0, LARG, 250);

      c.save();
      c.beginPath(); c.arc(MARGEM + 70, 125, 70, 0, Math.PI * 2); c.closePath();
      c.fillStyle = v['--superficie']; c.fill(); c.clip();
      if (logo) {
        var esc = Math.max(140 / logo.width, 140 / logo.height);
        c.drawImage(logo, MARGEM + 70 - logo.width * esc / 2, 125 - logo.height * esc / 2, logo.width * esc, logo.height * esc);
      } else {
        c.fillStyle = v['--detalhe']; c.font = titulo(54); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(String(dados.loja.nome || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(), MARGEM + 70, 128);
      }
      c.restore();

      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = v['--sobre-principal'];
      c.font = titulo(52); c.fillText(caber(c, dados.loja.nome, LARG - MARGEM * 2 - 180), MARGEM + 170, 120);
      c.font = corpo(32); c.fillText('Cartão fidelidade', MARGEM + 170, 170);

      var y = 330;
      c.fillStyle = v['--texto']; c.font = titulo(44);
      c.fillText(caber(c, dados.cliente || 'Cliente', 620), MARGEM, y);
      c.textAlign = 'right'; c.font = corpo(34, 700); c.fillStyle = v['--detalhe'];
      c.fillText(saldo + (saldo === 1 ? ' selo' : ' selos'), LARG - MARGEM, y);

      y += 50;
      c.fillStyle = v['--superficie'];
      retangulo(c, MARGEM, y, LARG - MARGEM * 2, linhas * passo + 40, 32); c.fill();
      var larguraGrade = colunas * passo, x0 = (LARG - larguraGrade) / 2;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      for (var i = 0; i < selos; i++) {
        var cx = x0 + (i % colunas) * passo + passo / 2, cy = y + 20 + Math.floor(i / colunas) * passo + passo / 2;
        var cheio = i < saldo, temPremio = premios.some(function (p) { return p.stamps === i + 1; });
        c.beginPath(); c.arc(cx, cy, raio, 0, Math.PI * 2);
        if (cheio) {
          c.fillStyle = v['--principal']; c.fill();
          c.strokeStyle = v['--sobre-principal']; c.lineWidth = raio * 0.16; c.lineCap = 'round'; c.lineJoin = 'round';
          c.beginPath(); c.moveTo(cx - raio * 0.4, cy + raio * 0.02); c.lineTo(cx - raio * 0.1, cy + raio * 0.32); c.lineTo(cx + raio * 0.42, cy - raio * 0.28); c.stroke();
        } else {
          c.setLineDash([10, 10]); c.strokeStyle = v['--texto-2']; c.lineWidth = 3; c.stroke(); c.setLineDash([]);
          c.fillStyle = v['--texto-2']; c.font = corpo(Math.round(raio * 0.7), 700); c.fillText(String(i + 1), cx, cy + 2);
        }
        if (temPremio) {
          c.beginPath(); c.arc(cx + raio * 0.75, cy - raio * 0.75, raio * 0.3, 0, Math.PI * 2);
          c.fillStyle = v['--secundaria']; c.fill();
          c.fillStyle = v['--sobre-secundaria']; c.font = corpo(Math.round(raio * 0.4), 700); c.fillText('★', cx + raio * 0.75, cy - raio * 0.73);
        }
      }
      y += linhas * passo + 40;

      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      if (saldo > selos) {
        y += 55; c.fillStyle = v['--texto']; c.font = corpo(30, 700);
        c.fillText('+ ' + (saldo - selos) + ' selos além do cartão (continuam valendo)', MARGEM, y);
      }
      y += 70;
      premios.forEach(function (p) {
        var pronto = saldo >= p.stamps, falta = p.stamps - saldo;
        c.fillStyle = v['--texto']; c.font = corpo(32, 700);
        c.fillText(caber(c, '★ ' + p.stamps + ' selos: ' + p.name, 620), MARGEM, y);
        c.textAlign = 'right'; c.font = corpo(30, pronto ? 700 : 500);
        c.fillStyle = pronto ? v['--ok'] : v['--texto-2'];
        c.fillText(pronto ? 'Disponível!' : 'Faltam ' + falta, LARG - MARGEM, y);
        c.textAlign = 'left';
        y += 84;
      });

      c.fillStyle = v['--texto-2']; c.font = corpo(26);
      c.fillText('Saldo em ' + new Date().toLocaleDateString('pt-BR') + '. O resgate é confirmado pela loja.', MARGEM, canvas.height - 50);

      return new Promise(function (ok, erro) {
        canvas.toBlob(function (b) { return b ? ok(b) : erro(new Error('Não foi possível gerar a imagem.')); }, 'image/png');
      });
    });
  }

  return { desenhar: desenhar };
});
