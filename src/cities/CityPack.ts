// Pure data contract describing one playable city district.
// Engine, renderer, traffic, audio, and UI code read ONLY from CityPack — zero city-specific branches!

export interface RawOsmNode {
  id: string;
  x: number;
  z: number;
  kind: 'junction';
}

export interface RawOsmEdge {
  id: string;
  osmWayId: number;
  name: string;
  from: string;
  to: string;
  kind: 'arterial' | 'collector' | 'street';
  direction: 'two_way' | 'one_way';
  lanesForward: number;
  lanesBackward: number;
  laneWidth: number;
  speedLimitKmh: number;
  points: [number, number][];
}

export interface RawOsmDataset {
  source: string;
  license: string;
  attributionUrl: string;
  areaName: string;
  timestamp: string | null;
  sizeMeters: [number, number];
  showcaseEdgeId: string;
  nodes: RawOsmNode[];
  edges: RawOsmEdge[];
}

export interface ShopSignSpec {
  mr: string;
  en: string;
  sub: string;
  bg: string;
  fg: string;
  accent: string;
  awningA: string;
  awningB: string;
}

export interface ShowcaseBandSpec {
  u0: number;
  u1: number;
  type: 'building' | 'compound' | 'chai_gap';
}

export interface StoryWaypointData {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
  requireStop?: boolean;
  holdSec?: number;
  color: string;
}

export interface StoryPackData {
  id: string;
  title: string;
  titleLocal: string;
  character: string;
  characterRole: string;
  characterInitials: string;
  timeLimitSec: number;
  startBeacon: { x: number; z: number; radius: number };
  baseReward: number;
  escapeBonus: number;
  speedBonus: number;
  goldTimeSec: number;
  silverTimeSec: number;
  briefingText: string;
  introLine: string;
  wp0Line: string;
  complicationLine: string;
  chaseLine: string;
  escapeLine: string;
  waypoints: StoryWaypointData[];
}

export interface CitySummary {
  id: string;
  name: string;
  district: string;
  tagline: string;
  areaLabel: string;
  tempLabel: string;
  trafficLabel: string;
  accentColor: string;
}

export interface CityPack {
  id: string;
  name: string;
  district: string;
  tagline: string;
  accentColor: string;

  attribution: {
    text: string;
    license: string;
    url: string;
    areaName: string;
    sizeMeters: [number, number];
    timestamp: string | null;
  };

  terrain: {
    districtSize: number;
    terrainSize: number;
    terrainSegments: number;
    horizonSkirtSize: number;
    baseElevation: number;
    rollAmplitude: number;
    worldClamp: number;
    concreteRgb: [number, number, number];
    earthRgb: [number, number, number];
    grassRgb: [number, number, number];
    skirtColor: string;
    sea?: {
      color: string;
      x: number;
      z: number;
      width: number;
      length: number;
      rotationY: number;
    };
  };

  roads: {
    graphData: RawOsmDataset;
    showcaseEdgeId: string;
    kerbWidth: number;
    footpathWidth: number;
    surfaceLift: number;
    showcaseYellowBlackKerb: boolean;
    asphaltBaseColor: string;
    paverBaseColor: string;
    paverAccentColor: string;
    speedBreakerUs: number[];
    streetSignLocal: string;
    streetSignEn: string;
    fallbackAreaName: string;
  };

  spawn: {
    x: number;
    z: number;
    heading: number;
    titleLookAt: [number, number, number];
  };

  fastTravel: {
    id: string;
    label: string;
    subtitle: string;
    x: number;
    z: number;
    heading: number;
  }[];

  buildingKit: {
    wallPalette: string[];
    trimPalette: string[];
    contextPalette: string[];
    roofStyle: 'flat_parapet' | 'stepped_deco';
    defaultFloorsMin: number;
    defaultFloorsRange: number;
    shops: ShopSignSpec[];
    societies: { mr: string; en: string }[];
    chaiStalls: { u: number; side: -1 | 1; mr: string; en: string; awningColor: string }[];
    busStops: { u: number; side: -1 | 1; headerLocal: string; routeEn: string; roofColor: string }[];
    treeColors: { primary: string; secondary: string; accent: string };
    treeSpots: { u: number; side: -1 | 1; accent?: boolean }[];
    bougainvilleaColors: string[];
    poleOffsetFromKerb: number;
    poleSpacing: number;
    leftBands: ShowcaseBandSpec[];
    rightBands: ShowcaseBandSpec[];
    frontSides: ('left' | 'right')[]; // e.g., coastal promenade leaves sea side open!
  };

  props: {
    hasOverheadWires: boolean;
    hasWaterTanks: boolean;
    hasSolarPanels: boolean;
    hasScooters: boolean;
    scooterColors: string[];
    stoolColors: string[];
    bollardColor: string;
  };

  trafficMix: {
    carPoolSize: number;
    showcaseSeedCount: number;
    cruiseSpeedMinMs: number;
    cruiseSpeedMaxMs: number;
    colors: string[];
    secondaryRoofColor?: string; // e.g., black-roof classic yellow/black city taxis in Mumbai!
    ambientHint: string;
  };

  weather: {
    defaultTempC: number;
    defaultTimeOfDay: number;
    sunXScale: number;
    sunZ: number;
    fogDensity: number;
    dayZenith: string;
    dayHorizon: string;
    dayGround: string;
    daySun: string;
    introToast: string;
  };

  audio: {
    ambientKind: 'urban_warm' | 'coastal_breeze';
    ambientVolume: number;
    ambientFilterHz: number;
    hornFreqA: number;
    hornFreqB: number;
  };

  story?: StoryPackData;
}
