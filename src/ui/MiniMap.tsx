import { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, MessageSquare, Mic, MicOff } from 'lucide-react';
import { getActiveCity } from '../world/ActiveCity';
import { getFastTravelPoints } from '../world/Biomes';
import { ROAD_GRAPH, SHOWCASE_EDGE_ID } from '../world/RoadGraph';
import { trafficVehicles } from '../world/TrafficSystem';
import { MISSIONS, missionRuntime } from '../gameplay/MissionSystem';
import type { MissionToast } from '../gameplay/MissionSystem';
import { STORY_MISSION, isStoryActive, storyRuntime } from '../gameplay/StoryMission';
import { wantedRuntime } from '../gameplay/WantedSystem';
import { vehicleState } from '../state/worldState';
import type { FastTravelId } from '../state/worldState';

interface MiniMapProps {
  onFastTravel: (id: FastTravelId) => void;
  activeTravel: FastTravelId;
  audioMuted: boolean;
  onToggleAudio: () => void;
  toast: MissionToast | null;
  missionMode?: boolean;
}

const VIEW_SIZE = 200;
const HALF = VIEW_SIZE / 2;
// Local zoomed-in Pune street-grid scale (1 world meter = 1.05px -> shows ~190m around player!)
const SCALE = 1.05;

export function MiniMap({
  onFastTravel,
  activeTravel,
  audioMuted,
  onToggleAudio,
  toast,
  missionMode = false,
}: MiniMapProps) {
  const [travelOpen, setTravelOpen] = useState(false);
  const [introMsgVisible, setIntroMsgVisible] = useState(true);

  const worldLayerRef = useRef<SVGGElement>(null);
  const arrowRef = useRef<SVGGElement>(null);
  const routeLineRef = useRef<SVGLineElement>(null);
  const storyRouteRef = useRef<SVGPolylineElement>(null);
  const lastKnownRef = useRef<SVGGElement>(null);
  const cpDotRef = useRef<SVGCircleElement>(null);
  const policeDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const trafficDotRefs = useRef<(SVGCircleElement | null)[]>([]);
  const beaconLayerRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setIntroMsgVisible(false), 6500);
    return () => window.clearTimeout(t);
  }, []);

  const city = getActiveCity();
  const fastTravelPoints = getFastTravelPoints();
  const paths = useMemo(() => {
    // Generated directly from the imported Pune OpenStreetMap ROAD_GRAPH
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
        isShowcase: edge.id === SHOWCASE_EDGE_ID,
        isMajor: edge.kind === 'arterial' || edge.kind === 'collector',
      };
    });

    const nodeCircles = ROAD_GRAPH.nodes.map((n) => ({
      id: n.id,
      x: n.x,
      z: n.z,
      r: n.radius,
    }));

    return { roadPaths, nodeCircles };
  }, [city.id]);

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
      for (let i = 0; i < 28; i++) {
        const dot = trafficDotRefs.current[i];
        const v = trafficVehicles[i];
        if (!dot) continue;
        if (v && v.active && Math.abs(v.x - px) < 120 && Math.abs(v.z - pz) < 120) {
          dot.setAttribute('cx', v.x.toFixed(1));
          dot.setAttribute('cy', v.z.toFixed(1));
          dot.style.display = 'inline';
        } else {
          dot.style.display = 'none';
        }
      }

      // Active story mission Dijkstra road-graph route + waypoint OR side mission route
      const storyActive = isStoryActive();
      const storyWp =
        storyActive && storyRuntime.phase !== 'chase'
          ? STORY_MISSION.waypoints[storyRuntime.wpIndex]
          : null;
      const active = missionRuntime.activeMission;
      const cp = storyWp ?? (active ? active.checkpoints[missionRuntime.checkpointIndex] : null);

      if (beaconLayerRef.current) {
        beaconLayerRef.current.style.display = active || storyActive ? 'none' : 'inline';
      }
      if (storyRouteRef.current) {
        if (storyActive && storyRuntime.routePoints.length >= 2) {
          const ptsStr = storyRuntime.routePoints.map(([x, z]) => `${x.toFixed(1)},${z.toFixed(1)}`).join(' ');
          storyRouteRef.current.setAttribute('points', ptsStr);
          storyRouteRef.current.setAttribute('stroke', storyWp?.color ?? '#facc15');
          storyRouteRef.current.style.display = 'inline';
        } else {
          storyRouteRef.current.style.display = 'none';
        }
      }
      if (routeLineRef.current && cpDotRef.current) {
        if (!storyActive && active && cp) {
          routeLineRef.current.setAttribute('x1', px.toFixed(1));
          routeLineRef.current.setAttribute('y1', pz.toFixed(1));
          routeLineRef.current.setAttribute('x2', cp.x.toFixed(1));
          routeLineRef.current.setAttribute('y2', cp.z.toFixed(1));
          routeLineRef.current.setAttribute('stroke', active.color);
          routeLineRef.current.style.display = 'inline';
        } else {
          routeLineRef.current.style.display = 'none';
        }
        if (cp) {
          cpDotRef.current.setAttribute('cx', cp.x.toFixed(1));
          cpDotRef.current.setAttribute('cy', cp.z.toFixed(1));
          cpDotRef.current.setAttribute('fill', storyWp?.color ?? '#facc15');
          cpDotRef.current.style.display = 'inline';
        } else {
          cpDotRef.current.style.display = 'none';
        }
      }

      // Pulsing last-known marker when police lose line of sight
      if (lastKnownRef.current) {
        if (wantedRuntime.stars > 0 && !wantedRuntime.isInSight && wantedRuntime.hasLastKnown) {
          lastKnownRef.current.setAttribute(
            'transform',
            `translate(${wantedRuntime.lastKnownX.toFixed(1)}, ${wantedRuntime.lastKnownZ.toFixed(1)})`
          );
          lastKnownRef.current.style.display = 'inline';
        } else {
          lastKnownRef.current.style.display = 'none';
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
      ? city.weather.introToast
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
            {/* Warm muted urban ground tint */}
            <rect width={VIEW_SIZE} height={VIEW_SIZE} fill="rgba(42, 46, 40, 0.56)" />

            <g ref={worldLayerRef}>
              {/* 1 km² Deccan Gymkhana district backdrop */}
              <rect
                x={-520}
                y={-520}
                width={1040}
                height={1040}
                fill="rgba(116, 114, 102, 0.28)"
                stroke="rgba(255, 255, 255, 0.22)"
                strokeWidth="2"
              />

              {/* Road network edges + junction slabs generated directly from Pune OSM ROAD_GRAPH */}
              {paths.roadPaths.map((rp) => (
                <path
                  key={`bg-${rp.id}`}
                  d={rp.d}
                  fill="none"
                  stroke="rgba(15, 23, 42, 0.5)"
                  strokeWidth={rp.width + 3}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
              ))}
              {paths.nodeCircles.map((nc) => (
                <circle
                  key={`jbg-${nc.id}`}
                  cx={nc.x}
                  cy={nc.z}
                  r={nc.r + 1.5}
                  fill="rgba(15, 23, 42, 0.5)"
                />
              ))}
              {paths.roadPaths.map((rp) => (
                <path
                  key={rp.id}
                  d={rp.d}
                  fill="none"
                  stroke={
                    rp.isShowcase
                      ? '#fde047'
                      : rp.isMajor
                        ? 'rgba(255, 255, 255, 0.92)'
                        : 'rgba(226, 232, 240, 0.68)'
                  }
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
                  fill="rgba(248, 250, 252, 0.86)"
                />
              ))}

              {/* Nearby AI traffic dots */}
              {Array.from({ length: 28 }).map((_, i) => (
                <circle
                  key={`tr-${i}`}
                  ref={(el) => {
                    trafficDotRefs.current[i] = el;
                  }}
                  r="2.6"
                  fill="rgba(255, 255, 255, 0.72)"
                  style={{ display: 'none' }}
                />
              ))}

              {/* Mission beacon pins */}
              <g ref={beaconLayerRef}>
                {/* Story Mission Start Marker (only when active city defines a story) */}
                {city.story && (
                <circle
                  cx={STORY_MISSION.startBeacon.x}
                  cy={STORY_MISSION.startBeacon.z}
                  r="9"
                  fill="#f59e0b"
                  stroke="#0f172a"
                  strokeWidth="2.5"
                />
                )}
                {MISSIONS.map((m) => (
                  <rect
                    key={m.id}
                    x={m.startX - 6}
                    y={m.startZ - 6}
                    width={12}
                    height={12}
                    fill={m.color}
                    stroke="#0f172a"
                    strokeWidth="2"
                    transform={`rotate(45 ${m.startX} ${m.startZ})`}
                  />
                ))}
              </g>

              {/* Real Dijkstra road-graph route polyline for Story Mission */}
              <polyline
                ref={storyRouteRef}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="5.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                style={{ display: 'none' }}
              />

              {/* Last-known player spot when police lose LOS */}
              <g ref={lastKnownRef} style={{ display: 'none' }}>
                <line x1="-6" y1="-6" x2="6" y2="6" stroke="#38bdf8" strokeWidth="2.6" />
                <line x1="6" y1="-6" x2="-6" y2="6" stroke="#38bdf8" strokeWidth="2.6" />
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

        {/* Thin subtle RP icon strip along the right edge of the minimap (hidden during missions!) */}
        {!missionMode && (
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
        )}

        {/* Compact inline Fast Travel pills popover */}
        {!missionMode && travelOpen && (
          <div className="flex flex-col gap-1 pb-0.5 pl-1">
            {fastTravelPoints.map((pt) => {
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
