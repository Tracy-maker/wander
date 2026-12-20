import {accommodationFacilityOptions, type AccommodationFacility} from '../../utils/accommodationFacilities';

export default function AccommodationFacilityFilter({value, onChange, fieldClassName}: {
  value: AccommodationFacility | '';
  onChange: (value: AccommodationFacility | '') => void;
  fieldClassName?: string;
}) {
  return <label className="text-sm">Mapped facility
    <select className={fieldClassName} value={value} onChange={event=>{
      const option=accommodationFacilityOptions.find(([id])=>id===event.target.value);
      onChange(option?.[0] ?? '');
    }}>
      <option value="">Any facility</option>
      {accommodationFacilityOptions.map(([id,label])=><option key={id} value={id}>{label}</option>)}
    </select>
    <small className="block">From OpenStreetMap. Check availability with the property.</small>
  </label>;
}
