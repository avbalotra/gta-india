import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { getActiveCity } from './ActiveCity';
import { WORLD_BOUNDS, getTerrainColor } from './Biomes';
import {
  buildMergedEdgesGeometry,
  buildMergedJunctionsGeometry,
  buildMergedKerbsGeometry,
  buildMergedMarkingsGeometry,
  buildShowcaseFootpathsGeometry,
  createCleanAsphaltTexture,
  createPaverTexture,
  getTerrainHeight,
} from './RoadGraph';

export function IndiaMap() {
  const city = getActiveCity();

  const terrainGeo = useMemo(() => {
    const { terrainSize, terrainSegments } = WORLD_BOUNDS;
    const geo = new THREE.PlaneGeometry(terrainSize, terrainSize, terrainSegments, terrainSegments);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      pos.setY(i, getTerrainHeight(pos.getX(i), pos.getZ(i)));
    }
    geo.computeVertexNormals();

    const norm = geo.attributes.normal;
    const colors = new Float32Array(pos.count * 3);
    const tmp = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      getTerrainColor(pos.getX(i), pos.getY(i), pos.getZ(i), norm.getY(i), tmp);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [city.id]);

  const roadAssets = useMemo(() => {
    const asphaltTex = createCleanAsphaltTexture(city.roads.asphaltBaseColor);
    const paverTex = createPaverTexture(city.roads.paverBaseColor, city.roads.paverAccentColor);
    const edgesGeo = buildMergedEdgesGeometry();
    const junctionsGeo = buildMergedJunctionsGeometry();
    const kerbsGeo = buildMergedKerbsGeometry();
    const markingsGeo = buildMergedMarkingsGeometry();
    const footpathsGeo = buildShowcaseFootpathsGeometry();
    return { asphaltTex, paverTex, edgesGeo, junctionsGeo, kerbsGeo, markingsGeo, footpathsGeo };
  }, [city.id]);

  useEffect(() => {
    return () => {
      terrainGeo.dispose();
      roadAssets.edgesGeo.dispose();
      roadAssets.junctionsGeo.dispose();
      roadAssets.kerbsGeo.dispose();
      roadAssets.markingsGeo.dispose();
      roadAssets.footpathsGeo.dispose();
      roadAssets.asphaltTex.dispose();
      roadAssets.paverTex.dispose();
    };
  }, [terrainGeo, roadAssets]);

  const sea = city.terrain.sea;

  return (
    <group name={`district-ground-${city.id}`}>
      {/* Distant horizon skirt matching the active city pack */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]} receiveShadow>
        <planeGeometry args={[WORLD_BOUNDS.horizonSkirtSize, WORLD_BOUNDS.horizonSkirtSize, 1, 1]} />
        <meshStandardMaterial color={city.terrain.skirtColor} roughness={0.96} metalness={0} />
      </mesh>

      {/* Optional coastal sea plane defined solely by CityPack.terrain.sea */}
      {sea && (
        <mesh
          rotation={[-Math.PI / 2, 0, sea.rotationY]}
          position={[sea.x, 0.25, sea.z]}
          receiveShadow
        >
          <planeGeometry args={[sea.width, sea.length, 1, 1]} />
          <meshStandardMaterial color={sea.color} roughness={0.18} metalness={0.35} />
        </mesh>
      )}

      {/* Main district ground plane */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} metalness={0.01} />
      </mesh>

      {/* 1. OpenStreetMap Trimmed Road Edges */}
      <mesh geometry={roadAssets.edgesGeo} receiveShadow>
        <meshStandardMaterial map={roadAssets.asphaltTex} roughness={0.86} metalness={0.03} />
      </mesh>

      {/* 2. Exact Junction Slabs */}
      <mesh geometry={roadAssets.junctionsGeo} receiveShadow>
        <meshStandardMaterial map={roadAssets.asphaltTex} roughness={0.86} metalness={0.03} />
      </mesh>

      {/* 3. Alternating Painted Concrete Kerbs */}
      <mesh geometry={roadAssets.kerbsGeo} receiveShadow castShadow>
        <meshStandardMaterial vertexColors roughness={0.84} metalness={0.02} />
      </mesh>

      {/* 4. Lane Markings & Crosswalks */}
      <mesh geometry={roadAssets.markingsGeo} receiveShadow>
        <meshStandardMaterial
          vertexColors
          roughness={0.7}
          metalness={0.02}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>

      {/* 5. Interlocking Concrete Paver Footpaths along the showcase street */}
      <mesh geometry={roadAssets.footpathsGeo} receiveShadow>
        <meshStandardMaterial map={roadAssets.paverTex} roughness={0.9} metalness={0.02} />
      </mesh>
    </group>
  );
}
