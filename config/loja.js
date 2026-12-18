// Configuração da loja, gerada pelo admin em 18/12/2026 às 01:07.
// Para mudar, edite a loja no admin, publique e exporte de novo.
window.LOJA = {
  "nome": "Hamburgueria Nexus",
  "slug": "hamburguerianexus",
  "logo": "assets/logo.webp",
  "favicon": "assets/icone.png",
  "whatsapp": "5591993500368",
  "endereco": "Ananideua, Centro",
  "cores": {
    "principal": "#973608",
    "secundaria": "#ECDBD3",
    "escuro": "#C69077",
    "fundo": "#1A0E09"
  },
  "estilo": {
    "fonte": "Inter",
    "fonteTitulo": "Nunito",
    "cartoes": "arredondado",
    "categorias": "pilulas",
    "banner": "imagem"
  },
  "layout": "grade",
  "cancelamentoCliente": "novo",
  "mostrarBanner": true,
  "fuso": "America/Sao_Paulo",
  "horarios": {
    "dom": [
      "18:00-23:00"
    ],
    "seg": [
      "18:00-23:00"
    ],
    "ter": [
      "18:00-23:00"
    ],
    "qua": [
      "18:00-23:00"
    ],
    "qui": [
      "18:00-23:00"
    ],
    "sex": [
      "18:00-23:00"
    ],
    "sab": [
      "18:00-23:00"
    ]
  },
  "fechadoManual": false,
  "tempoEntrega": "30 a 45 min",
  "tempoRetirada": "20 a 30 min",
  "aceitaEntrega": true,
  "aceitaRetirada": true,
  "taxaEntrega": 3,
  "pedidoMinimo": 0,
  "pagamentos": [
    "Pix",
    "Dinheiro",
    "Crédito",
    "Débito"
  ],
  "pix": {
    "online": true
  },
  "banner": {
    "titulo": "",
    "subtitulo": "",
    "imagem": "assets/banner.webp"
  },
  "seo": {
    "titulo": "Hamburgueria Nexus",
    "descricao": "Vem pra melhor hamburgueria da cidade",
    "imagem": "assets/compartilhar.jpg",
    "url": ""
  },
  "urlPadrao": "https://{slug}.netlify.app",
  "categorias": [
    "Combos",
    "Burgers",
    "Bebidas"
  ],
  "grupos": {
    "ponto": {
      "titulo": "Ponto da carne",
      "tipo": "unico",
      "estilo": "escolha",
      "obrigatorio": true,
      "padrao": "Ao ponto",
      "opcoes": [
        {
          "nome": "Mal passado"
        },
        {
          "nome": "Ao ponto"
        },
        {
          "nome": "Bem passado"
        }
      ]
    },
    "adicionais": {
      "titulo": "Adicionais",
      "tipo": "multiplo",
      "estilo": "adicional",
      "prefixo": "+ ",
      "opcoes": [
        {
          "nome": "Bacon",
          "preco": 4
        },
        {
          "nome": "Queijo extra",
          "preco": 4
        }
      ]
    },
    "remover": {
      "titulo": "Remover",
      "tipo": "multiplo",
      "estilo": "remocao",
      "opcoes": [
        {
          "nome": "Sem cebola"
        },
        {
          "nome": "Sem tomate"
        },
        {
          "nome": "Sem molho"
        }
      ]
    }
  },
  "produtos": [
    {
      "id": "c92hrxp",
      "tipo": "combo",
      "categoria": "Combos",
      "nome": "Combo NexTudão",
      "preco": 28,
      "itens": [
        {
          "id": "pj3awqh"
        },
        {
          "id": "pogjei3"
        }
      ],
      "grupos": [
        "ponto",
        "adicionais"
      ],
      "imagem": "assets/produtos/combo-nextudao.webp"
    },
    {
      "id": "pj3awqh",
      "categoria": "Burgers",
      "nome": "Burgue Nex",
      "preco": 22,
      "grupos": [
        "ponto",
        "adicionais",
        "remover"
      ],
      "descricao": "carne bovina ",
      "imagem": "assets/produtos/burgue-nex.webp"
    },
    {
      "id": "pj9r7hu",
      "categoria": "Burgers",
      "nome": "Burgue Nex (cópia)",
      "preco": 1,
      "grupos": [
        "ponto",
        "adicionais",
        "remover"
      ],
      "descricao": "carne bovina ",
      "imagem": "assets/produtos/burgue-nex.webp"
    },
    {
      "id": "pogjei3",
      "categoria": "Bebidas",
      "nome": "refrigerante Nex ",
      "preco": 9,
      "descricao": "",
      "imagem": "assets/produtos/refrigerante-nex.webp"
    }
  ],
  "temCupons": false,
  "api": "http://localhost:5500"
};
