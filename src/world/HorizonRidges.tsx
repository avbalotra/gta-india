import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getActiveCity } from './ActiveCity';
import { clamp, lerp, smoothstep } from './Biomes';
import { fbm2D, ridgedFbm2D } from './PbrTextures';
import { skyState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

interface HorizonRidgesProps {
  quality: GraphicsQuality;
}

// Multi-octave ridged + fBM noise-displaced surrounding mountain ring:
// - Inland cities (e.g. Pune): Deccan Sahyadri basalt mesas & ridges with Himalayan-inspired snow peaks on North arc
// - Coastal cities (e.g. Mumbai): Dramatic Western Ghats headlands framing East/North, keeping West sea horizon open!
export function HorizonRidges({ quality }: HorizonRidgesProps) {
  const city = getActiveCity();
  const isCoastal = Boolean(city.terrain.sea && city.terrain.sea.width > 300);
  const sssUniforms = useRef({
    uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3) },
    uSunColor: { value: new THREE.Color('#fff1cf') },
    uSnowRim: { value: 0.48 },
  });

  const geo = useMemo(() => {
    const radialSegs = quality === 'low' ? 64 : 112;
    const ringSegs = quality === 'low' ? 10 : 18;
    const innerR = Math.max(540, city.terrain.districtSize * 0.56);
    const outerR = innerR + 1350;

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let ir = 0; ir <= ringSegs; ir++) {
      const fr = ir / ringSegs;
      const radius = lerp(innerR, outerR, fr);
      // Smooth bell envelope so inner & outer edges tuck cleanly below terrain skirt (zero hard seam!)
      const edgeEnv = smoothstep(0.0, 0.24, fr) * (1.0 - smoothstep(0.76, 1.0, fr));

      for (let ia = 0; ia <= radialSegs; ia++) {
        const fa = ia / radialSegs;
        const angle = fa * Math.PI * 2;
        const x = Math.cos(angle) * radius;
        const z = Math.sin(angle) * radius;

        // Open the western Arabian Sea vista on coastal districts (cos(angle) < -0.15 = West)
        const coastalMask = isCoastal
          ? smoothstep(-0.35, 0.28, Math.cos(angle)) * (1.0 - smoothstep(0.6, 1.0, -Math.sin(angle) * 0.0))
          : 1.0;

        // Multi-octave ridged multifractal peaks + broad Deccan plateau mesas
        const ridge = ridgedFbm2D(x * 0.00145 + 2.7, z * 0.00145 - 1.3, 5);
        const macro = fbm2D(x * 0.0008 + 7.1, z * 0.0008 + 3.4, 3);
        const detail = fbm2D(x * 0.0062 - 4.2, z * 0.0062 + 1.9, 3);

        // Northern arc rises taller into Himalayan-inspired jagged snow-capped backdrop
        const northBoost = smoothstep(0.15, -0.85, Math.sin(angle));
        const basePeak = (ridge * 165 + macro * 95 + (detail - 0.5) * 34) * (0.68 + northBoost * 0.92);
        // Subtle Sahyadri stepped basalt terrace quantization on medium slopes
        const terrace = Math.floor(basePeak / 48) * 48 * 0.14 + basePeak * 0.86;
        const h = -1.2 + Math.max(0, terrace * edgeEnv * coastalMask);

        positions.push(x, h, z);
        uvs.push(fa * 8, fr * 2);
      }
    }

    const row = radialSegs + 1;
    for (let ir = 0; ir < ringSegs; ir++) {
      for (let ia = 0; ia < radialSegs; ia++) {
        const a = ir * row + ia;
        const b = a + 1;
        const c = a + row;
        const d = c + 1;
        // Outward/upward winding
        indices.push(a, c, b, b, c, d);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    g.computeVertexNormals();

    // Slope & elevation vertex color masks: sand/scree base -> dry olive grass -> basalt rock -> snow caps
    const norm = g.attributes.normal;
    const pos = g.attributes.position;
    const cols = new Float32Array(pos.count * 3);

    const colSand = new THREE.Color('#9e8e70');
    const colGrass = new THREE.Color('#4a613a');
    const colScree = new THREE.Color('#776e63');
    const colRock = new THREE.Color('#585452');
    const colSnow = new THREE.Color('#dde6ef');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = clamp(norm.getY(i), 0, 1);
      const slope = 1.0 - ny;
      const nVar = fbm2D(x * 0.009, z * 0.009, 2);

      // Start from coastal headland sand/scree or inland Deccan grass-earth
      tmp.copy(isCoastal ? colSand : colGrass).lerp(colScree, smoothstep(14, 75, y) * 0.65);
      // Mix steep cliffs into dark basalt rock
      tmp.lerp(colRock, smoothstep(0.18, 0.46, slope));
      // Blend high-altitude Himalayan-inspired snow & ice along northern peaks
      const snowLine = 112 + (nVar - 0.5) * 42;
      const snowMask = smoothstep(snowLine, snowLine + 44, y) * smoothstep(0.45, 0.72, ny);
      tmp.lerp(colSnow, snowMask * (isCoastal ? 0.35 : 0.94));

      cols[i * 3] = tmp.r;
      cols[i * 3 + 1] = tmp.g;
      cols[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    return g;
  }, [city.id, city.terrain.districtSize, isCoastal, quality]);

  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    if (quality !== 'low') {
      m.customProgramCacheKey = () => 'horizon-ridge-snow-sss-v1';
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uSunDir = sssUniforms.current.uSunDir;
        shader.uniforms.uSunColor = sssUniforms.current.uSunColor;
        shader.uniforms.uSnowRim = sssUniforms.current.uSnowRim;
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vRidgeWorldPos;')
          .replace(
            '#include <project_vertex>',
            `#include <project_vertex>
            vec4 _ridgeWp = vec4( transformed, 1.0 );
            #ifdef USE_INSTANCING
              _ridgeWp = instanceMatrix * _ridgeWp;
            #endif
            vRidgeWorldPos = ( modelMatrix * _ridgeWp ).xyz;`
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
            uniform vec3 uSunDir;
            uniform vec3 uSunColor;
            uniform float uSnowRim;
            varying vec3 vRidgeWorldPos;`
          )
          .replace(
            '#include <opaque_fragment>',
            `vec3 _rv = normalize( cameraPosition - vRidgeWorldPos );
            float _snowAlt = smoothstep( 95.0, 155.0, vRidgeWorldPos.y );
            float _backLit = pow( clamp( dot( -_rv, normalize( uSunDir ) ), 0.0, 1.0 ), 3.2 );
            outgoingLight += uSunColor * _backLit * _snowAlt * uSnowRim;
            #include <opaque_fragment>`
          );
      };
    }
    return m;
  }, [quality]);

  useEffect(() => {
    return () => {
      geo.dispose();
      mat.dispose();
    };
  }, [geo, mat]);

  useFrame(() => {
    const u = sssUniforms.current;
    u.uSunDir.value.set(skyState.sunDirX, Math.max(0.08, skyState.sunDirY), skyState.sunDirZ).normalize();
    const gold = Math.max(0, 1 - Math.abs(skyState.sunElevation - 0.14) / 0.28) * (1 - skyState.nightFactor * 0.6);
    u.uSunColor.value.setRGB(1.0, 0.9 - gold * 0.25, 0.78 - gold * 0.42);
    u.uSnowRim.value = (0.36 + gold * 0.42) * (1 - skyState.nightFactor * 0.85);
  });

  return <mesh name={`horizon-ridges-${city.id}`} geometry={geo} material={mat} receiveShadow />;
}
