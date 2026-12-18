export const quoteLabel = "Cene po upitu";

export const bags = {
  "premium": "Brendirana premijum kesa",
  "gift-box-3": "Gift Box 3 + premijum kesa",
  "individual": "Pojedinačno, bez kese"
};

export const packages = [
  {
    "id": "P01",
    "name": "Zlatna radost",
    "alcohol": true,
    "items": [
      "Rakija Radost, šljiva 7 godina, dunja ili kajsija 5 godina",
      "Praline Kazachok",
      "Med sa zlatom, 125 g"
    ],
    "short": "Rakija Radost · praline Kazachok · med sa zlatom",
    "image": "paket-1.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P02",
    "name": "Gurmanski potpis",
    "alcohol": true,
    "items": [
      "Rakija Radost, šljiva 7 godina, dunja ili kajsija 5 godina",
      "Reel Chocolate čokolada",
      "Med sa zlatom, 125 g",
      "Cvet soli Solana Nin, 125 g"
    ],
    "short": "Rakija Radost · čokolada · med sa zlatom · cvet soli",
    "image": "paket-2.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P03",
    "name": "Vreme za uživanje",
    "alcohol": true,
    "items": [
      "Vino Deurić Merlot, 0,75 l",
      "Réel čokolada sa brendiranom trakom",
      "Termos boca CALDO, 500 ml, sa laserski graviranim logotipom"
    ],
    "short": "Deurić Merlot · termos boca 500 ml · čokolada",
    "image": "paket-3.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P04",
    "name": "Darovi ukusa",
    "alcohol": true,
    "items": [
      "Vino Deurić Merlot",
      "Set medova Plodovi Srbije, 4 × 30 g",
      "Reel Chocolate čokolada"
    ],
    "short": "Deurić Merlot · set četiri meda · čokolada",
    "image": "paket-4.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P05",
    "name": "Slatka pauza",
    "items": [
      "Dve Reel Chocolate čokolade",
      "Brendirana termos boca CALDO, 500 ml"
    ],
    "short": "Dve čokolade · termos boca 500 ml",
    "image": "paket-5.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P06",
    "name": "Ukus Mediterana",
    "items": [
      "Reel Chocolate čokolada sa liofilizovanim voćem",
      "Cvet soli Solana Nin, 125 g",
      "Brendirana termos boca CALDO, 500 ml"
    ],
    "short": "Voćna čokolada · cvet soli · termos boca 500 ml",
    "image": "paket-6.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P07",
    "name": "Godina dobrih saradnji",
    "calendar": true,
    "items": [
      "Reel Chocolate čokolada",
      "Brendirana termos boca CALDO, 500 ml",
      "Brendirani stoni kalendar 2027"
    ],
    "short": "Čokolada · termos boca 500 ml · stoni kalendar 2027",
    "image": "paket-7.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  },
  {
    "id": "P08",
    "name": "Inspiracija za svaki dan",
    "calendar": true,
    "mug": true,
    "items": [
      "Bela keramička šolja JAVA SUBLI, 300 ml, sa plutanim dnom",
      "Brendirani stoni kalendar 2027",
      "Brendirani notes MEMENTO A5",
      "Reel Chocolate čokolada"
    ],
    "short": "Šolja · stoni kalendar 2027 · MEMENTO A5 · čokolada",
    "image": "paket-8.webp",
    "packaging": [
      "premium",
      "gift-box-3"
    ]
  }
];

export const smallPackages = [
  {
    "id": "A",
    "name": "Čokolada + termos boca",
    "desc": "Reel Chocolate čokolada i termos boca CALDO, 500 ml.",
    "packaging": [
      "premium"
    ]
  },
  {
    "id": "B",
    "name": "Čokolada + kalendar",
    "desc": "Reel Chocolate čokolada i brendirani stoni kalendar 2027.",
    "packaging": [
      "premium"
    ]
  },
  {
    "id": "C",
    "name": "Dve čokolade + kalendar",
    "desc": "Dve Reel Chocolate čokolade i brendirani stoni kalendar 2027.",
    "packaging": [
      "premium"
    ]
  },
  {
    "id": "D",
    "name": "Šolja + čokolada + kalendar",
    "desc": "Šolja po izboru, Reel Chocolate čokolada i brendirani stoni kalendar 2027.",
    "mug": true,
    "packaging": [
      "premium"
    ]
  },
  {
    "id": "E",
    "name": "Šolja + kalendar",
    "desc": "Šolja po izboru i brendirani stoni kalendar 2027.",
    "mug": true,
    "packaging": [
      "premium"
    ]
  },
  {
    "id": "F",
    "name": "Set četiri meda + kalendar",
    "desc": "Plodovi Srbije, 4 × 30 g, i brendirani stoni kalendar 2027.",
    "packaging": [
      "premium"
    ]
  }
];

export const singles = [
  {
    "id": "S01",
    "name": "Stoni kalendar 2027",
    "description": "210 × 148 mm, 27 strana, spiralni povez. Naslovna strana, teme meseci, datumi i kontakti prema dogovoru.",
    "image": "poklon-1.webp",
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "S04",
    "name": "Termos boca CALDO",
    "description": "Termos 500 ml sa laserskom gravurom logotipa.",
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "S02",
    "name": "Brendirana keramička šolja",
    "description": "Šolja 300 ml, izbor JAVA SUBLI ili BLACK BERRY.",
    "mug_models": true,
    "image": "solja-java.webp",
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "Z01",
    "name": "Set termos i šolja",
    "description": "CALDO 500 ml i JAVA SUBLI 300 ml. Model šolje po dogovoru.",
    "mug_models": true,
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "Z02",
    "name": "MEMENTO A5 i bambusova olovka",
    "description": "Crni notes MEMENTO A5 i bambusova hemijska olovka.",
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "S03",
    "name": "MEMENTO A5 i MARGO olovka",
    "description": "Notes sa tekstilnim koricama, elastičnom trakom i 192 strane sa linijama na krem papiru, uz metalnu olovku MARGO.",
    "image": "poklon-3.webp",
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "Z03",
    "name": "Spiralni notes B5 i bambusova olovka",
    "description": "Notes po narudžbini sa belom spiralom, brendiranim koricama i unutrašnjim stranama, uz bambusovu olovku.",
    "packaging": [
      "individual",
      "premium"
    ]
  },
  {
    "id": "S05",
    "name": "Brendirana čestitka",
    "description": "Dodatak poklonu sa logotipom, tekstom po dogovoru i potpisom tima."
  }
];

export const mugs = [
  {
    "id": "java",
    "name": "JAVA SUBLI",
    "variant": "Bela sa plutanim dnom",
    "image": "solja-java.webp"
  },
  {
    "id": "berry-black",
    "name": "BLACK BERRY",
    "variant": "Crna sa crnom unutrašnjošću",
    "image": "solja-berry-crna.webp"
  },
  {
    "id": "berry-white",
    "name": "BLACK BERRY",
    "variant": "Crna sa belom unutrašnjošću",
    "image": "solja-berry-bela.webp"
  }
];

export function mugName(mug) {
  return `${mug.name} · ${mug.variant}`;
}
