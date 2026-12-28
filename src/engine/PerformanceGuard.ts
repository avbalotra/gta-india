import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { perfState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

interface PerformanceGuardProps {
  quality: GraphicsQuality;
  onFirstRender?: () => void;
  onAutoDowngrade?: (nextQuality: GraphicsQuality) => void;
}

// Monitors rolling FPS inside R3F and adaptively steps down planar reflections,
// motion-blur samples, bloom, shadow map size, DPR, and quality tier if sustained < 35 FPS.
export function PerformanceGuard({
  quality,
  onFirstRender,
  onAutoDowngrade,
}: PerformanceGuardProps) {
  const { gl } = useThree();
  const stats = useRef({
    frames: 0,
    elapsed: 0,
    lowFpsSec: 0,
    firedFirst: false,
    currentDpr: 1.5,
  });
  const onFirstRef = useRef(onFirstRender);
  onFirstRef.current = onFirstRender;
  const onDowngradeRef = useRef(onAutoDowngrade);
  onDowngradeRef.current = onAutoDowngrade;

  // Apply explicit graphics preset caps cleanly whenever user changes tier
  useEffect(() => {
    const deviceMax = Math.min(window.devicePixelRatio || 1, 2);
    const targetDpr =
      quality === 'low'
        ? 1.0
        : quality === 'medium'
          ? Math.min(deviceMax, 1.25)
          : Math.min(deviceMax, 1.5);
    stats.current.currentDpr = targetDpr;
    stats.current.lowFpsSec = 0;
    perfState.dprCap = targetDpr;
    perfState.shadowsEnabled = quality !== 'low';
    perfState.shadowMapRes = quality === 'high' ? 2048 : quality === 'medium' ? 1024 : 512;
    perfState.planarReflectionActive = quality !== 'low';
    perfState.motionBlurActive = quality !== 'low';
    perfState.bloomActive = quality !== 'low';
    gl.setPixelRatio(targetDpr);
    gl.shadowMap.enabled = quality !== 'low';
  }, [gl, quality]);

  useFrame((_, delta) => {
    const st = stats.current;

    // Wait 2 rendered frames before fading out the loading overlay (zero black-frame flash!)
    if (!st.firedFirst) {
      st.frames++;
      if (st.frames >= 2) {
        st.firedFirst = true;
        st.frames = 0;
        onFirstRef.current?.();
      }
      return;
    }

    st.frames++;
    st.elapsed += delta;

    // Sample rolling FPS every 1.0 second
    if (st.elapsed >= 1.0) {
      const fps = st.frames / st.elapsed;
      perfState.fps = Math.round(fps);
      perfState.drawCalls = gl.info.render.calls;
      perfState.triangles = gl.info.render.triangles;

      if (fps < 35) {
        st.lowFpsSec += st.elapsed;
        if (st.lowFpsSec >= 3.0) {
          st.lowFpsSec = 0;
          // Graceful step-down order: planar refl -> motion blur -> bloom -> shadow map -> DPR -> tier
          if (perfState.planarReflectionActive) {
            perfState.planarReflectionActive = false;
          } else if (perfState.motionBlurActive) {
            perfState.motionBlurActive = false;
          } else if (perfState.bloomActive) {
            perfState.bloomActive = false;
          } else if (perfState.shadowMapRes > 512) {
            perfState.shadowMapRes = perfState.shadowMapRes > 1024 ? 1024 : 512;
          } else if (st.currentDpr > 1.05) {
            st.currentDpr = Math.max(1.0, st.currentDpr - 0.25);
            perfState.dprCap = st.currentDpr;
            gl.setPixelRatio(st.currentDpr);
          } else if (quality === 'high') {
            onDowngradeRef.current?.('medium');
          } else if (quality === 'medium') {
            onDowngradeRef.current?.('low');
          }
        }
      } else {
        st.lowFpsSec = Math.max(0, st.lowFpsSec - st.elapsed * 0.5);
      }

      st.frames = 0;
      st.elapsed = 0;
    }
  });

  return null;
}
