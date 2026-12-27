// Thin compatibility wrapper backed 100% by the Pune OpenStreetMap ROAD_GRAPH
export {
  ROAD_GRAPH,
  OSM_ATTRIBUTION,
  SHOWCASE_EDGE_ID,
  SHOWCASE_EDGE,
  SHOWCASE_LENGTH,
  SPEED_BREAKERS,
  KERB_WIDTH,
  FOOTPATH_WIDTH,
  ROAD_SURFACE_LIFT,
  ALL_ROAD_SAMPLES,
  findNearestRoad,
  findNearestNode,
  findNearestEdge,
  findClosestRoadGlobal,
  isClearOfRoadGraph,
  getRoadGraphClearance,
  getTerrainHeight,
  getDrivableHeight,
  buildMergedEdgesGeometry,
  buildMergedJunctionsGeometry,
  buildMergedKerbsGeometry,
  buildMergedMarkingsGeometry,
  buildShowcaseFootpathsGeometry,
  createCleanAsphaltTexture,
  createPaverTexture,
  sampleEdgeAt,
} from './RoadGraph';

export type {
  RoadKind,
  RoadDirection,
  RoadNode,
  RoadEdge,
  EdgeSample,
  JunctionPort,
  RoadGraph,
  SpeedBreakerDef,
} from './RoadGraph';

import { ROAD_GRAPH } from './RoadGraph';
export type RoadSample = import('./RoadGraph').EdgeSample;

export const ROAD_SEGMENTS = ROAD_GRAPH.edges.map((e) => ({
  id: e.id,
  name: e.name,
  kind: e.kind,
  halfWidth: e.halfWidth,
  closed: false,
  samples: e.samples,
}));
