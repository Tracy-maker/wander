import React, {useId} from 'react';
import {FiMapPin, FiNavigation} from 'react-icons/fi';
import './LocationRecovery.css';

interface LocationRecoveryProps {
  blocked: boolean;
  compact?: boolean;
  locating?: boolean;
  purpose: string;
  failureTitle?: string;
  onLocate: () => void;
  onManual: () => void;
  manualLabel?: string;
}

export default function LocationRecovery({blocked, compact = false, locating, purpose, failureTitle, onLocate, onManual, manualLabel = 'Search for a city'}: LocationRecoveryProps) {
  const label = useId();
  return <section className={'ww-location-recovery'+(compact?' ww-location-recovery-compact':'')} aria-labelledby={label}>
    <div className="ww-location-recovery-icon"><FiMapPin aria-hidden="true"/></div>
    <div className="ww-location-recovery-copy">
      {!compact&&<span className="ww-location-recovery-tag">LOCATION</span>}
      <h3 id={label}>{blocked ? 'Location is blocked' : locating ? 'Finding your location' : failureTitle ?? 'Start with your location'}</h3>
      <p aria-live="polite">{blocked ? 'Your browser didn’t share your location. You can still continue without it.' : purpose}</p>
      <div className="ww-location-recovery-actions">
        {(!locating || blocked) && <button type="button" className="ww-location-recovery-locate" onClick={onLocate}>
          <FiNavigation aria-hidden="true"/>{blocked || failureTitle ? 'Retry location' : 'Use my device location'}
        </button>}
        <button type="button" className="ww-location-recovery-manual" onClick={onManual}>{manualLabel}</button>
      </div>
      {blocked && <details><summary>How to allow location</summary>
        <p>Open this site’s permissions in your browser, set Location to Allow, then choose Retry location. If it’s still blocked, check your device’s location settings.</p>
      </details>}
    </div>
  </section>;
}
