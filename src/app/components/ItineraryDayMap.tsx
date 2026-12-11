import React, { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import type {LatLngTuple} from 'leaflet';
import type {ReactNode} from 'react';
import type {ItineraryActivity} from '../../utils/pipItinerary.mjs';
import type {SavedPlace} from '../../utils/tripPlan.mjs';
import { MapContainer, Marker, Polyline, TileLayer, Tooltip, useMap } from 'react-leaflet';
import { FiMapPin } from 'react-icons/fi';
import { coordinate } from '../../utils/mapData.mjs';
import 'leaflet/dist/leaflet.css';
import './itineraryDayMap.css';

type Stop = {index: number; point: LatLngTuple; title: string};
type View = 'list' | 'map';

function DayViewport({ stops, selectedPoint, view }: {stops: Stop[]; selectedPoint?: LatLngTuple; view: View}) {
  const map = useMap();
  useEffect(() => {
    const container = map.getContainer();
    const resize = () => map.invalidateSize({ pan: false });
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null;
    observer?.observe(container);
    return () => observer?.disconnect();
  }, [map]);
  useEffect(() => {
    map.invalidateSize({ pan: false });
    if (stops.length === 1) map.setView(stops[0].point, 15, { animate: false });
    else map.fitBounds(stops.map(stop => stop.point), { padding: [35, 35], maxZoom: 16, animate: false });
  }, [map, stops, view]);
  useEffect(() => {
    if (selectedPoint && map.getSize().x && !map.getBounds().pad(-.12).contains(selectedPoint)) {
      map.panTo(selectedPoint, { animate: false });
    }
  }, [map, selectedPoint]);
  return null;
}

function MapPanel({ stops, selected, onSelect, view }: {stops: Stop[]; selected: number | null; onSelect: (index: number) => void; view: View}) {
  const [tileError, setTileError] = useState(false);
  const segments = stops.slice(1).flatMap((stop, n) => stops[n].index + 1 === stop.index
    ? [[stops[n].point, stop.point]] : []);
  return <>
    {tileError && <p className="ww-small" role="status">The basemap could not load. Your stops are still listed.</p>}
    <MapContainer className="ww-itinerary-map" center={stops[0].point} zoom={14} scrollWheelZoom={false}>
      <DayViewport stops={stops} selectedPoint={stops.find(stop => stop.index === selected)?.point} view={view} />
      <TileLayer url={process.env.REACT_APP_MAP_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'}
        attribution={process.env.REACT_APP_MAP_TILE_ATTRIBUTION || '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}
        eventHandlers={{ tileerror: () => setTileError(true), tileload: () => setTileError(false) }} maxZoom={19} />
      {segments.map(([from, to], index) => <Polyline key={index} positions={[from, to]} pathOptions={{ color: '#226865', weight: 3, dashArray: '4 8', interactive: false }} />)}
      {stops.map(({ index, point, title }) => {
        const active = index === selected;
        return <Marker key={index} position={point} title={(index + 1) + ' · ' + title} alt={'Stop ' + (index + 1) + ': ' + title}
          zIndexOffset={active ? 1000 : 0}
          icon={L.divIcon({ className: 'ww-itinerary-pin' + (active ? ' ww-itinerary-pin-active' : ''), html: String(index + 1), iconSize: [32, 32], iconAnchor: [16, 16] })}
          eventHandlers={{ click: () => onSelect(index) }}>
          <Tooltip direction="top" offset={[0, -14]}>{title}</Tooltip>
        </Marker>;
      })}
    </MapContainer>
    {segments.length > 0 && <p className="ww-small">Dotted lines show stop order, not walking routes.</p>}
  </>;
}

export default function ItineraryDayMap({ items, places, onPlace, children }: {items: ItineraryActivity[]; places: SavedPlace[]; onPlace?: (index: number, place: SavedPlace | null) => void; children: (item: ItineraryActivity, index: number) => ReactNode}) {
  const [selected, setSelected] = useState<number | null>(null);
  const [view, setView] = useState<View>('list');
  const stops = useMemo(() => items.flatMap<Stop>((item, index) => {
    const point = coordinate(item.place?.latitude, item.place?.longitude);
    return point ? [{ index, point: [point.lat, point.lng], title: item.place!.name }] : [];
  }), [items]);

  return <>
    <div className="ww-itinerary-view-toggle" aria-label="Day view">
      <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
      <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button>
    </div>
    <div className={'ww-itinerary-workspace ww-itinerary-show-' + view}>
      <ol className="ww-itinerary-stops" aria-label="Stops for this day">
        {items.map((item, index) => <li key={index} className={selected === index ? 'ww-active-itinerary-stop' : undefined}>
          <div className="ww-itinerary-stop-heading">
            <span className="ww-itinerary-index" aria-hidden="true">{index + 1}</span>
            <div>{children(item, index)}</div>
          </div>
          <div className="ww-itinerary-stop-place">
            {item.place && <button aria-pressed={selected === index} type="button" className="ww-secondary" onClick={() => { setSelected(index); setView('map'); }}><FiMapPin aria-hidden="true" /> {item.place.name} on map</button>}
            {places.length > 0 && <label>{item.place ? 'Change map location' : 'Add a map location'} <select aria-label={'Map location for stop ' + (index + 1)} value={places.some(p => p.id === item.place?.id) ? item.place!.id : item.place ? '__pinned' : ''} onChange={e => {
              onPlace!(index, places.find(p => p.id === e.target.value) ?? null);
              setSelected(e.target.value ? index : null);
            }}>
              {item.place && !places.some(p => p.id === item.place!.id) && <option value="__pinned" disabled>{item.place.name} (pinned)</option>}
              <option value="">{item.place ? 'Remove map location' : 'Choose a saved place'}</option>
              {places.map(p => <option value={p.id} key={p.id}>{p.name}{p.address ? ' · ' + p.address : ''}</option>)}
            </select></label>}
            {!item.place && places.length === 0 && <span className="ww-small">No map location yet.</span>}
            {item.place && places.length === 0 && onPlace && <button type="button" onClick={() => onPlace(index, null)}>Remove map location</button>}
          </div>
        </li>)}
      </ol>
      <div className="ww-itinerary-map-pane" aria-label="Map of this day's confirmed stops">
        {stops.length ? <MapPanel stops={stops} selected={selected} onSelect={setSelected} view={view} /> :
          <div className="ww-itinerary-map-empty"><FiMapPin aria-hidden="true" /><h3>No stops pinned yet</h3><p>Choose a saved place for a stop to put it on this map. Activities without a confirmed location stay in your list.</p></div>}
        {stops.length > 0 && selected !== null && stops.some(stop => stop.index === selected) && <p className="ww-small" role="status">Stop {selected + 1}: {items[selected].place!.name}</p>}
      </div>
    </div>
  </>;
}
