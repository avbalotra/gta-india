import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { ROAD_GRAPH, sampleEdgeAt } from './RoadGraph';

interface RoadGraphDebugProps {
  visible: boolean;
}

function createNodeLabelTexture(text: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
  ctx.fillRect(4, 6, 248, 52);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 6, 248, 52);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 32);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Debug overlay toggled with the B key:
// - Amber/cyan spheres + labels for every graph node (junction ID, degree, elevation)
// - Color-coded edge centerlines by speed limit (emerald 90-100, sky 60-80, violet 40-50)
// - White tick bars at exact trimmed junction port boundaries
// - Directional arrow cones along EVERY lane proving Indian left-hand traffic & roundabout flow!
export function RoadGraphDebug({ visible }: RoadGraphDebugProps) {
  const arrowsRef = useRef<THREE.InstancedMesh>(null);

  const assets = useMemo(() => {
    // Build colored edge centerlines + port ticks as one LineSegments geometry
    const linePos: number[] = [];
    const lineCol: number[] = [];
    const color = new THREE.Color();

    const arrowData: { x: number; y: number; z: number; yaw: number; color: string }[] = [];

    for (const edge of ROAD_GRAPH.edges) {
      const hex =
        edge.speedLimitKmh >= 90
          ? '#34d399'
          : edge.speedLimitKmh >= 60
            ? '#38bdf8'
            : '#c084fc';
      color.set(hex);

      for (let i = 0; i < edge.samples.length - 1; i++) {
        const a = edge.samples[i];
        const b = edge.samples[i + 1];
        linePos.push(a.x, a.y + 1.2, a.z, b.x, b.y + 1.2, b.z);
        lineCol.push(color.r, color.g, color.b, color.r, color.g, color.b);
      }

      // White port trim boundary bars at both edge ends
      for (const sp of [edge.samples[0], edge.samples[edge.samples.length - 1]]) {
        const rx = -sp.tz;
        const rz = sp.tx;
        linePos.push(
          sp.x - rx * edge.halfWidth, sp.y + 0.9, sp.z - rz * edge.halfWidth,
          sp.x + rx * edge.halfWidth, sp.y + 0.9, sp.z + rz * edge.halfWidth
        );
        lineCol.push(1, 1, 1, 1, 1, 1);
      }

      // Spawn directional arrows inside EVERY lane!
      const step = Math.max(16, Math.min(36, edge.totalLen / 3));
      const { lanesForward, lanesBackward, laneWidth, halfWidth } = edge;

      for (let d = step * 0.5; d < edge.totalLen - 4; d += step) {
        const s = sampleEdgeAt(edge, d);
        const leftX = s.tz;
        const leftZ = -s.tx;
        // Forward lanes (from -> to): on LEFT side for two_way, full carriageway for one_way
        for (let l = 0; l < lanesForward; l++) {
          const offsetFromLeft = (l + 0.5) * laneWidth;
          const signedLeft = halfWidth - offsetFromLeft;
          arrowData.push({
            x: s.x + leftX * signedLeft,
            y: s.y + 1.05,
            z: s.z + leftZ * signedLeft,
            yaw: Math.atan2(s.tx, s.tz), // cone points +Z when rotated X +90°
            color: '#4ade80',
          });
        }
        // Backward lanes (to -> from): opposite LEFT side (which is RIGHT of edge forward tangent!)
        for (let l = 0; l < lanesBackward; l++) {
          const offsetFromRight = (l + 0.5) * laneWidth;
          const signedLeft = -halfWidth + offsetFromRight;
          arrowData.push({
            x: s.x + leftX * signedLeft,
            y: s.y + 1.05,
            z: s.z + leftZ * signedLeft,
            yaw: Math.atan2(-s.tx, -s.tz),
            color: '#fb923c',
          });
        }
      }
    }

    // Node radius ring outlines
    for (const node of ROAD_GRAPH.nodes) {
      const segs = 24;
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        linePos.push(
          node.x + Math.cos(a0) * node.radius, node.y + 0.95, node.z + Math.sin(a0) * node.radius,
          node.x + Math.cos(a1) * node.radius, node.y + 0.95, node.z + Math.sin(a1) * node.radius
        );
        const col = node.kind === 'roundabout_node' ? [0.13, 0.83, 0.93] : [0.98, 0.75, 0.14];
        lineCol.push(col[0], col[1], col[2], col[0], col[1], col[2]);
      }
    }

    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
    lineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineCol, 3));

    const arrowGeo = new THREE.ConeGeometry(0.95, 3.0, 4);
    arrowGeo.rotateX(Math.PI / 2);

    const nodeLabels = ROAD_GRAPH.nodes.map((node) => ({
      node,
      tex: createNodeLabelTexture(`${node.id} · ${node.edgeIds.length}w · y${node.y.toFixed(0)}`),
    }));

    return { lineGeo, arrowGeo, arrowData, nodeLabels };
  }, []);

  useEffect(() => {
    const mesh = arrowsRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    for (let i = 0; i < assets.arrowData.length; i++) {
      const a = assets.arrowData[i];
      dummy.position.set(a.x, a.y, a.z);
      dummy.rotation.set(0, a.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      col.set(a.color);
      mesh.setColorAt(i, col);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [assets, visible]);

  useEffect(() => {
    return () => {
      assets.lineGeo.dispose();
      assets.arrowGeo.dispose();
      assets.nodeLabels.forEach((nl) => nl.tex.dispose());
    };
  }, [assets]);

  if (!visible) return null;

  return (
    <group name="road-graph-debug">
      {/* Colored edge centerlines, node radii & port boundary ticks */}
      <lineSegments geometry={assets.lineGeo}>
        <lineBasicMaterial vertexColors depthTest={false} transparent opacity={0.95} />
      </lineSegments>

      {/* Directional lane arrows (green = edge forward, orange = edge backward) */}
      <instancedMesh
        ref={arrowsRef}
        args={[assets.arrowGeo, undefined, assets.arrowData.length]}
      >
        <meshBasicMaterial depthTest={false} transparent opacity={0.92} />
      </instancedMesh>

      {/* Node spheres + crisp floating ID labels */}
      {assets.nodeLabels.map(({ node, tex }) => (
        <group key={node.id} position={[node.x, node.y, node.z]}>
          <mesh position={[0, 1.8, 0]}>
            <sphereGeometry args={[1.65, 10, 10]} />
            <meshBasicMaterial
              color={node.kind === 'roundabout_node' ? '#22d3ee' : '#facc15'}
              depthTest={false}
              transparent
              opacity={0.95}
            />
          </mesh>
          <sprite position={[0, 7.2, 0]} scale={[14, 3.5, 1]}>
            <spriteMaterial map={tex} depthTest={false} transparent />
          </sprite>
        </group>
      ))}
    </group>
  );
}
