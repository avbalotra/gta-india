import type { CityPack, RawOsmDataset } from '../CityPack';
import mumbaiOsmData from './mumbaiOsmGraph.json';

const GRAPH = mumbaiOsmData as unknown as RawOsmDataset;

// Small South Mumbai test district (Churchgate & Marine Drive) loaded lazily via the Travel Screen!
// Notice zero engine code changes are needed to add this city — strictly data only.
export const MUMBAI_PACK: CityPack = {
  id: 'mumbai',
  name: 'Mumbai',
  district: 'Churchgate & Marine Drive',
  tagline: 'Art Deco seafront, humid breeze, yellow-black city taxis & Arabian Sea edge.',
  accentColor: '#38bdf8',

  attribution: {
    text: GRAPH.source,
    license: GRAPH.license,
    url: GRAPH.attributionUrl,
    areaName: GRAPH.areaName,
    sizeMeters: GRAPH.sizeMeters,
    timestamp: GRAPH.timestamp,
  },

  terrain: {
    districtSize: 720,
    terrainSize: 960,
    terrainSegments: 64,
    horizonSkirtSize: 3200,
    baseElevation: 0.35,
    rollAmplitude: 0.35,
    worldClamp: 350,
    concreteRgb: [0.66, 0.64, 0.6],
    earthRgb: [0.58, 0.56, 0.52],
    grassRgb: [0.34, 0.52, 0.38],
    skirtColor: '#2a6f8f',
    // Arabian Sea strip running along the West edge of Marine Drive!
    sea: {
      color: '#1b6d8f',
      x: -480,
      z: -160,
      width: 520,
      length: 2200,
      rotationY: -0.49,
    },
  },

  roads: {
    graphData: GRAPH,
    showcaseEdgeId: GRAPH.showcaseEdgeId,
    kerbWidth: 0.38,
    footpathWidth: 3.4,
    surfaceLift: 0.12,
    showcaseYellowBlackKerb: false,
    asphaltBaseColor: '#56595e',
    paverBaseColor: '#c2bdb3',
    paverAccentColor: '#7a8a99',
    speedBreakerUs: [],
    streetSignLocal: 'नेताजी सुभाषचंद्र बोस मार्ग',
    streetSignEn: 'MARINE DRIVE  ·  ONE WAY ↑',
    fallbackAreaName: 'Churchgate',
  },

  spawn: {
    x: -229.0,
    z: -108.0,
    heading: -0.51,
    titleLookAt: [-185, 5.2, -195],
  },

  fastTravel: [
    { id: 'marine', label: 'Marine Drive', subtitle: 'Seafront Row', x: -229.0, z: -108.0, heading: -0.51 },
    { id: 'dinshaw', label: 'Dinshaw Wachha', subtitle: 'Churchgate', x: 148.33, z: -210.76, heading: 1.24 },
    { id: 'tata', label: 'Jamshedji Tata', subtitle: 'Nariman Link', x: 47.5, z: 23.27, heading: 2.54 },
    { id: 'cama', label: 'Madame Cama', subtitle: 'East Corridor', x: 29.27, z: 55.44, heading: -2.1 },
  ],

  buildingKit: {
    // Sea-salt pastel Art Deco Mumbai palette
    wallPalette: ['#f2ead7', '#9dd1c4', '#f2b8a8', '#f3dc94', '#bcd6e8', '#e6e2da', '#e5c1b8', '#cfd9d4'],
    trimPalette: ['#f8fafc', '#d8d0c0', '#64748b', '#c6d6de'],
    contextPalette: ['#cfd6db', '#dce2e6', '#c5ccd1', '#e0d6c8', '#b8cdd6'],
    roofStyle: 'stepped_deco',
    defaultFloorsMin: 4,
    defaultFloorsRange: 2.8,
    shops: [
      { mr: 'सागर इराणी कॅफे', en: 'SAGAR IRANI CAFE', sub: 'BUN MASKA · IRANI CHAI', bg: '#7c2d12', fg: '#fef3c7', accent: '#fde047', awningA: '#0f766e', awningB: '#f0fdfa' },
      { mr: 'मरीन बुक कॉर्नर', en: 'MARINE BOOK CORNER', sub: 'NOVELS · MAGAZINES · MAPS', bg: '#1e3a8a', fg: '#f8fafc', accent: '#93c5fd', awningA: '#1d4ed8', awningB: '#f8fafc' },
      { mr: 'आझाद बेकरी', en: 'AZAD BAKERY', sub: 'BRUN PAV · KHARI · PUFFS', bg: '#713f12', fg: '#fef9c3', accent: '#fdba74', awningA: '#b45309', awningB: '#fef9c3' },
      { mr: 'वसंत ज्यूस सेंटर', en: 'VASANT JUICE BAR', sub: 'SUGARCANE · MANGO · LIME', bg: '#15803d', fg: '#fef9c3', accent: '#fde047', awningA: '#16a34a', awningB: '#fefce8' },
      { mr: 'समता क्लॉथ स्टोअर्स', en: 'SAMATA TEXTILES', sub: 'COTTON · SILK · SHIRTS', bg: '#831843', fg: '#f8fafc', accent: '#fbcfe8', awningA: '#be185d', awningB: '#fdf2f8' },
      { mr: 'कोस्टल हार्डवेअर', en: 'COASTAL HARDWARE', sub: 'MARINE PAINTS · TOOLS', bg: '#0c4a6e', fg: '#f8fafc', accent: '#7dd3fc', awningA: '#0284c7', awningB: '#f0f9ff' },
      { mr: 'शंकर टेलर्स', en: 'SHANKAR TAILORS', sub: 'BESPOKE SUITS & ALTERS', bg: '#312e81', fg: '#f8fafc', accent: '#c7d2fe', awningA: '#4338ca', awningB: '#eef2ff' },
      { mr: 'कोळीवाडा फ्रेश', en: 'KOLIWADA MARKET', sub: 'MORNING CATCH · SPICES', bg: '#0f766e', fg: '#fef08a', accent: '#5eead4', awningA: '#0284c7', awningB: '#e0f2fe' },
    ],
    societies: [
      { mr: 'समुद्र दर्शन सोसायटी', en: 'SAMUDRA DARSHAN' },
      { mr: 'सीफेस अपार्टमेंट्स', en: 'SEAFACE APARTMENTS' },
    ],
    chaiStalls: [
      { u: 32, side: 1, mr: 'सी-ब्रीझ चहा', en: 'MASALA CHAI · SNACKS', awningColor: '#0284c7' },
    ],
    busStops: [
      { u: 88, side: 1, headerLocal: 'बस थांबा · मार्ग १', routeEn: 'BUS STOP  ·  CHURCHGATE — WORLI', roofColor: '#dc2626' },
    ],
    treeColors: { primary: '#2d7a45', secondary: '#3c9152', accent: '#1f6e3a' },
    treeSpots: [
      { u: 18, side: -1 },
      { u: 48, side: -1 },
      { u: 78, side: -1 },
      { u: 110, side: -1 },
      { u: 142, side: -1 },
      { u: 168, side: -1 },
    ],
    bougainvilleaColors: ['#e11d48', '#f43f5e'],
    poleOffsetFromKerb: 0.36,
    poleSpacing: 18,
    leftBands: [],
    rightBands: [
      { u0: 10, u1: 26, type: 'building' },
      { u0: 27, u1: 38, type: 'chai_gap' },
      { u0: 39, u1: 56, type: 'building' },
      { u0: 57, u1: 73, type: 'building' },
      { u0: 74, u1: 94, type: 'building' },
      { u0: 95, u1: 116, type: 'compound' },
      { u0: 117, u1: 134, type: 'building' },
      { u0: 135, u1: 152, type: 'building' },
      { u0: 153, u1: 170, type: 'building' },
      { u0: 171, u1: 184, type: 'building' },
    ],
    // Open western Arabian Sea promenade on Marine Drive!
    frontSides: ['right'],
  },

  props: {
    hasOverheadWires: false, // cleaner promenade sightlines along Marine Drive
    hasWaterTanks: true,
    hasSolarPanels: false,
    hasScooters: true,
    scooterColors: ['#f8fafc', '#0284c7', '#1e293b', '#e11d48'],
    stoolColors: ['#0284c7', '#facc15', '#dc2626'],
    bollardColor: '#cbd5e1',
  },

  trafficMix: {
    carPoolSize: 20,
    showcaseSeedCount: 4,
    cruiseSpeedMinMs: 8.6,
    cruiseSpeedMaxMs: 12.8,
    // Iconic Mumbai yellow-and-black city taxi dominance mixed with coastal white/silver cars!
    colors: ['#facc15', '#facc15', '#facc15', '#facc15', '#f8fafc', '#cbd5e1', '#1e293b', '#0284c7'],
    secondaryRoofColor: '#111827',
    ambientHint: 'Yellow-black taxis & city cars',
  },

  weather: {
    defaultTempC: 31,
    defaultTimeOfDay: 16.3, // Golden humid Arabian Sea afternoon!
    sunXScale: 1.0,
    sunZ: 0.45,
    fogDensity: 0.00205,
    dayZenith: '#2c82c9',
    dayHorizon: '#d0e6f0',
    dayGround: '#8b959c',
    daySun: '#ffe9c4',
    introToast: 'Churchgate · Marine Drive Seafront',
  },

  audio: {
    ambientKind: 'coastal_breeze',
    ambientVolume: 0.06,
    ambientFilterHz: 520,
    hornFreqA: 395,
    hornFreqB: 495,
  },
};
