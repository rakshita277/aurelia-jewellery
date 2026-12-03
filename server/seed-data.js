'use strict';
/**
 * Demo catalogue. Used by server/seed.js (database) and tools/generate-images.js (product artwork).
 * Prices are whole rupees, GST included. `art` describes the generated illustration.
 */
const { slugify } = require('./utils/slug');

const GOLD_22K_PER_GRAM = 12100;
const GOLD_18K_PER_GRAM = 9900;
const SILVER_PER_GRAM = 235;
const price = (grams, rate, making) => Math.round((grams * rate * (1 + making)) / 10) * 10;

const categories = [
  {
    slug: 'gold', name: 'Gold Ornaments', sort_order: 1,
    description: 'BIS hallmarked 22K and 18K gold in temple, bridal and everyday designs.',
  },
  {
    slug: 'silver', name: 'Silver Ornaments', sort_order: 2,
    description: '925 sterling silver anklets, bangles and earrings, finished by hand.',
  },
  {
    slug: 'diamond', name: 'Diamond Jewellery', sort_order: 3,
    description: 'Certified natural diamonds set in 18K white and rose gold.',
  },
];

const gold = [
  {
    name: 'Lakshmi Temple Coin Necklace', sku: 'GLD-NK-001', metal: 'Gold', purity: '22K', weight: 18.4, stock: 6,
    price: price(18.4, GOLD_22K_PER_GRAM, 0.14), mrpUp: 0.06, featured: true,
    description: 'A lotus-embossed coin pendant on a hand-finished link chain. The coin is stamped on the reverse with the BIS hallmark and our 22K assay mark. Chain length is 18 inches with a secure lobster clasp.',
    art: { kind: 'necklace', metal: 'gold', pendant: 'coin' },
  },
  {
    name: 'Floral Filigree Jhumka Earrings', sku: 'GLD-ER-002', metal: 'Gold', purity: '22K', weight: 9.6, stock: 9,
    price: price(9.6, GOLD_22K_PER_GRAM, 0.16), featured: true,
    description: 'Domed jhumkas worked in fine filigree, finished with a fringe of gold beads. Light enough for a full day of wear. Push-back screw fastening.',
    art: { kind: 'earrings', metal: 'gold', style: 'jhumka' },
  },
  {
    name: 'Rope Gold Chain, 20 inch', sku: 'GLD-CH-003', metal: 'Gold', purity: '22K', weight: 14.2, stock: 12,
    price: price(14.2, GOLD_22K_PER_GRAM, 0.1),
    description: 'A tightly twisted rope chain that sits flat on the neck and does not kink. Wear it alone or carry a pendant. Fastens with a box clasp and safety latch.',
    art: { kind: 'chain', metal: 'gold', style: 'rope' },
  },
  {
    name: 'Royal Kada Bangle', sku: 'GLD-BG-004', metal: 'Gold', purity: '22K', weight: 31.5, stock: 4,
    price: price(31.5, GOLD_22K_PER_GRAM, 0.12), mrpUp: 0.05, featured: true,
    description: 'A broad, solid-look kada with twin raised ridges. Hollow-core construction keeps the weight comfortable. Inner diameter 2.6 inches.',
    art: { kind: 'bangle', metal: 'gold', pattern: 'kada' },
  },
  {
    name: 'Plain Gold Band Ring', sku: 'GLD-RG-005', metal: 'Gold', purity: '22K', weight: 4.8, stock: 15,
    price: price(4.8, GOLD_22K_PER_GRAM, 0.12),
    description: 'A slim beaded-edge band for everyday wear or stacking. Available in sizes 10 to 22; we resize free of charge within 30 days.',
    art: { kind: 'ring', metal: 'gold', style: 'band' },
  },
  {
    name: 'Peacock Drop Pendant with Chain', sku: 'GLD-PD-006', metal: 'Gold', purity: '22K', weight: 7.3, stock: 8,
    price: price(7.3, GOLD_22K_PER_GRAM, 0.15),
    description: 'A teardrop pendant with a peacock-feather motif, on a 16 inch chain. A traditional gift for weddings and festivals.',
    art: { kind: 'pendant', metal: 'gold', pendant: 'drop' },
  },
  {
    name: 'Daily Wear Gold Stud Earrings', sku: 'GLD-ER-007', metal: 'Gold', purity: '22K', weight: 2.6, stock: 25,
    price: price(2.6, GOLD_22K_PER_GRAM, 0.14), featured: true,
    description: 'Round florets with a polished rim, sized to wear to work. Screw-back fastening so they stay put.',
    art: { kind: 'earrings', metal: 'gold', style: 'stud' },
  },
  {
    name: 'Bridal Layered Necklace Set', sku: 'GLD-NK-008', metal: 'Gold', purity: '22K', weight: 52, stock: 2,
    price: price(52, GOLD_22K_PER_GRAM, 0.13), mrpUp: 0.04,
    description: 'Two graduated strands joined at a central coin medallion. Made to order in 12 days. Weight shown is for the necklace only.',
    art: { kind: 'necklace', metal: 'gold', pendant: 'coin', layers: 2 },
  },
  {
    name: 'Rose Gold Link Bracelet', sku: 'GLD-BR-009', metal: 'Rose gold', purity: '18K', weight: 11.2, stock: 10,
    price: price(11.2, GOLD_18K_PER_GRAM, 0.16),
    description: 'Polished oval links in 18K rose gold with an adjustable clasp (6.5 to 7.5 inches). Easy to pair with a watch.',
    art: { kind: 'bracelet', metal: 'rose', style: 'link' },
  },
  {
    name: "Gents' Signet Ring", sku: 'GLD-RG-010', metal: 'Gold', purity: '22K', weight: 10.4, stock: 5,
    price: price(10.4, GOLD_22K_PER_GRAM, 0.12),
    description: 'A flat-top signet with a smooth plate, ready for engraving of initials or a family crest. Engraving takes 3 working days.',
    art: { kind: 'ring', metal: 'gold', style: 'signet' },
  },
];

const silver = [
  {
    name: 'Oxidised Jhumka Earrings', sku: 'SLV-ER-001', metal: 'Silver', purity: '925', weight: 14.5, stock: 20,
    price: price(14.5, SILVER_PER_GRAM, 0.35), featured: true,
    description: 'Oxidised sterling jhumkas with deep-cut detailing and a fringe of tiny silver bells. Hallmarked 925.',
    art: { kind: 'earrings', metal: 'silver', style: 'jhumka' },
  },
  {
    name: 'Payal Anklet, Pair', sku: 'SLV-AN-002', metal: 'Silver', purity: '925', weight: 38, stock: 14,
    price: price(38, SILVER_PER_GRAM, 0.3), featured: true, mrpUp: 0.08,
    description: 'A pair of anklets with nine ghungroo bells each. The bells ring softly and are firmly soldered. Adjustable length: 9 to 10.5 inches.',
    art: { kind: 'anklet', metal: 'silver' },
  },
  {
    name: 'Sterling Silver Box Chain', sku: 'SLV-CH-003', metal: 'Silver', purity: '925', weight: 11, stock: 30,
    price: price(11, SILVER_PER_GRAM, 0.3),
    description: 'A 1.6 mm box chain, 18 inches, with a spring-ring clasp. Anti-tarnish coated.',
    art: { kind: 'chain', metal: 'silver', style: 'link' },
  },
  {
    name: 'Hammered Silver Bangle', sku: 'SLV-BG-004', metal: 'Silver', purity: '925', weight: 34, stock: 11,
    price: price(34, SILVER_PER_GRAM, 0.3),
    description: 'Hand-hammered for a soft, light-catching texture. Sold singly in sizes 2.4, 2.6 and 2.8 inches.',
    art: { kind: 'bangle', metal: 'silver', pattern: 'hammered' },
  },
  {
    name: 'Lotus Pendant with Chain', sku: 'SLV-PD-005', metal: 'Silver', purity: '925', weight: 8, stock: 18,
    price: price(8, SILVER_PER_GRAM, 0.4), featured: true,
    description: 'A domed lotus medallion on a 16 inch chain. Gift-boxed.',
    art: { kind: 'pendant', metal: 'silver', pendant: 'coin' },
  },
  {
    name: 'Twisted Band Ring', sku: 'SLV-RG-006', metal: 'Silver', purity: '925', weight: 4.2, stock: 40,
    price: price(4.2, SILVER_PER_GRAM, 0.4),
    description: 'A simple twisted band that works alone or stacked. Sizes 10 to 20.',
    art: { kind: 'ring', metal: 'silver', style: 'band' },
  },
  {
    name: 'Silver Hoop Earrings', sku: 'SLV-ER-007', metal: 'Silver', purity: '925', weight: 6.5, stock: 28,
    price: price(6.5, SILVER_PER_GRAM, 0.4),
    description: 'Classic 30 mm hoops with a hinged closure. Light enough to wear all day.',
    art: { kind: 'earrings', metal: 'silver', style: 'hoop' },
  },
  {
    name: 'Charm Bracelet with Three Charms', sku: 'SLV-BR-008', metal: 'Silver', purity: '925', weight: 19, stock: 13,
    price: price(19, SILVER_PER_GRAM, 0.35), mrpUp: 0.1,
    description: 'A cable-chain bracelet with a heart, a coin and a drop charm. Extra charms fit on the same chain.',
    art: { kind: 'bracelet', metal: 'silver', style: 'charm' },
  },
  {
    name: 'Zircon Solitaire Studs', sku: 'SLV-ER-009', metal: 'Silver', purity: '925', weight: 2.2, stock: 35, gem: 'Cubic zirconia, 6 mm round, AAA grade',
    price: price(2.2, SILVER_PER_GRAM, 0.9),
    description: 'Rhodium-plated sterling studs set with 6 mm cubic zirconia that look the part for a fraction of the cost.',
    art: { kind: 'earrings', metal: 'silver', style: 'stud', gem: true },
  },
  {
    name: "Men's Silver Kada", sku: 'SLV-BG-010', metal: 'Silver', purity: '925', weight: 48, stock: 7,
    price: price(48, SILVER_PER_GRAM, 0.28),
    description: 'A heavy, open-ended kada with twin ridges. Slightly adjustable by hand for a close fit.',
    art: { kind: 'bangle', metal: 'silver', pattern: 'kada' },
  },
];

const diamond = [
  {
    name: 'Solitaire Engagement Ring, 0.50 ct', sku: 'DIA-RG-001', metal: 'White gold', purity: '18K', weight: 3.4, stock: 5,
    price: 89500, mrpUp: 0.09, featured: true, gem: '0.50 ct round brilliant, VS1 clarity, F colour, IGI certified',
    description: 'A four-prong round brilliant in 18K white gold, cut to maximise fire. Supplied with an IGI certificate and a presentation box.',
    art: { kind: 'ring', metal: 'plat', style: 'solitaire', gem: true },
  },
  {
    name: 'Halo Diamond Ring, 0.75 ct total', sku: 'DIA-RG-002', metal: 'White gold', purity: '18K', weight: 3.9, stock: 3,
    price: 124000, featured: true, gem: '0.40 ct centre stone plus 0.35 ct pavé halo, VS2, G colour',
    description: 'A centre diamond ringed by twelve pavé stones, which makes the centre look larger than it is. Sizes 10 to 20.',
    art: { kind: 'ring', metal: 'plat', style: 'halo', gem: true },
  },
  {
    name: 'Diamond Stud Earrings, 0.30 ct total', sku: 'DIA-ER-003', metal: 'White gold', purity: '18K', weight: 2.1, stock: 12,
    price: 38900, featured: true, gem: '2 x 0.15 ct round brilliant, SI1, G colour',
    description: 'Four-prong studs with a secure screw back. A first diamond piece that suits every outfit.',
    art: { kind: 'earrings', metal: 'plat', style: 'stud', gem: true },
  },
  {
    name: 'Teardrop Diamond Earrings', sku: 'DIA-ER-004', metal: 'White gold', purity: '18K', weight: 3.2, stock: 6,
    price: 67500, mrpUp: 0.07, gem: '2 x 0.25 ct pear-cut, VS2, G colour',
    description: 'Pear-cut diamonds that hang from a small bezel and a French wire. They move when you do.',
    art: { kind: 'earrings', metal: 'plat', style: 'drop', gem: true },
  },
  {
    name: 'Diamond Pendant Necklace', sku: 'DIA-NK-005', metal: 'White gold', purity: '18K', weight: 3.8, stock: 9,
    price: 52000, gem: '0.30 ct round brilliant, VS2, G colour',
    description: 'A single bezel-set diamond on an 18 inch white gold chain. Quiet and easy to layer.',
    art: { kind: 'necklace', metal: 'plat', pendant: 'gem', gem: true },
  },
  {
    name: 'Diamond Tennis Bracelet', sku: 'DIA-BR-006', metal: 'White gold', purity: '18K', weight: 11.5, stock: 2,
    price: 185000, gem: '36 round brilliants, 1.80 ct total, VS2, G colour',
    description: 'A continuous line of 36 matched diamonds in a flexible setting with a double-lock clasp. Length 7 inches.',
    art: { kind: 'bracelet', metal: 'plat', style: 'tennis', gem: true },
  },
  {
    name: 'Diamond Eternity Band', sku: 'DIA-RG-007', metal: 'White gold', purity: '18K', weight: 3.1, stock: 7,
    price: 72000, gem: '24 round brilliants, 0.60 ct total, VS2, G colour',
    description: 'Diamonds set all the way round the band, so the ring sparkles from every angle. Sizes 10 to 20.',
    art: { kind: 'ring', metal: 'plat', style: 'eternity', gem: true },
  },
  {
    name: 'Floral Cluster Diamond Pendant', sku: 'DIA-PD-008', metal: 'White gold', purity: '18K', weight: 3.3, stock: 8,
    price: 46500, mrpUp: 0.06, gem: '7 round brilliants, 0.35 ct total, SI1, G colour',
    description: 'Seven diamonds arranged as a flower on a 16 inch chain. A popular anniversary gift.',
    art: { kind: 'pendant', metal: 'plat', pendant: 'cluster', gem: true },
  },
  {
    name: 'Diamond-set Bangle', sku: 'DIA-BG-009', metal: 'White gold', purity: '18K', weight: 18.5, stock: 1,
    price: 225000, gem: '24 round brilliants, 1.20 ct total, VS2, G colour',
    description: 'A slim hinged bangle set with diamonds around the full circumference. Made to order in 3 weeks.',
    art: { kind: 'bangle', metal: 'plat', pattern: 'gems', gem: true },
  },
  {
    name: 'Rose Gold Diamond Hoops', sku: 'DIA-ER-010', metal: 'Rose gold', purity: '18K', weight: 4.6, stock: 10,
    price: 54900, featured: true, gem: '18 round brilliants, 0.45 ct total, SI1, G colour',
    description: 'Hoops with a line of pavé diamonds along the lower curve, in warm 18K rose gold. Hinged snap closure.',
    art: { kind: 'earrings', metal: 'rose', style: 'hoop', gem: true },
  },
];

const decorate = (list, category) =>
  list.map((p) => {
    const slug = slugify(p.name);
    return {
      ...p,
      category,
      slug,
      originalPrice: p.mrpUp ? Math.round((p.price * (1 + p.mrpUp)) / 100) * 100 : null,
      images: [1, 2, 3].map((n) => `/images/products/${slug}-${n}.svg`),
    };
  });

const products = [...decorate(gold, 'gold'), ...decorate(silver, 'silver'), ...decorate(diamond, 'diamond')];

module.exports = { categories, products };
