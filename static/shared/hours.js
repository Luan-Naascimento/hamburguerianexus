// Horário de funcionamento: mesma regra no cardápio e no servidor.
(function (root, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else root.Hours = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  var DIAS_NOME = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var formatos = {};

  function pad(n) { return String(n).padStart(2, '0'); }

  // Data e hora "de parede" no fuso da loja
  function agora(fuso, data) {
    var tz = fuso || 'America/Sao_Paulo';
    var f = formatos[tz] || (formatos[tz] = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
    }));
    var o = {};
    f.formatToParts(data || new Date()).forEach(function (p) { o[p.type] = p.value; });
    var h = parseInt(o.hour, 10) % 24;
    return {
      dia: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(o.weekday),
      min: h * 60 + parseInt(o.minute, 10),
      ano: +o.year, mes: +o.month, d: +o.day,
      hora: pad(h) + ':' + o.minute,
      iso: o.year + '-' + o.month + '-' + o.day
    };
  }

  function intervalos(horarios, dia) {
    var v = (horarios || {})[DIAS[dia]];
    if (!v || v === 'fechado') return [];
    if (!Array.isArray(v)) v = [v];
    return v.map(function (s) {
      var m = String(s).match(/^\s*(\d{1,2})(?:[:h](\d{2}))?\s*(?:-|–|às|as|a|até)\s*(\d{1,2})(?:[:h](\d{2}))?\s*$/i);
      return m ? { ini: +m[1] * 60 + +(m[2] || 0), fim: +m[3] * 60 + +(m[4] || 0) } : null;
    }).filter(Boolean).sort(function (a, b) { return a.ini - b.ini; });
  }

  // forcado: 'aberto' | 'fechado' (usado pela pré-visualização do admin)
  function status(loja, data, forcado) {
    var n = agora(loja.fuso, data);
    if (forcado === 'aberto') return { aberto: true, n: n };
    var manual = !!loja.fechadoManual || forcado === 'fechado';
    var temHorario = loja.horarios && Object.keys(loja.horarios).length > 0;
    if (!temHorario && !manual) return { aberto: true, n: n };
    var i, k;
    if (!manual) {
      var hoje = intervalos(loja.horarios, n.dia), ontem = intervalos(loja.horarios, (n.dia + 6) % 7);
      for (k = 0; k < hoje.length; k++) {
        i = hoje[k];
        if (i.ini === i.fim || (i.ini < i.fim ? n.min >= i.ini && n.min < i.fim : n.min >= i.ini)) return { aberto: true, atual: i, n: n };
      }
      for (k = 0; k < ontem.length; k++) {
        i = ontem[k];
        if (i.fim < i.ini && n.min < i.fim) return { aberto: true, atual: i, n: n };
      }
    }
    // Fechado: procura a próxima abertura. Com fechamento manual, a partir de amanhã.
    for (var off = manual ? 1 : 0; off <= 7; off++) {
      var dia = (n.dia + off) % 7, lista = intervalos(loja.horarios, dia);
      for (k = 0; k < lista.length; k++) {
        if (off > 0 || lista[k].ini > n.min) return { aberto: false, n: n, prox: { off: off, dia: dia, ini: lista[k].ini } };
      }
    }
    return { aberto: false, n: n };
  }

  function hora(min) { var h = Math.floor(min / 60) % 24, m = min % 60; return h + 'h' + (m ? pad(m) : ''); }
  function nomeDia(p) { return p.off === 0 ? 'hoje' : p.off === 1 ? 'amanhã' : DIAS_NOME[p.dia]; }
  function quando(p) { return nomeDia(p) + ' às ' + hora(p.ini); }
  function dataCurta(n, off) {
    var d = new Date(Date.UTC(n.ano, n.mes - 1, n.d + (off || 0)));
    return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1);
  }
  // Texto do agendamento quando o pedido chega com a loja fechada ('' se estiver aberta)
  function agendamento(st) {
    if (st.aberto) return '';
    var p = st.prox;
    return p ? nomeDia(p) + ', ' + dataCurta(st.n, p.off) + ' às ' + hora(p.ini) : 'próxima abertura';
  }

  return {
    DIAS: DIAS, DIAS_NOME: DIAS_NOME, agora: agora, intervalos: intervalos, status: status,
    hora: hora, quando: quando, dataCurta: dataCurta, agendamento: agendamento
  };
});
