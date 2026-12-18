export const quoteLabel = 'Cene po upitu';

export const bags = [
  'Kraft kesa sa zlatotiskom',
  'Premijum kesa bez uloška',
  'Ručno rađena premijum kesa sa uloškom',
];

export const mugs = [
  { id: 'java', name: 'JAVA SUBLI', variant: 'Bela sa plutanim dnom', image: 'solja-java.webp' },
  { id: 'berry-black', name: 'BLACK BERRY', variant: 'Crna sa crnom unutrašnjošću', image: 'solja-berry-crna.webp' },
  { id: 'berry-white', name: 'BLACK BERRY', variant: 'Crna sa belom unutrašnjošću', image: 'solja-berry-bela.webp' },
];

export const mugName = mug => `${mug.name} · ${mug.variant}`;

export const packages = [
  {
    id: 'P01', name: 'Zlatna radost', alcohol: true,
    category: 'Premijum selekcija',
    subtitle: 'Rakija, praline i med sa zlatom za posebne poslovne prilike.',
    items: ['Rakija Radost, šljiva 7 godina, dunja ili kajsija 5 godina', 'Praline Kazachok', 'Med sa zlatom, 125 g'],
    short: 'Rakija Radost · praline Kazachok · med sa zlatom',
  },
  {
    id: 'P02', name: 'Gurmanski potpis', alcohol: true,
    category: 'Premijum gurmanski izbor',
    subtitle: 'Odabrani slatki i slani ukusi uz rakiju Radost.',
    items: ['Rakija Radost, šljiva 7 godina, dunja ili kajsija 5 godina', 'Reel Chocolate čokolada', 'Med sa zlatom, 125 g', 'Cvet soli Solana Nin, 125 g'],
    short: 'Rakija Radost · čokolada · med sa zlatom · cvet soli',
  },
  {
    id: 'P03', name: 'Vreme za uživanje', alcohol: true,
    category: 'Poslovna elegancija',
    subtitle: 'Merlot i čokolada za predah, uz termos bocu za svaki dan.',
    items: ['Vino Deurić Merlot', 'Brendirana termos boca CALDO, 500 ml', 'Reel Chocolate čokolada'],
    short: 'Deurić Merlot · termos boca 500 ml · čokolada',
  },
  {
    id: 'P04', name: 'Darovi ukusa', alcohol: true,
    category: 'Vino i slatka selekcija',
    subtitle: 'Vino, čokolada i četiri ukusa meda u originalnom pakovanju.',
    items: ['Vino Deurić Merlot', 'Set medova Plodovi Srbije, 4 × 30 g', 'Reel Chocolate čokolada'],
    short: 'Deurić Merlot · set četiri meda · čokolada',
  },
  {
    id: 'P05', name: 'Slatka pauza',
    category: 'Svakodnevna pažnja',
    subtitle: 'Dve čokolade za deljenje i brendirana termos boca.',
    items: ['Dve Reel Chocolate čokolade', 'Brendirana termos boca CALDO, 500 ml'],
    short: 'Dve čokolade · termos boca 500 ml',
  },
  {
    id: 'P06', name: 'Ukus Mediterana',
    category: 'Slatki i slani akcenti',
    subtitle: 'Cvet soli Solana Nin i voćna čokolada uz termos bocu.',
    items: ['Reel Chocolate čokolada sa liofilizovanim voćem', 'Cvet soli Solana Nin, 125 g', 'Brendirana termos boca CALDO, 500 ml'],
    short: 'Voćna čokolada · cvet soli · termos boca 500 ml',
  },
  {
    id: 'P07', name: 'Godina dobrih saradnji', calendar: true,
    category: 'Poklon za radni sto',
    subtitle: 'Brendirani stoni kalendar za 2027. uz čokoladu i termos bocu.',
    items: ['Reel Chocolate čokolada', 'Brendirana termos boca CALDO, 500 ml', 'Brendirani stoni kalendar 2027'],
    short: 'Čokolada · termos boca 500 ml · stoni kalendar 2027',
  },
  {
    id: 'P08', name: 'Inspiracija za svaki dan', calendar: true, mug: true,
    category: 'Kancelarijski paket',
    subtitle: 'Šolja za pauzu, notes MEMENTO A5 i stoni kalendar za svakodnevne planove.',
    items: ['Brendirana keramička šolja, 300 ml', 'Brendirani stoni kalendar 2027', 'Brendirani notes MEMENTO A5', 'Reel Chocolate čokolada'],
    short: 'Šolja · stoni kalendar 2027 · MEMENTO A5 · čokolada',
  },
];

export const smallPackages = [
  { id: 'A', name: 'Čokolada + termos boca', desc: 'Reel Chocolate čokolada i termos boca CALDO, 500 ml.' },
  { id: 'B', name: 'Čokolada + kalendar', desc: 'Reel Chocolate čokolada i brendirani stoni kalendar 2027.' },
  { id: 'C', name: 'Dve čokolade + kalendar', desc: 'Dve Reel Chocolate čokolade i brendirani stoni kalendar 2027.' },
  { id: 'D', name: 'Šolja + čokolada + kalendar', desc: 'Šolja po izboru, Reel Chocolate čokolada i brendirani stoni kalendar 2027.', mug: true },
  { id: 'E', name: 'Šolja + kalendar', desc: 'Šolja po izboru i brendirani stoni kalendar 2027.', mug: true },
  { id: 'F', name: 'Set četiri meda + kalendar', desc: 'Plodovi Srbije, 4 × 30 g, i brendirani stoni kalendar 2027.' },
];

export const singles = [
  { id: 'S01', name: 'Stoni kalendar 2027', desc: 'Spiralni kalendar sa naslovnom stranom i sadržajem u vizuelnom identitetu kompanije.', image: 'poklon-1.webp' },
  { id: 'S02', name: 'Brendirana šolja', desc: 'JAVA SUBLI sa plutanim dnom ili BLACK BERRY u dve varijante.', image: 'solja-java.webp', mug: true },
  { id: 'S03', name: 'MEMENTO A5 i MARGO olovka', desc: 'Notes sa tekstilnim koricama, elastičnom trakom i 192 strane sa linijama na krem papiru, uz metalnu hemijsku olovku MARGO.', image: 'poklon-3.webp' },
];
