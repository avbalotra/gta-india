import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, MessageSquare, Mic, MicOff } from 'lucide-react';
import {
  FAST_TRAVEL_POINTS,
  INDIA_POLYGON,
  SRI_LANKA_POLYGON,
} from '../world/Biomes';
import { ROAD_GRAPH } from '../world/RoadGraph';
import { trafficVehicles } from '../world/TrafficSystem';
import { MISSIONS, missionRuntime } from '../gameplay/MissionSystem';
import type { MissionToast } from '../gameplay/MissionSystem';
import { wantedRuntime } from '../gameplay/WantedSystem';
import { vehicleState } from '../state/worldState';
import type { FastTravelId } from '../state/worldState';

interface MiniMapProps {
  onFastTravel: (id: FastTravelId) => void;
  activeTravel: FastTravelId;
  audioMuted: boolean;
  onToggleAudio: () => void;
  toast: MissionToast | null;
}

const VIEW_SIZE = 200;
const HALF = VIEW_SIZE / 2;
// Local zoomed-in RP street-grid scale (1 world meter = 0.56px -> shows ~355m around player!)
const SCALE = 0.56;

function polyToWorldPath(poly: [number, number][]): string {
  return (
    poly.map(([x, z], idx) => `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${z.toFixed(1)}`).join(' ') + ' Z'
  );
}

export function MiniMap({
  onFastTravel,
  activeTravel,
  audioMuted,
  onToggleAudio,
  toast,
}: MiniMapProps) {
  const [travelOpen, setTravelOpen] = useState(false);
  const [introMsgVisible, setIntroMsgVisible] = useState(true);

  const worldLayerRef = useRef<SVGGElement>(null);
  const arrowRef = useRef<SVGGElement>(null);
  const routeLineRef = useRef<SVGLineElement>(null);
  const cpDotRef = useRef<SVGCircleElement>(null);
  const policeDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const trafficDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const beaconLayerRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setIntroMsgVisible(false), 6500);
    return () => window.clearTimeout(t);
  }, []);

  const paths = useMemo(() => {
    const indiaPath = polyToWorldPath(INDIA_POLYGON);
    const lankaPath = polyToWorldPath(SRI_LANKA_POLYGON);

    // Generated directly from single-source-of-truth ROAD_GRAPH (nodes + trimmed edges!)
    const roadPaths = ROAD_GRAPH.edges.map((edge) => {
      const pts: string[] = [];
      for (let i = 0; i < edge.samples.length; i++) {
        const s = edge.samples[i];
        pts.push(`${i === 0 ? 'M' : 'L'}${s.x.toFixed(1)},${s.z.toFixed(1)}`);
      }
      return {
        id: edge.id,
        d: pts.join(' '),
        width: edge.width,
        isMajor: edge.kind === 'highway' || edge.kind === 'boulevard' || edge.kind === 'sealink' || edge.kind === 'marine',
      };
    });

    const nodeCircles = ROAD_GRAPH.nodes.map((n) => ({
      id: n.id,
      x: n.x,
      z: n.z,
      r: n.radius,
    }));

    return { indiaPath, lankaPath, roadPaths, nodeCircles };
  }, []);

  // Direct 60 FPS DOM transform for silky-smooth GTA 6 RP local street-grid tracking
  useEffect(() => {
    let raf = 0;
    const update = (ts: number) => {
      const px = vehicleState.x;
      const pz = vehicleState.z;
      const deg = (-vehicleState.heading * 180) / Math.PI;

      if (worldLayerRef.current) {
        worldLayerRef.current.setAttribute(
          'transform',
          `translate(${HALF}, ${HALF}) scale(${SCALE}) translate(${(-px).toFixed(1)}, ${(-pz).toFixed(1)})`
        );
      }
      if (arrowRef.current) {
        arrowRef.current.setAttribute('transform', `translate(${HALF}, ${HALF}) rotate(${deg.toFixed(1)})`);
      }

      // Update nearby AI traffic blips (limit to nearest/visible slots)
      for (let i = 0; i < 38; i++) {
        const dot = trafficDotRefs.current[i];
        const v = trafficVehicles[i];
        if (!dot) continue;
        if (v && Math.abs(v.x - px) < 200 && Math.abs(v.z - pz) < 200) {
          dot.setAttribute('cx', v.x.toFixed(1));
          dot.setAttribute('cy', v.z.toFixed(1));
          dot.style.display = 'inline';
        } else {
          dot.style.display = 'none';
        }
      }

      // Active mission route line + checkpoint dot
      const active = missionRuntime.activeMission;
      const cp = active ? active.checkpoints[missionRuntime.checkpointIndex] : null;
      if (beaconLayerRef.current) {
        beaconLayerRef.current.style.display = active ? 'none' : 'inline';
      }
      if (routeLineRef.current && cpDotRef.current) {
        if (active && cp) {
          routeLineRef.current.setAttribute('x1', px.toFixed(1));
          routeLineRef.current.setAttribute('y1', pz.toFixed(1));
          routeLineRef.current.setAttribute('x2', cp.x.toFixed(1));
          routeLineRef.current.setAttribute('y2', cp.z.toFixed(1));
          routeLineRef.current.setAttribute('stroke', active.color);
          routeLineRef.current.style.display = 'inline';
          cpDotRef.current.setAttribute('cx', cp.x.toFixed(1));
          cpDotRef.current.setAttribute('cy', cp.z.toFixed(1));
          cpDotRef.current.style.display = 'inline';
        } else {
          routeLineRef.current.style.display = 'none';
          cpDotRef.current.style.display = 'none';
        }
      }

      // Blinking Police chase blips
      const flash = Math.floor(ts / 180) % 2 === 0;
      for (let i = 0; i < wantedRuntime.policeUnits.length; i++) {
        const dot = policeDotRefs.current[i];
        const u = wantedRuntime.policeUnits[i];
        if (!dot) continue;
        if (u.active) {
          dot.setAttribute('cx', u.x.toFixed(1));
          dot.setAttribute('cy', u.z.toFixed(1));
          dot.setAttribute('fill', flash ? '#ef4444' : '#3b82f6');
          dot.style.display = 'inline';
        } else {
          dot.style.display = 'none';
        }
      }

      raf = requestAnimationFrame(update);
    };
    raf = requestAnimationFrame(update);
    return () => cancelAnimationFrame(raf);
  }, []);

  const notificationText = toast
    ? `${toast.title}${toast.subtitle ? ` · ${toast.subtitle}` : ''}`
    : introMsgVisible
      ? 'New message from Vikram'
      : null;

  return (
    <div className="fixed bottom-4 left-4 z-20 hidden sm:flex flex-col items-start gap-2">
      {/* Subtle Fading RP Notification directly above the minimap */}
      {notificationText && (
        <div
          key={toast?.id ?? 'vikram-intro'}
          className="text-[11px] font-medium text-white/95 rp-shadow flex items-center gap-1.5 pl-0.5 animate-pulse"
        >
          <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(252,211,77,0.9)]" />
          <span>{notificationText}</span>
        </div>
      )}

      {/* Square Semi-Translucent Street-Grid Minimap + Right Edge Thin Icon Strip */}
      <div className="flex items-end gap-1.5">
        <div className="relative w-[196px] h-[196px] rounded-lg overflow-hidden bg-slate-900/32 backdrop-blur-md border border-white/15 shadow-[0_8px_28px_rgba(0,0,0,0.28)]">
          <svg
            viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
            className="w-full h-full block"
            aria-label="Street Grid Mini-Map"
          >
            {/* Subtle ocean tint */}
            <rect width={VIEW_SIZE} height={VIEW_SIZE} fill="rgba(26, 58, 86, 0.42)" />

            <g ref={worldLayerRef}>
              {/* India landmass & Sri Lanka */}
              <path
                d={paths.indiaPath}
                fill="rgba(220, 218, 206, 0.24)"
                stroke="rgba(255, 255, 255, 0.35)"
                strokeWidth="2.4"
                strokeLinejoin="round"
              />
              <path
                d={paths.lankaPath}
                fill="rgba(220, 218, 206, 0.22)"
                stroke="rgba(255, 255, 255, 0.3)"
                strokeWidth="2"
              />

              {/* Road network edges + junction slabs generated directly from ROAD_GRAPH */}
              {paths.roadPaths.map((rp) => (
                <path
                  key={`bg-${rp.id}`}
                  d={rp.d}
                  fill="none"
                  stroke="rgba(15, 23, 42, 0.45)"
                  strokeWidth={rp.width + 4}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
              ))}
              {paths.nodeCircles.map((nc) => (
                <circle
                  key={`jbg-${nc.id}`}
                  cx={nc.x}
                  cy={nc.z}
                  r={nc.r + 2}
                  fill="rgba(15, 23, 42, 0.45)"
                />
              ))}
              {paths.roadPaths.map((rp) => (
                <path
                  key={rp.id}
                  d={rp.d}
                  fill="none"
                  stroke={rp.isMajor ? 'rgba(255, 255, 255, 0.9)' : 'rgba(241, 245, 249, 0.72)'}
                  strokeWidth={rp.width}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
              ))}
              {paths.nodeCircles.map((nc) => (
                <circle
                  key={`j-${nc.id}`}
                  cx={nc.x}
                  cy={nc.z}
                  r={nc.r}
                  fill="rgba(255, 255, 255, 0.88)"
                />
              ))}

              {/* Nearby AI traffic dots */}
              {Array.from({ length: 38 }).map((_, i) => (
                <circle
                  key={`tr-${i}`}
                  ref={(el) => {
                    trafficDotRefs.current[i] = el;
                  }}
                  r="4.2"
                  fill="rgba(255, 255, 255, 0.55)"
                  style={{ display: 'none' }}
                />
              ))}

              {/* Mission beacon pins */}
              <g ref={beaconLayerRef}>
                {MISSIONS.map((m) => (
                  <rect
                    key={m.id}
                    x={m.startX - 8}
                    y={m.startZ - 8}
                    width={16}
                    height={16}
                    fill={m.color}
                    stroke="#0f172a"
                    strokeWidth="2.5"
                    transform={`rotate(45 ${m.startX} ${m.startZ})`}
                  />
                ))}
              </g>

              {/* Active mission dashed route line + checkpoint dot */}
              <line
                ref={routeLineRef}
                stroke="#facc15"
                strokeWidth="4.5"
                strokeDasharray="10 7"
                style={{ display: 'none' }}
              />
              <circle
                ref={cpDotRef}
                r="10"
                fill="#facc15"
                stroke="#0f172a"
                strokeWidth="3"
                style={{ display: 'none' }}
              />

              {/* Blinking police chase dots */}
              {wantedRuntime.policeUnits.map((u, i) => (
                <circle
                  key={u.id}
                  ref={(el) => {
                    policeDotRefs.current[i] = el;
                  }}
                  r="9"
                  fill="#ef4444"
                  stroke="#ffffff"
                  strokeWidth="2.8"
                  style={{ display: 'none' }}
                />
              ))}
            </g>

            {/* Centered Player Directional Arrow */}
            <g ref={arrowRef} transform={`translate(${HALF}, ${HALF})`}>
              <polygon
                points="0,-9 6.5,7 0,3.2 -6.5,7"
                fill="#ffffff"
                stroke="#0f172a"
                strokeWidth="1.8"
                strokeLinejoin="round"
              />
            </g>
          </svg>

          {/* Classic small black-and-white N compass badge at bottom edge */}
          <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 bg-white text-slate-950 font-bold text-[9px] leading-none px-1.5 py-0.5 rounded-sm shadow">
            N
          </div>
        </div>

        {/* Thin subtle RP icon strip along the right edge of the minimap */}
        <div className="flex flex-col items-center gap-1.5 pb-0.5">
          <button
            type="button"
            onClick={() => setIntroMsgVisible((v) => !v)}
            title="Messages"
            className="w-6 h-6 rounded-md bg-slate-900/35 backdrop-blur-sm border border-white/15 flex items-center justify-center text-white/80 hover:text-white hover:bg-slate-900/55 cursor-pointer"
          >
            <MessageSquare className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={onToggleAudio}
            title={audioMuted ? 'Unmute audio' : 'Mute audio'}
            className={`w-6 h-6 rounded-md bg-slate-900/35 backdrop-blur-sm border border-white/15 flex items-center justify-center hover:bg-slate-900/55 cursor-pointer ${
              audioMuted ? 'text-white/40' : 'text-white/85'
            }`}
          >
            {audioMuted ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={() => setTravelOpen((o) => !o)}
            title="Fast Travel"
            className={`w-6 h-6 rounded-md bg-slate-900/35 backdrop-blur-sm border border-white/15 flex items-center justify-center hover:bg-slate-900/55 cursor-pointer ${
              travelOpen ? 'text-amber-300' : 'text-white/80'
            }`}
          >
            <MapPin className="w-3 h-3" />
          </button>
        </div>

        {/* Compact inline Fast Travel pills popover */}
        {travelOpen && (
          <div className="flex flex-col gap-1 pb-0.5 pl-1">
            {FAST_TRAVEL_POINTS.map((pt) => {
              const active = activeTravel === pt.id;
              return (
                <button
                  key={pt.id}
                  type="button"
                  onClick={() => {
                    onFastTravel(pt.id);
                    setTravelOpen(false);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[10px] font-semibold tracking-wide backdrop-blur-md transition-all cursor-pointer text-left ${
                    active
                      ? 'bg-amber-400 text-slate-950'
                      : 'bg-slate-900/45 text-white/90 hover:bg-slate-900/70 border border-white/15'
                  }`}
                >
                  {pt.label}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
