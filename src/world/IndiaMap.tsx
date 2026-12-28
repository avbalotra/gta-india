import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { skyState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';
import { getActiveCity } from './ActiveCity';
import { WORLD_BOUNDS, getTerrainColor } from './Biomes';
import { HorizonRidges } from './HorizonRidges';
import { createAsphaltPbrMaps, createKerbPbrMaps } from './PbrTextures';
import { ReflectiveWater } from './ReflectiveWater';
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

interface IndiaMapProps {
  quality: GraphicsQuality;
}

export function IndiaMap({ quality }: IndiaMapProps) {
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
    const asphaltPbr = createAsphaltPbrMaps();
    const kerbPbr = createKerbPbrMaps();
    const edgesGeo = buildMergedEdgesGeometry();
    const junctionsGeo = buildMergedJunctionsGeometry();
    const kerbsGeo = buildMergedKerbsGeometry();
    const markingsGeo = buildMergedMarkingsGeometry();
    const footpathsGeo = buildShowcaseFootpathsGeometry();
    return { asphaltTex, paverTex, asphaltPbr, kerbPbr, edgesGeo, junctionsGeo, kerbsGeo, markingsGeo, footpathsGeo };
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
      roadAssets.asphaltPbr.dispose();
      roadAssets.kerbPbr.dispose();
    };
  }, [terrainGeo, roadAssets]);

  const sea = city.terrain.sea;
  const skirtMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const skirtCols = useMemo(
    () => ({
      day: new THREE.Color(city.terrain.skirtColor),
      horizon: new THREE.Color(city.weather.dayHorizon),
      night: new THREE.Color('#14233d'),
      gold: new THREE.Color('#d99b66'),
      out: new THREE.Color(),
    }),
    [city.terrain.skirtColor, city.weather.dayHorizon]
  );

  // Smoothly tint distant horizon skirt so outer terrain dissolves cleanly into sky dome fog
  useFrame(() => {
    if (!skirtMatRef.current) return;
    const golden = Math.max(0, 1 - Math.abs(skyState.sunElevation - 0.13) / 0.27) * (1 - skyState.nightFactor * 0.5);
    skirtCols.out
      .copy(skirtCols.day)
      .lerp(skirtCols.horizon, 0.45)
      .lerp(skirtCols.gold, golden * 0.55)
      .lerp(skirtCols.night, skyState.nightFactor);
    skirtMatRef.current.color.copy(skirtCols.out);
  });

  return (
    <group name={`district-ground-${city.id}`}>
      {/* Distant horizon skirt dissolving smoothly into atmospheric distance fog */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.35, 0]} receiveShadow>
        <planeGeometry args={[WORLD_BOUNDS.horizonSkirtSize, WORLD_BOUNDS.horizonSkirtSize, 1, 1]} />
        <meshStandardMaterial ref={skirtMatRef} color={city.terrain.skirtColor} roughness={0.98} metalness={0} />
      </mesh>

      {/* Ridged/fBM displaced Deccan mesas, coastal headlands & Himalayan-inspired north peaks */}
      <HorizonRidges quality={quality} />

      {/* Throttled planar-reflective & refractive water body defined by CityPack */}
      {sea && <ReflectiveWater water={sea} quality={quality} />}

      {/* Main district ground plane */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial vertexColors roughness={0.95} metalness={0.01} />
      </mesh>

      {/* 1. OpenStreetMap Trimmed Road Edges with calibrated PBR asphalt maps */}
      <mesh geometry={roadAssets.edgesGeo} receiveShadow>
        <meshStandardMaterial
          map={roadAssets.asphaltTex}
          roughnessMap={quality !== 'low' ? roadAssets.asphaltPbr.roughnessMap : undefined}
          bumpMap={quality !== 'low' ? roadAssets.asphaltPbr.bumpMap : undefined}
          bumpScale={0.04}
          roughness={0.92}
          metalness={0.04}
        />
      </mesh>

      {/* 2. Exact Junction Slabs */}
      <mesh geometry={roadAssets.junctionsGeo} receiveShadow>
        <meshStandardMaterial
          map={roadAssets.asphaltTex}
          roughnessMap={quality !== 'low' ? roadAssets.asphaltPbr.roughnessMap : undefined}
          bumpMap={quality !== 'low' ? roadAssets.asphaltPbr.bumpMap : undefined}
          bumpScale={0.04}
          roughness={0.92}
          metalness={0.04}
        />
      </mesh>

      {/* 3. Weathered Painted Concrete Kerbs */}
      <mesh geometry={roadAssets.kerbsGeo} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          roughnessMap={quality !== 'low' ? roadAssets.kerbPbr.roughnessMap : undefined}
          bumpMap={quality !== 'low' ? roadAssets.kerbPbr.bumpMap : undefined}
          bumpScale={0.03}
          roughness={0.9}
          metalness={0.02}
        />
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
        <meshStandardMaterial
          map={roadAssets.paverTex}
          bumpMap={quality !== 'low' ? roadAssets.kerbPbr.bumpMap : undefined}
          bumpScale={0.03}
          roughness={0.9}
          metalness={0.02}
        />
      </mesh>
    </group>
  );
}
