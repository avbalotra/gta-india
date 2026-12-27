import { useEffect, useRef, useState } from 'react';
import { getRegionAt } from '../world/Biomes';
import type { RegionInfo } from '../world/Biomes';
import { vehicleState } from '../state/worldState';

export function RegionBanner({ hidden = false }: { hidden?: boolean }) {
  const [banner, setBanner] = useState<{ region: RegionInfo; seq: number } | null>(null);
  const lastRegionRef = useRef<string | null>(null);

  useEffect(() => {
    const checkRegion = () => {
      const region = getRegionAt(vehicleState.x, vehicleState.z);
      if (region.id !== lastRegionRef.current) {
        lastRegionRef.current = region.id;
        setBanner((prev) => ({ region, seq: (prev?.seq ?? 0) + 1 }));
      }
    };

    checkRegion();
    const id = window.setInterval(checkRegion, 260);
    return () => window.clearInterval(id);
  }, []);

  if (!banner || hidden) return null;

  return (
    <div
      key={banner.seq}
      className="fixed top-6 left-1/2 -translate-x-1/2 z-20 pointer-events-none flex flex-col items-center animate-region-banner"
    >
      <div className="glass-panel rounded-full px-6 py-2 flex flex-col items-center gap-0.5">
        <h1 className="text-sm sm:text-base font-bold uppercase text-white tracking-[0.24em] drop-shadow">
          {banner.region.name}
        </h1>
        <div
          className="h-[2px] w-24 rounded-full animate-line-expand origin-center"
          style={{ backgroundColor: banner.region.accent }}
        />
        <span className="text-[10px] tracking-[0.14em] text-white/70 uppercase mt-0.5">
          {banner.region.subtitle}
        </span>
      </div>
    </div>
  );
}
