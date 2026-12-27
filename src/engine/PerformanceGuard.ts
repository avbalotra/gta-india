import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { perfState } from '../state/worldState';
import type { GraphicsQuality } from '../state/worldState';

interface PerformanceGuardProps {
  quality: GraphicsQuality;
  onFirstRender?: () => void;
  onAutoDowngrade?: (nextQuality: GraphicsQuality) => void;
}

// Monitors frame timing inside R3F and adaptively lowers DPR / shadows
// if the device sustains below ~40 FPS so driving remains smooth.
export function PerformanceGuard({
  quality,
  onFirstRender,
  onAutoDowngrade,
}: PerformanceGuardProps) {
  const { gl } = useThree();
  const stats = useRef({
    frames: 0,
    elapsed: 0,
    lowFpsStreak: 0,
    firedFirst: false,
    currentDpr: 1.5,
  });
  const onFirstRef = useRef(onFirstRender);
  onFirstRef.current = onFirstRender;
  const onDowngradeRef = useRef(onAutoDowngrade);
  onDowngradeRef.current = onAutoDowngrade;

  // Apply explicit graphics preset DPR cleanly
  useEffect(() => {
    const deviceMax = Math.min(window.devicePixelRatio || 1, 2);
    const targetDpr =
      quality === 'low'
        ? 1.0
        : quality === 'medium'
          ? Math.min(deviceMax, 1.25)
          : Math.min(deviceMax, 1.5);
    stats.current.currentDpr = targetDpr;
    perfState.dprCap = targetDpr;
    perfState.shadowsEnabled = quality !== 'low';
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

    // Sample FPS once every 1.2 seconds
    if (st.elapsed >= 1.2) {
      const fps = st.frames / st.elapsed;
      perfState.fps = Math.round(fps);
      perfState.drawCalls = gl.info.render.calls;
      perfState.triangles = gl.info.render.triangles;
      st.frames = 0;
      st.elapsed = 0;

      if (fps < 38) {
        st.lowFpsStreak++;
        if (st.lowFpsStreak >= 2) {
          st.lowFpsStreak = 0;
          // Step DPR down safely first before changing shadow tier
          if (st.currentDpr > 1.05) {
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
        st.lowFpsStreak = Math.max(0, st.lowFpsStreak - 1);
      }
    }
  });

  return null;
}
