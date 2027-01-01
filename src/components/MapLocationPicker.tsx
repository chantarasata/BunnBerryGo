import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Search } from 'lucide-react';

interface MapLocationPickerProps {
  lat: number;
  lng: number;
  onChange: (pos: { lat: number; lng: number; suggestedAddress?: string }) => void;
  heightClass?: string;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

const DEFAULT_LAT = 13.7563;
const DEFAULT_LNG = 100.5018;

function createPinIcon() {
  return L.divIcon({
    className: 'bunberry-map-pin',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:32px;height:32px;transform:translate(-50%,-92%);filter:drop-shadow(0 2px 4px rgba(0,0,0,0.32));">
      <svg width="32" height="32" viewBox="0 0 24 24" fill="#068448" stroke="#ffffff" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
        <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/>
        <circle cx="12" cy="10" r="3" fill="#ffffff" stroke="none"/>
      </svg>
    </div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

async function reverseGeocode(lat: number, lng: number): Promise<string | undefined> {
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&accept-language=th`,
      { headers: { Accept: 'application/json' } }
    );
    if (!res.ok) return undefined;
    const data = (await res.json()) as { display_name?: string };
    return data.display_name || undefined;
  } catch {
    return undefined;
  }
}

export function MapLocationPicker({
  lat,
  lng,
  onChange,
  heightClass = 'h-56',
}: MapLocationPickerProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [hint, setHint] = useState<string | null>(null);

  const safeLat = Number.isFinite(lat) ? lat : DEFAULT_LAT;
  const safeLng = Number.isFinite(lng) ? lng : DEFAULT_LNG;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: [safeLat, safeLng],
      zoom: 16,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);

    const marker = L.marker([safeLat, safeLng], {
      icon: createPinIcon(),
      draggable: true,
    }).addTo(map);

    async function emitPosition(nextLat: number, nextLng: number, fetchAddress = true) {
      const roundedLat = Number(nextLat.toFixed(6));
      const roundedLng = Number(nextLng.toFixed(6));
      onChangeRef.current({ lat: roundedLat, lng: roundedLng });
      if (fetchAddress) {
        const suggested = await reverseGeocode(roundedLat, roundedLng);
        if (suggested) {
          onChangeRef.current({ lat: roundedLat, lng: roundedLng, suggestedAddress: suggested });
        }
      }
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      marker.setLatLng(e.latlng);
      void emitPosition(e.latlng.lat, e.latlng.lng, true);
    });

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      void emitPosition(pos.lat, pos.lng, true);
    });

    mapRef.current = map;
    markerRef.current = marker;

    const rafId = requestAnimationFrame(() => {
      map.invalidateSize();
    });
    const timer = window.setTimeout(() => {
      map.invalidateSize();
    }, 260);

    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        map.invalidateSize();
      });
      observer.observe(el);
    }

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(timer);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Keep map pin synchronized when caller changes lat/lng externally (e.g. picking another saved address)
  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    const current = marker.getLatLng();
    if (Math.abs(current.lat - safeLat) > 0.00001 || Math.abs(current.lng - safeLng) > 0.00001) {
      marker.setLatLng([safeLat, safeLng]);
      map.panTo([safeLat, safeLng], { animate: true });
    }
  }, [safeLat, safeLng]);

  async function handleSearch() {
    const trimmed = query.trim();
    if (!trimmed) return;
    setSearching(true);
    setHint(null);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        trimmed
      )}&countrycodes=th&limit=5&accept-language=th`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('search failed');
      const data = (await res.json()) as NominatimResult[];
      setResults(data);
      if (data.length === 0) {
        setHint('ไม่พบสถานที่ที่ค้นหา ลองพิมพ์ชื่อซอย ถนน หรือจุดสังเกตใกล้เคียง');
      }
    } catch {
      setHint('ค้นหาแผนที่ชั่วคราวไม่สำเร็จ คุณสามารถคลิกปักหมุดบนแผนที่ได้โดยตรง');
      setResults([]);
    } finally {
      setSearching(false);
    }
  }

  function handleSelectResult(item: NominatimResult) {
    const nextLat = Number(Number(item.lat).toFixed(6));
    const nextLng = Number(Number(item.lon).toFixed(6));
    setResults([]);
    setQuery(item.display_name.split(',')[0] || item.display_name);
    setHint(null);
    markerRef.current?.setLatLng([nextLat, nextLng]);
    mapRef.current?.setView([nextLat, nextLng], 17, { animate: true });
    onChangeRef.current({ lat: nextLat, lng: nextLng, suggestedAddress: item.display_name });
  }

  function handleUseCurrentLocation() {
    if (!navigator.geolocation) {
      setHint('เบราว์เซอร์นี้ไม่รองรับการดึงตำแหน่ง GPS');
      return;
    }
    setLocating(true);
    setHint(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLng = Number(pos.coords.longitude.toFixed(6));
        markerRef.current?.setLatLng([nextLat, nextLng]);
        mapRef.current?.setView([nextLat, nextLng], 17, { animate: true });
        onChangeRef.current({ lat: nextLat, lng: nextLng });
        const suggested = await reverseGeocode(nextLat, nextLng);
        if (suggested) {
          onChangeRef.current({ lat: nextLat, lng: nextLng, suggestedAddress: suggested });
        }
        setLocating(false);
      },
      () => {
        setHint('ไม่สามารถเข้าถึงตำแหน่งปัจจุบันได้ กรุณาคลิกปักหมุดบนแผนที่แทน');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  return (
    <div className="space-y-2">
      {/* Search + GPS controls */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[#8b928d] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder="ค้นหาสถานที่ ซอย หรือถนน (OpenStreetMap ฟรี)"
            className="w-full rounded-md border border-[#e4e6e1] bg-white pl-8 pr-3 py-1.5 text-xs text-[#171918] placeholder:text-[#8b928d] focus:outline-none focus:border-[#068448]"
          />
        </div>
        <button
          type="button"
          onClick={() => void handleSearch()}
          disabled={searching}
          className="px-3 py-1.5 text-xs font-medium text-[#171918] bg-white border border-[#e4e6e1] rounded-md hover:bg-[#f1f2ee] whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          {searching ? 'ค้นหา...' : 'ค้นหา'}
        </button>
        <button
          type="button"
          onClick={handleUseCurrentLocation}
          disabled={locating}
          title="ใช้ตำแหน่งปัจจุบัน"
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#068448] bg-[#eaf5ef] border border-[#c6e4d3] rounded-md hover:bg-[#d9efe2] whitespace-nowrap cursor-pointer disabled:opacity-60"
        >
          <LocateFixed className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{locating ? 'กำลังหา...' : 'ตำแหน่งฉัน'}</span>
        </button>
      </div>

      {/* Search results dropdown */}
      {results.length > 0 && (
        <ul className="border border-[#e4e6e1] rounded-md bg-white divide-y divide-[#e4e6e1] max-h-40 overflow-y-auto text-xs">
          {results.map((item) => (
            <li key={item.place_id}>
              <button
                type="button"
                onClick={() => handleSelectResult(item)}
                className="w-full text-left px-3 py-2 hover:bg-[#f8f8f6] flex items-start gap-2 cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5 text-[#068448] shrink-0 mt-0.5" />
                <span className="text-[#171918] leading-snug">{item.display_name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {/* Map canvas */}
      <div className="relative rounded-md overflow-hidden border border-[#e4e6e1] bg-[#eceee9]">
        <div ref={containerRef} className={`${heightClass} w-full z-0`} />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#5c635f]">
        <span>คลิกบนแผนที่หรือลากหมุดสีเขียวเพื่อระบุจุดส่งอาหาร</span>
        <span className="font-mono tabular-nums text-[#171918]">
          {safeLat.toFixed(5)}, {safeLng.toFixed(5)}
        </span>
      </div>

      {hint && <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">{hint}</p>}
    </div>
  );
}
