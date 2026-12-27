// Thin compatibility wrapper backed 100% by the single-source-of-truth ROAD_GRAPH!
export {
  ROAD_GRAPH,
  INDIA_GATE_CENTER,
  ROUNDABOUT_RADIUS,
  BRIDGE_CENTER,
  KERB_WIDTH,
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
  buildMarineDrivePromenade,
  createCleanAsphaltTexture,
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
} from './RoadGraph';

import { ROAD_GRAPH } from './RoadGraph';
export type RoadSample = import('./RoadGraph').EdgeSample;

// Backward-compatible view for modules iterating road segments
export const ROAD_SEGMENTS = ROAD_GRAPH.edges.map((e) => ({
  id: e.id,
  name: e.name,
  kind: e.kind,
  halfWidth: e.halfWidth,
  closed: false,
  samples: e.samples,
}));
