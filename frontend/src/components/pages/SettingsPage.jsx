import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { io } from 'socket.io-client';
import t from '../../i18n/he.json';
import useStore, { UPDATE_INITIATOR_KEY } from '../../store/index.js';
import { MIN_SLIDE_SECONDS } from '../Screensaver.jsx';
import useSettings from '../../hooks/useSettings.js';
import { DEFAULT_LEAD_MIN } from '../../hooks/reminderSchedule.js';
import {
  playReminderTone,
  stopReminderTone,
  normalizeTone,
  DEFAULT_TONE,
} from '../../hooks/reminderTones.js';
import { fetchApi } from '../../hooks/useApi.js';
import useSchool from '../../hooks/useSchool.js';
import OnScreenKeyboard from '../OnScreenKeyboard.jsx';
import { IS_PHONE } from '../../phone.js';
import StarIcon from '../StarIcon.jsx';
import WifiPopup from '../WifiPopup.jsx';
import BluetoothPopup from '../BluetoothPopup.jsx';
import FolderPickerPopup from '../FolderPickerPopup.jsx';
import SmbSetupPopup from '../SmbSetupPopup.jsx';

// ─── Socket.io singleton (same pattern as useTasks / useHomeAssistant) ──────

let socket = null;

function getSocket() {
  if (!socket) {
    socket = io('/', {
      path: '/socket.io',
      transports: ['websocket', 'polling'],
      reconnectionAttempts: Infinity,
      reconnectionDelay: 2000,
    });
  }
  return socket;
}

// ─── Icons ──────────────────────────────────────────────────────────────────

function PlusIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    </svg>
  );
}

function TrashIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  );
}

function LinkIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </svg>
  );
}

function WifiIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M5 12.55a11 11 0 0 1 14.08 0" />
      <path d="M1.42 9a16 16 0 0 1 21.16 0" />
      <path d="M8.53 16.11a6 6 0 0 1 6.95 0" />
      <line x1="12" y1="20" x2="12.01" y2="20" />
    </svg>
  );
}

function BluetoothIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="6.5 6.5 17.5 17.5 12 23 12 1 17.5 6.5 6.5 17.5" />
    </svg>
  );
}

function ShareIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className={className}>
      <rect x="3" y="4" width="18" height="7" rx="2" />
      <rect x="3" y="13" width="18" height="7" rx="2" />
      <path d="M7 7.5h.01M7 16.5h.01" strokeLinecap="round" />
    </svg>
  );
}

function RefreshIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <polyline points="23 4 23 10 17 10" />
      <polyline points="1 20 1 14 7 14" />
      <path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15" />
    </svg>
  );
}

function PowerIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
      <line x1="12" y1="2" x2="12" y2="12" />
    </svg>
  );
}

function SaveIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
      <polyline points="17 21 17 13 7 13 7 21" />
      <polyline points="7 3 7 8 15 8" />
    </svg>
  );
}

function Spinner({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={`${className} animate-spin`}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" opacity="0.25" />
      <path d="M12 2a10 10 0 0 1 10 10" stroke="currentColor" strokeWidth="3"
        strokeLinecap="round" />
    </svg>
  );
}

function UploadIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  );
}

// ─── Shared UI Primitives ────────────────────────────────────────────────────

/** Section card wrapper */
function Section({ title, children }) {
  return (
    <div className="bg-surf border border-bd rounded-2xl p-6 mb-4 pt:rounded-3xl pt:p-8 pt:mb-6 ph:rounded-2xl ph:p-4 ph:mb-3">
      <h2 className="text-xl font-semibold text-tp mb-4 pt:text-2xl pt:mb-5 ph:text-lg ph:mb-3">{title}</h2>
      {children}
    </div>
  );
}

/** Labelled text / password input. Pass `onKeyboard` to drive the app's
 * OnScreenKeyboard (the kiosk has no physical one): it fires on focus and tap,
 * and the caller renders the keyboard and routes its keys into `value`. */
function InputRow({ label, type = 'text', placeholder = '', value, onChange, className = '', dir = 'auto', onKeyboard }) {
  if (IS_PHONE) onKeyboard = undefined;   // the phone's own keyboard, not the kiosk's
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && <label className="text-sm font-medium text-ts">{label}</label>}
      <input
        type={type}
        placeholder={placeholder}
        value={value}
        onChange={onChange}
        inputMode={onKeyboard ? 'none' : undefined}
        onFocus={onKeyboard}
        onClick={onKeyboard}
        className="bg-s2 border border-bd rounded-xl min-h-[56px] px-4 text-tp text-base
                   placeholder:text-tm focus:outline-none focus:border-acc
                   transition-colors duration-[var(--dur-fast)] w-full"
        dir={dir}
      />
    </div>
  );
}

/** Labelled select */
function SelectRow({ label, value, onChange, options, className = '' }) {
  return (
    <div className={`flex flex-col gap-1.5 ${className}`}>
      {label && <label className="text-sm font-medium text-ts">{label}</label>}
      <div className="relative">
        <select
          value={value}
          onChange={onChange}
          className="bg-s2 border border-bd rounded-xl min-h-[56px] px-4 text-tp text-base
                     focus:outline-none focus:border-acc appearance-none
                     transition-colors duration-[var(--dur-fast)] w-full pe-8"
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        {/* Chevron indicator */}
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
          className="absolute end-3 top-1/2 -translate-y-1/2 w-4 h-4 text-tm pointer-events-none">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>
    </div>
  );
}

function CheckboxListRow({ label, values, onChange, options, emptyLabel }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium text-ts">{label}</span>
      {options.length === 0 ? (
        <span className="text-sm text-tm">{emptyLabel}</span>
      ) : (
        <div className="grid grid-cols-2 gap-2 pt:grid-cols-3">
          {options.map((o) => {
            const checked = values.includes(o.value);
            return (
              <label
                key={o.value}
                className={`min-h-[56px] rounded-xl border px-4 flex items-center gap-3 text-base
                            ${checked ? 'bg-acc/15 border-acc text-tp' : 'bg-s2 border-bd text-ts'}`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange(checked ? values.filter((v) => v !== o.value) : [...values, o.value])
                  }
                  className="w-5 h-5 accent-[var(--color-accent)]"
                />
                <span className="truncate">{o.label}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function immichPersonIdFromText(text) {
  return text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0] || '';
}

/** Toggle switch row (label left, switch right) */
function ToggleRow({ label, checked, onChange }) {
  return (
    <div className="flex items-center justify-between min-h-[56px] py-1">
      <span className="text-base text-tp">{label}</span>
      <button
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="relative w-14 h-14 rounded-xl shrink-0 transition-colors
                   duration-[var(--dur-fast)] focus:outline-none"
      >
        <span className={`absolute inset-x-0 top-3 h-8 rounded-full transition-colors
                          duration-[var(--dur-fast)] ${checked ? 'bg-acc' : 'bg-bd'}`} />
        <span
          className={`absolute top-4 w-6 h-6 rounded-full bg-white shadow-card
                      transition-transform duration-[var(--dur-fast)]
                      ${checked ? 'translate-x-[-28px]' : 'translate-x-[-4px]'}`}
          style={{ right: 0 }}
        />
      </button>
    </div>
  );
}

/** Slider with current value readout */
function SliderRow({ label, min, max, step = 1, value, onChange, unit = '' }) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="text-base font-medium text-ts">{label}</label>
        <span className="text-base text-tp font-semibold tabular-nums">
          {value}{unit}
        </span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={onChange}
        style={{ direction: 'ltr' }}
        className="w-full h-2 rounded-full bg-bd appearance-none cursor-pointer
                   [&::-webkit-slider-thumb]:appearance-none
                   [&::-webkit-slider-thumb]:w-5
                   [&::-webkit-slider-thumb]:h-5
                   [&::-webkit-slider-thumb]:rounded-full
                   [&::-webkit-slider-thumb]:bg-acc
                   [&::-webkit-slider-thumb]:shadow-card
                   [&::-webkit-slider-thumb]:cursor-pointer"
      />
    </div>
  );
}

/** Generic action button */
function Btn({ onClick, children, variant = 'default', icon, className = '', disabled = false }) {
  const variants = {
    default:  'bg-s2 text-ts border border-bd hover:bg-bd',
    primary:  'bg-acc text-white hover:bg-acc/90',
    danger:   'bg-coral/20 text-coral-d hover:bg-coral/40',
    success:  'bg-mint/30 text-mint-d hover:bg-mint/60',
  };
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`ripple inline-flex items-center gap-2 px-5 min-h-[56px] rounded-xl
                  font-semibold text-lg active:scale-95 transition-all duration-[var(--dur-fast)]
                  disabled:opacity-50 disabled:active:scale-100
                  ${variants[variant]} ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

// ─── Debounce helper for settings saves ─────────────────────────────────────

function useDebouncedSave(updateSettings, delay = 800) {
  const timerRef = useRef(null);

  return useCallback(
    (obj) => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        updateSettings(obj);
      }, delay);
    },
    [updateSettings, delay]
  );
}

// ─── Section: Profile ────────────────────────────────────────────────────────

function ProfileSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const debouncedSave = useDebouncedSave(updateSettings);

  const greetingStyle = settings.greetingStyle || 'casual';

  return (
    <Section title={t.settings.profile}>
      <div className="flex flex-col gap-4">
        <InputRow
          label={t.settings.name}
          placeholder={t.settings.namePlaceholder}
          value={settings.userName || ''}
          onChange={(e) => {
            setSettings({ userName: e.target.value });
            debouncedSave({ userName: e.target.value });
          }}
        />
        <SelectRow
          label={t.settings.greetingStyle}
          value={greetingStyle}
          onChange={(e) => {
            setSettings({ greetingStyle: e.target.value });
            updateSettings({ greetingStyle: e.target.value });
          }}
          options={[
            { value: 'casual',  label: t.settings.greetingCasual },
            { value: 'formal',  label: t.settings.greetingFormal },
          ]}
        />
      </div>
    </Section>
  );
}

// ─── Section: Location ───────────────────────────────────────────────────────

function SearchIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function PinIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

/** City search-as-you-type with a results dropdown, backed by the Open-Meteo
 * geocoding proxy at /api/weather/geocode. Selecting a result saves
 * location + latitude + longitude together so weather always matches what
 * the user actually picked (previously the free-text "city" field did
 * nothing — weather only ever read latitude/longitude, which had to be
 * hand-entered separately with no way to verify they matched the city). */
function CitySearchBox({ onSelect }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [open, setOpen] = useState(false);
  const debounceRef = useRef(null);
  const boxRef = useRef(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const data = await fetchApi(`/api/weather/geocode?q=${encodeURIComponent(trimmed)}`);
        setResults(data?.results || []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 400);
    return () => clearTimeout(debounceRef.current);
  }, [query]);

  // Close dropdown on click outside
  useEffect(() => {
    if (!open) return;
    function handleClick(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener('pointerdown', handleClick);
    return () => document.removeEventListener('pointerdown', handleClick);
  }, [open]);

  return (
    <div ref={boxRef} className="relative flex flex-col gap-1.5">
      <label className="text-base font-medium text-ts">{t.settings.city}</label>
      <div className="relative">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          placeholder={t.settings.citySearchPlaceholder}
          className="bg-s2 border border-bd rounded-xl min-h-[56px] px-4 ps-11 text-tp text-base
                     placeholder:text-tm focus:outline-none focus:border-acc
                     transition-colors duration-[var(--dur-fast)] w-full"
          dir="auto"
        />
        <SearchIcon className="absolute start-3 top-1/2 -translate-y-1/2 w-4 h-4 text-tm pointer-events-none" />
      </div>

      {open && (searching || results.length > 0 || query.trim().length >= 2) && (
        <div className="absolute top-full inset-x-0 mt-1 z-10 bg-surf border border-bd rounded-xl
                        shadow-popover max-h-64 overflow-y-auto">
          {searching ? (
            <div className="px-4 py-4 text-base text-tm">{t.settings.citySearching}</div>
          ) : results.length === 0 ? (
            <div className="px-4 py-4 text-base text-tm">{t.settings.cityNoResults}</div>
          ) : (
            results.map((r) => (
              <button
                key={r.id}
                onClick={() => {
                  onSelect(r);
                  setQuery('');
                  setResults([]);
                  setOpen(false);
                }}
                className="w-full flex items-center gap-3 min-h-[56px] px-4 py-2.5 text-right hover:bg-s2
                           transition-colors active:scale-[0.98]"
              >
                <PinIcon className="w-4 h-4 text-acc shrink-0" />
                <div className="flex flex-col min-w-0">
                  <span className="text-base text-tp truncate">{r.name}</span>
                  <span className="text-sm text-ts truncate">
                    {[r.admin1, r.country].filter(Boolean).join(', ')}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}

function LocationSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings, addToast } = useStore();
  const debouncedSave = useDebouncedSave(updateSettings);

  const hasCoords = settings.latitude !== '' && settings.latitude != null
    && settings.longitude !== '' && settings.longitude != null;

  const handleSelectCity = useCallback((r) => {
    const patch = {
      location: r.name,
      locationAdmin: r.admin1 || '',
      locationCountry: r.country || '',
      latitude: r.latitude,
      longitude: r.longitude,
    };
    setSettings(patch);
    updateSettings(patch);
    addToast('success', `${t.settings.citySelected}: ${r.name}`);
  }, [setSettings, updateSettings, addToast]);

  return (
    <Section title={t.settings.location}>
      <div className="flex flex-col gap-4">
        <CitySearchBox onSelect={handleSelectCity} />

        {/* Clear confirmation of what's currently configured, so the user
            can verify the picker resolved the correct city. */}
        <div className={`flex items-center gap-3 px-4 py-3 rounded-xl border
                          ${hasCoords ? 'bg-[var(--mint-bg)] border-transparent' : 'bg-s2 border-bd'}`}>
          <PinIcon className={`w-5 h-5 shrink-0 ${hasCoords ? 'text-[var(--mint-d)]' : 'text-tm'}`} />
          {hasCoords ? (
            <div className="flex flex-col min-w-0">
              <span className="text-sm text-ts">{t.settings.cityCurrentlySet}</span>
              <span className="text-base font-semibold text-tp truncate">
                {settings.location}
                {(settings.locationAdmin || settings.locationCountry) && (
                  <span className="font-normal text-ts">
                    {' — '}
                    {[settings.locationAdmin, settings.locationCountry].filter(Boolean).join(', ')}
                  </span>
                )}
              </span>
              <span className="text-sm text-ts tabular-nums" style={{ direction: 'ltr', textAlign: 'right' }}>
                {Number(settings.latitude).toFixed(4)}, {Number(settings.longitude).toFixed(4)}
              </span>
            </div>
          ) : (
            <span className="text-base text-ts">{t.settings.cityNotSet}</span>
          )}
        </div>

        <div className="flex gap-3">
          <InputRow
            label={t.settings.latitude}
            placeholder="31.7683"
            value={settings.latitude || ''}
            onChange={(e) => {
              setSettings({ latitude: e.target.value });
              debouncedSave({ latitude: e.target.value });
            }}
            className="flex-1"
          />
          <InputRow
            label={t.settings.longitude}
            placeholder="35.2137"
            value={settings.longitude || ''}
            onChange={(e) => {
              setSettings({ longitude: e.target.value });
              debouncedSave({ longitude: e.target.value });
            }}
            className="flex-1"
          />
        </div>
        <span className="text-sm text-ts -mt-2">{t.settings.cityCoordsHint}</span>
      </div>
    </Section>
  );
}


// ─── Section: ICS Calendar URLs ─────────────────────────────────────────────

const REMINDER_TONE_OPTIONS = [
  { value: 'beep',  labelKey: 'toneBeep' },
  { value: 'alarm', labelKey: 'toneAlarm' },
  { value: 'chime', labelKey: 'toneChime' },
  { value: 'bell',  labelKey: 'toneBell' },
];

const REMINDER_LEAD_OPTIONS = [
  { value: '2',  label: '2 דקות' },
  { value: '5',  label: '5 דקות' },
  { value: '10', label: '10 דקות' },
  { value: '15', label: '15 דקות' },
  { value: '30', label: '30 דקות' },
  { value: '60', label: 'שעה' },
];

const ICS_COLOR_OPTIONS = [
  { value: 'mint',  label: t.calendarColors.mint,     hex: '#2a9d7f' },
  { value: 'lav',   label: t.calendarColors.lavender,  hex: '#5b52cc' },
  { value: 'coral', label: t.calendarColors.coral,     hex: '#c95454' },
  { value: 'gold',  label: t.calendarColors.gold,      hex: '#b07c10' },
];

function IcsCalendarSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const addToast = useStore((s) => s.addToast);

  const [newUrl, setNewUrl] = useState('');
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState('mint');
  // Ringtone files the user dropped into backend/data/sounds/reminders/
  const [fileTones, setFileTones] = useState([]);
  const [previewing, setPreviewing] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState(null);

  // Never leave a preview ringing after leaving Settings.
  useEffect(() => () => stopReminderTone(), []);

  useEffect(() => {
    let cancelled = false;
    fetchApi('/api/settings/reminder-tones')
      .then((d) => {
        if (!cancelled && Array.isArray(d?.tones)) setFileTones(d.tones);
      })
      .catch(() => {}); // built-in tones are enough if this fails
    return () => {
      cancelled = true;
    };
  }, []);

  const icsUrls = Array.isArray(settings.calendarIcsUrls) ? settings.calendarIcsUrls : [];

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const data = await fetchApi('/api/calendar/ics/refresh', { method: 'POST' });
      setLastRefresh(new Date());
      addToast(
        'success',
        t.settings.calendarRefreshed
          .replace('{events}', String(data?.events ?? 0))
          .replace('{cals}', String(data?.calendars ?? 0))
      );
    } catch (err) {
      addToast('error', err?.message || t.settings.calendarRefreshFailed);
    } finally {
      setRefreshing(false);
    }
  }, [addToast]);

  const handleAdd = useCallback(() => {
    if (!newUrl.trim()) {
      addToast('warning', t.settings.calendarUrlRequired);
      return;
    }
    const entry = {
      url: newUrl.trim(),
      name: newName.trim() || 'Calendar',
      color: newColor,
      id: 'ics_' + Date.now(),
    };
    const updated = [...icsUrls, entry];
    setSettings({ calendarIcsUrls: updated });
    updateSettings({ calendarIcsUrls: updated });
    setNewUrl('');
    setNewName('');
    setNewColor('mint');
    addToast('success', t.settings.calendarAdded);
  }, [newUrl, newName, newColor, icsUrls, setSettings, updateSettings, addToast]);

  const handleRemove = useCallback(
    (id) => {
      const updated = icsUrls.filter((c) => c.id !== id);
      setSettings({ calendarIcsUrls: updated });
      updateSettings({ calendarIcsUrls: updated });
      addToast('success', t.settings.calendarRemoved);
    },
    [icsUrls, setSettings, updateSettings, addToast]
  );

  return (
    <Section title={t.settings.calendarUrls}>
      <div className="flex flex-col gap-4">
        {/* Instructions */}
        <p className="text-sm text-ts leading-relaxed">
          {t.settings.calendarIcsInstructions}
        </p>

        {/* Add form */}
        <div className="flex flex-col gap-3 p-4 bg-[var(--s2)] border border-[var(--bd)] rounded-xl">
          <input
            type="url"
            value={newUrl}
            onChange={(e) => setNewUrl(e.target.value)}
            placeholder={t.settings.calendarUrlPlaceholder}
            className="w-full min-h-[56px] px-4 rounded-xl bg-[var(--bg)] border border-[var(--bd)] text-[var(--tp)] text-base
                       placeholder:text-[var(--tm)] focus:outline-none focus:border-[var(--acc)]"
            dir="ltr"
          />
          <div className="flex gap-3 ph:flex-col">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t.settings.calendarNamePlaceholder}
              className="flex-1 min-h-[56px] px-4 rounded-xl bg-[var(--bg)] border border-[var(--bd)] text-[var(--tp)] text-base
                         placeholder:text-[var(--tm)] focus:outline-none focus:border-[var(--acc)]"
              dir="rtl"
            />
            {/* Color picker as colored buttons */}
            <div className="flex items-center gap-1.5 shrink-0 ph:flex-wrap ph:shrink">
              {ICS_COLOR_OPTIONS.map((c) => (
                <button
                  key={c.value}
                  onClick={() => setNewColor(c.value)}
                  title={c.label}
                  className={`w-14 h-14 rounded-full border-2 transition-all duration-150
                              ${newColor === c.value
                                ? 'border-[var(--tp)] scale-110'
                                : 'border-transparent opacity-60 hover:opacity-100'}`}
                  style={{ backgroundColor: c.hex }}
                />
              ))}
            </div>
          </div>
          <Btn variant="primary" onClick={handleAdd} disabled={!newUrl.trim()}>
            <PlusIcon className="w-4 h-4" />
            {t.settings.addCalendarUrl}
          </Btn>
        </div>

        {/* List of configured calendars */}
        {icsUrls.length === 0 ? (
          <p className="text-base text-ts">{t.settings.noCalendarsConfigured}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {icsUrls.map((cal) => {
              const colorHex = ICS_COLOR_OPTIONS.find((c) => c.value === cal.color)?.hex || '#888';
              return (
                <li
                  key={cal.id}
                  className="flex items-center gap-3 bg-[var(--s2)] border border-[var(--bd)] rounded-xl px-4 py-3"
                >
                  <div
                    className="w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: colorHex }}
                  />
                  <div className="flex-1 min-w-0">
                    <p className="text-base font-medium text-[var(--tp)] truncate">{cal.name}</p>
                    <p className="text-sm text-ts truncate" dir="ltr">{cal.url}</p>
                  </div>
                  <Btn variant="danger" icon={<TrashIcon />} onClick={() => handleRemove(cal.id)}>
                    {t.settings.removeCalendar}
                  </Btn>
                </li>
              );
            })}
          </ul>
        )}

        {/* Manual pull. Automatic polling already happens every 5 minutes;
            this is for "I just added an event and want it now". */}
        <div className="flex flex-col gap-1.5 border-t border-bd pt-3">
          <Btn onClick={handleRefresh} disabled={refreshing}>
            <RefreshIcon className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing ? t.settings.calendarRefreshing : t.settings.calendarRefresh}
          </Btn>
          <p className="text-sm text-tm">
            {t.settings.calendarAutoRefreshHint}
            {lastRefresh
              ? ` · ${t.settings.calendarLastRefresh} ${lastRefresh.toLocaleTimeString('he-IL', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}`
              : ''}
          </p>
        </div>

        {/* Audible reminder before a timed event starts */}
        <div className="flex flex-col border-t border-bd pt-1">
          <ToggleRow
            label={t.settings.eventReminders}
            checked={settings.eventRemindersEnabled !== false}
            onChange={(val) => {
              setSettings({ eventRemindersEnabled: val });
              updateSettings({ eventRemindersEnabled: val });
            }}
          />
          <p className="text-sm text-ts -mt-1 mb-2">{t.settings.eventRemindersHint}</p>
          <p className="text-sm text-tm mb-2">{t.settings.reminderToneCustomHint}</p>
          {settings.eventRemindersEnabled !== false && (
            <div className="flex flex-col gap-3">
              <SelectRow
                label={t.settings.eventReminderLead}
                value={String(settings.eventReminderLeadMin ?? DEFAULT_LEAD_MIN)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings({ eventReminderLeadMin: val });
                  updateSettings({ eventReminderLeadMin: val });
                }}
                options={REMINDER_LEAD_OPTIONS}
              />
              <SelectRow
                label={t.settings.reminderTone}
                value={normalizeTone(settings.reminderTone)}
                onChange={(e) => {
                  const val = e.target.value;
                  setSettings({ reminderTone: val });
                  updateSettings({ reminderTone: val });
                  // Preview the choice immediately (this also cuts off any
                  // tone still playing from the previous selection).
                  setPreviewing(true);
                  playReminderTone(val, 0.5, () => setPreviewing(false));
                }}
                options={[
                  ...REMINDER_TONE_OPTIONS.map((o) => ({
                    value: o.value,
                    label: t.settings[o.labelKey],
                  })),
                  ...fileTones.map((f) => ({ value: f.id, label: f.label })),
                ]}
              />
              <Btn
                variant={previewing ? 'danger' : 'default'}
                onClick={() => {
                  if (previewing) {
                    stopReminderTone();
                    setPreviewing(false);
                    return;
                  }
                  const tone = normalizeTone(settings.reminderTone || DEFAULT_TONE);
                  setPreviewing(true);
                  if (!playReminderTone(tone, 0.5, () => setPreviewing(false))) {
                    setPreviewing(false);
                    addToast('warning', t.settings.eventReminderNoAudio);
                  }
                }}
              >
                {previewing ? t.settings.eventReminderStop : t.settings.eventReminderTest}
              </Btn>
            </div>
          )}
        </div>
      </div>
    </Section>
  );
}

// ─── Section: Google Calendar (two-way sync) ────────────────────────────────
// The googleCalendars setting ([{ account, id, name, color, writable }]) is what
// the mirror shows; googleDefaultCalendar ("<account>|<id>", '' = local) is where
// new events go. Sign-in: a QR for a phone, or this screen (see routes/auth.js).

function GoogleCalendarSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const addToast = useStore((s) => s.addToast);
  const showConfirm = useStore((s) => s.showConfirm);
  const g = t.googleCalendar;

  const [status, setStatus] = useState(null); // { configured, redirectUri, accounts }
  const [lists, setLists] = useState([]); // [{ email, calendars, error, needsReconnect }]
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [editKeys, setEditKeys] = useState(false);
  const [connect, setConnect] = useState(null); // { qrSvg, phoneUrl, screenUrl } while the QR is up
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const st = await fetchApi('/api/auth/google/status');
      setStatus(st);
      const data = st.accounts.length ? await fetchApi('/api/calendar/google/calendars') : null;
      setLists(data?.accounts || []);
    } catch {
      setStatus((s) => s || { configured: false, redirectUri: '', accounts: [] });
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // A phone (or this screen) finished signing in.
  useEffect(() => {
    const s = getSocket();
    const onLinked = ({ email }) => {
      setConnect(null);
      addToast('success', g.linked.replace('{email}', email));
      load();
    };
    s.on('auth:google:linked', onLinked);
    return () => s.off('auth:google:linked', onLinked);
  }, [addToast, load, g]);

  const selected = Array.isArray(settings.googleCalendars) ? settings.googleCalendars : [];
  const writable = selected.filter((c) => c.writable);

  const saveCalendars = (next) => {
    const patch = { googleCalendars: next };
    // The default for new events must stay one of the shown, writable calendars.
    const def = settings.googleDefaultCalendar || '';
    if (def && !next.some((c) => c.writable && `${c.account}|${c.id}` === def)) patch.googleDefaultCalendar = '';
    setSettings(patch);
    updateSettings(patch);
  };

  const saveKeys = async () => {
    setBusy(true);
    const ok = await updateSettings({ googleClientId: clientId.trim(), googleClientSecret: clientSecret.trim() });
    setBusy(false);
    if (!ok) return addToast('error', t.settings.settingsSaveFailed);
    setClientSecret('');
    setEditKeys(false);
    load();
  };

  const startConnect = async () => {
    setBusy(true);
    try {
      const data = await fetchApi('/api/auth/google/start', {
        method: 'POST',
        body: JSON.stringify({ origin: window.location.origin }),
      });
      // A phone signs in right here; the mirror shows a QR for one.
      if (IS_PHONE) window.location.assign(data.screenUrl);
      else setConnect(data);
    } catch (err) {
      addToast('error', apiErrorText(err, g.startFailed));
    } finally {
      setBusy(false);
    }
  };

  const unlink = (email) =>
    showConfirm({
      title: g.disconnectTitle,
      message: g.disconnectMessage.replace('{email}', email),
      onConfirm: async () => {
        try {
          await fetchApi(`/api/auth/google/${encodeURIComponent(email)}`, { method: 'DELETE' });
          saveCalendars(selected.filter((c) => c.account !== email));
        } catch (err) {
          addToast('error', apiErrorText(err, t.settings.settingsSaveFailed));
        }
        load();
      },
    });

  const toggleCalendar = (email, cal, entry) =>
    saveCalendars(
      entry
        ? selected.filter((c) => c !== entry)
        : [...selected, {
            account: email,
            id: cal.id,
            name: cal.name,
            color: ICS_COLOR_OPTIONS[selected.length % ICS_COLOR_OPTIONS.length].value,
            writable: cal.writable,
          }]
    );

  if (!status) return null;
  const showKeys = !status.configured || editKeys;

  return (
    <Section title={g.title}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ts leading-relaxed">{g.intro}</p>

        {showKeys && (
          <div className="flex flex-col gap-3 p-4 bg-s2 border border-bd rounded-xl">
            <ol className="list-decimal ps-5 text-sm text-ts leading-relaxed flex flex-col gap-1">
              {g.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ts">{g.redirectUri}</span>
              <code className="bg-bg border border-bd rounded-xl px-4 py-3 text-sm text-tp break-all select-all" dir="ltr">
                {status.redirectUri}
              </code>
            </div>
            <InputRow
              label={g.clientId}
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="….apps.googleusercontent.com"
              dir="ltr"
            />
            <InputRow
              label={g.clientSecret}
              type="password"
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={settings.googleClientSecretSet ? '••••••••' : 'GOCSPX-…'}
              dir="ltr"
            />
            <Btn
              variant="primary"
              icon={busy ? <Spinner /> : <SaveIcon />}
              onClick={saveKeys}
              disabled={busy || !clientId.trim() || (!clientSecret.trim() && !settings.googleClientSecretSet)}
            >
              {t.common.save}
            </Btn>
          </div>
        )}

        {status.configured && (
          <>
            {lists.map((acc) => (
              <div key={acc.email} className="flex flex-col gap-2 border-t border-bd pt-3">
                <div className="flex items-center gap-3">
                  <span className="flex-1 min-w-0 text-base font-medium text-tp truncate" dir="ltr">{acc.email}</span>
                  <Btn variant="danger" icon={<TrashIcon />} onClick={() => unlink(acc.email)}>{g.disconnect}</Btn>
                </div>
                {acc.error && (
                  <p className="text-sm text-red-500">{acc.needsReconnect ? g.needsReconnect : g.listFailed}</p>
                )}
                {acc.calendars.map((cal) => {
                  const entry = selected.find((c) => c.account === acc.email && c.id === cal.id);
                  return (
                    <div
                      key={cal.id}
                      className={`flex items-center gap-3 rounded-xl border px-4 ph:flex-wrap ph:py-2
                                  ${entry ? 'bg-acc/10 border-acc' : 'bg-s2 border-bd'}`}
                    >
                      <label className="flex-1 min-w-0 flex items-center gap-3 min-h-[56px] cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-6 h-6 shrink-0 accent-[var(--acc)]"
                          checked={!!entry}
                          onChange={() => toggleCalendar(acc.email, cal, entry)}
                        />
                        <span className="text-base text-tp truncate">{cal.name}</span>
                        {!cal.writable && <span className="text-xs text-tm shrink-0">{g.readOnly}</span>}
                      </label>
                      {entry && (
                        <div className="flex gap-1.5 shrink-0">
                          {ICS_COLOR_OPTIONS.map((c) => (
                            <button
                              key={c.value}
                              title={c.label}
                              onClick={() => saveCalendars(selected.map((x) => (x === entry ? { ...x, color: c.value } : x)))}
                              className={`w-14 h-14 rounded-full border-2 transition-all duration-150
                                          ${entry.color === c.value ? 'border-[var(--tp)] scale-110' : 'border-transparent opacity-60'}`}
                              style={{ backgroundColor: c.hex }}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}

            {writable.length > 0 && (
              <SelectRow
                label={g.defaultTarget}
                value={settings.googleDefaultCalendar || ''}
                onChange={(e) => {
                  setSettings({ googleDefaultCalendar: e.target.value });
                  updateSettings({ googleDefaultCalendar: e.target.value });
                }}
                options={[
                  { value: '', label: t.calendar.localCalendar },
                  ...writable.map((c) => ({ value: `${c.account}|${c.id}`, label: c.name })),
                ]}
              />
            )}
            {selected.length > 0 && <p className="text-sm text-tm">{g.syncHint}</p>}

            <div className="flex gap-2 flex-wrap">
              <Btn variant="primary" icon={busy ? <Spinner /> : <LinkIcon />} onClick={startConnect} disabled={busy}>
                {status.accounts.length ? g.addAccount : g.connect}
              </Btn>
              {!editKeys && (
                <Btn onClick={() => { setClientId(settings.googleClientId || ''); setEditKeys(true); }}>
                  {g.editKeys}
                </Btn>
              )}
            </div>
          </>
        )}
      </div>

      {connect && (
        <div className="fixed inset-0 z-[45] flex items-center justify-center" style={{ direction: 'rtl' }}>
          <div className="absolute inset-0 bg-black/50" onClick={() => setConnect(null)} />
          <div
            className="relative bg-surf rounded-2xl shadow-modal p-8 flex flex-col items-center gap-4 text-center"
            style={{ width: 460, maxWidth: '90vw', animation: 'popupIn var(--dur-normal) var(--ease-out) forwards' }}
          >
            <h3 className="text-xl font-semibold text-tp">{g.scanTitle}</h3>
            <img
              alt={connect.phoneUrl}
              className="w-64 h-64 bg-white rounded-xl p-2"
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(connect.qrSvg)}`}
            />
            <p className="text-sm text-ts leading-relaxed">{g.scanHint}</p>
            <div className="flex gap-2">
              <Btn onClick={() => window.location.assign(connect.screenUrl)}>{g.signInHere}</Btn>
              <Btn onClick={() => setConnect(null)}>{t.common.cancel}</Btn>
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

// ─── Section: Home Assistant ─────────────────────────────────────────────────

function HomeAssistantSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const addToast = useStore((s) => s.addToast);
  const [testing, setTesting] = useState(false);
  const debouncedSave = useDebouncedSave(updateSettings);

  const handleTest = useCallback(async () => {
    setTesting(true);
    try {
      const patch = { haHost: settings.haHost || '' };
      if (settings.haToken) patch.haToken = settings.haToken;
      await updateSettings(patch);
      await fetchApi('/api/ha/states');
      addToast('success', t.settings.haConnectionOk);
    } catch {
      addToast('error', t.settings.haConnectionFail);
    } finally {
      setTesting(false);
    }
  }, [settings.haHost, settings.haToken, updateSettings, addToast]);

  return (
    <Section title={t.settings.smartHome}>
      <div className="flex flex-col gap-4">
        <InputRow
          label={t.settings.haUrl}
          placeholder="http://homeassistant.local:8123"
          value={settings.haHost || ''}
          onChange={(e) => {
            setSettings({ haHost: e.target.value });
            debouncedSave({ haHost: e.target.value });
          }}
        />
        <InputRow
          label={t.settings.haToken}
          type="password"
          placeholder={settings.haTokenSet ? '••••••••' : 'eyJ...'}
          value={settings.haToken || ''}
          onChange={(e) => {
            setSettings({ haToken: e.target.value });
            debouncedSave({ haToken: e.target.value });
          }}
        />
        <Btn icon={testing ? <Spinner /> : <LinkIcon />} onClick={handleTest} disabled={testing}>
          {t.settings.testConnection}
        </Btn>
      </div>
    </Section>
  );
}

// ─── Section: Security cameras ───────────────────────────────────────────────

function CameraIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M23 7l-7 5 7 5V7z" />
      <rect x="1" y="5" width="15" height="14" rx="2" />
    </svg>
  );
}

function PencilIcon({ className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
    </svg>
  );
}

const CAMERA_KINDS = ['rtsp', 'hikvision', 'dahua', 'dvrip', 'onvif', 'frigate', 'http'];

// The form fields each kind actually uses ('auth' = username + password).
// Everything else is hidden and blanked on save, so a DVR form never shows a
// URL box and a URL camera never asks for a channel. frigateCamera and
// motionEntity apply to every kind and are always shown.
const CAMERA_KIND_FIELDS = {
  rtsp:      ['source'],
  http:      ['source'],
  hikvision: ['host', 'port', 'httpPort', 'auth', 'channel'],
  dahua:     ['host', 'port', 'httpPort', 'auth', 'channel'],
  dvrip:     ['host', 'port', 'auth', 'channel'],
  onvif:     ['host', 'port', 'auth'],
  frigate:   [],
};

// Placeholder only: an empty port means "backend default" for the kind.
const CAMERA_DEFAULT_PORT = { hikvision: 554, dahua: 554, dvrip: 34567, onvif: 80 };

const CAMERA_EVENT_TYPES = [
  { value: 'motion', labelKey: 'eventMotion' },
  { value: 'object', labelKey: 'eventObject' },
  { value: 'face',   labelKey: 'eventFace' },
];

const EMPTY_CAMERA = {
  name: '', kind: 'rtsp', host: '', port: '', httpPort: '', username: '', password: '',
  channel: '', source: '', frigateCamera: '', motionEntity: '', enabled: true,
};

/** Form state from a camera as the API returns it (nulls → '', password never prefilled). */
function cameraDraft(cam = {}) {
  const d = { ...EMPTY_CAMERA };
  for (const k of Object.keys(d)) {
    if (cam[k] != null) d[k] = typeof d[k] === 'string' ? String(cam[k]) : cam[k];
  }
  return { ...d, id: cam.id, passwordSet: !!cam.passwordSet, password: '' };
}

/** Friendly Hebrew error for the draft, or null when it can be sent. */
function validateCamera(d, { needName = true } = {}) {
  const c = t.camerasSettings;
  const has = (k) => (CAMERA_KIND_FIELDS[d.kind] || []).includes(k);
  const isPort = (v) => /^\d+$/.test(v) && +v >= 1 && +v <= 65535;
  if (needName && !d.name.trim()) return c.errName;
  if (has('host') && !d.host.trim()) return c.errHost;
  if (has('source')) {
    const re = d.kind === 'http' ? /^https?:\/\/\S+$/i : /^[a-z][a-z0-9+.-]*:\/\/\S+$/i;
    if (!re.test(d.source.trim())) return c.errSource;
  }
  if (d.kind === 'frigate' && !d.frigateCamera.trim()) return c.errFrigateCamera;
  for (const k of ['port', 'httpPort']) {
    const v = String(d[k]).trim();
    if (has(k) && v && !isPort(v)) return c.errPort;
  }
  const ch = String(d.channel).trim();
  if (has('channel') && ch && !(/^\d+$/.test(ch) && +ch >= 1)) return c.errChannel;
  return null;
}

/** Request body per the cameras contract (camelCase). */
function cameraPayload(d) {
  const has = (k) => (CAMERA_KIND_FIELDS[d.kind] || []).includes(k);
  const num = (v) => (String(v).trim() ? Number(v) : null);
  return {
    ...(d.id ? { id: d.id } : {}),
    name: d.name.trim(),
    kind: d.kind,
    host: has('host') ? d.host.trim() : '',
    port: has('port') ? num(d.port) : null,
    httpPort: has('httpPort') ? num(d.httpPort) : null,
    username: has('auth') ? d.username.trim() : '',
    // The backend never sends the password back: leaving it out keeps the stored one.
    ...(has('auth') && d.password ? { password: d.password } : {}),
    channel: has('channel') ? (num(d.channel) ?? 1) : 1,
    // A '***' left in the URL also means "keep the stored password".
    source: has('source') ? d.source.trim() : '',
    frigateCamera: d.frigateCamera.trim(),
    motionEntity: d.motionEntity || '',
    enabled: d.enabled !== false,
  };
}

/** fetchApi errors read `API <status>: <body>`; dig the backend's {error} back out. */
function apiErrorText(err, fallback) {
  try {
    return JSON.parse((err?.message || '').replace(/^API \d+: /, '')).error || fallback;
  } catch {
    return fallback;
  }
}

/** host[:port] of a URL without the URL parser (older Chromium leaves the host
 * of non-http schemes like rtsp:// and onvif:// empty). */
function urlHostPort(url) {
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/]*@)?([^/:?#]+)(?::(\d+))?/i.exec(url || '');
  return { host: m?.[1] || '', port: m?.[2] || '' };
}

function cameraHostLabel(cam) {
  if (cam.host) return cam.port ? `${cam.host}:${cam.port}` : cam.host;
  const { host, port } = urlHostPort(cam.source);
  return port ? `${host}:${port}` : host;
}

/** POST /api/cameras/test answers with a JPEG, so it can't go through fetchApi. */
async function fetchCameraTest(payload) {
  const token = localStorage.getItem('auth_token');
  const res = await fetch('/api/cameras/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
  }).catch(() => null);
  if (!res) throw new Error(t.camerasSettings.testFailed);
  if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) {
    const body = await res.json().catch(() => null);
    throw new Error(body?.error || t.camerasSettings.testFailed);
  }
  return URL.createObjectURL(await res.blob());
}

function CamerasSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const addToast = useStore((s) => s.addToast);
  const showConfirm = useStore((s) => s.showConfirm);
  const debouncedSave = useDebouncedSave(updateSettings);
  const c = t.camerasSettings;

  const [cameras, setCameras] = useState(null); // null = loading
  const [engine, setEngine] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [draft, setDraft] = useState(null);     // camera being added / edited
  const [saving, setSaving] = useState(false);
  const [test, setTest] = useState({ running: false, url: null, error: null });
  const [found, setFound] = useState(null);     // ONVIF discovery results
  const [discovering, setDiscovering] = useState(false);
  const [sensors, setSensors] = useState(null); // HA binary_sensors, motion first
  const [kb, setKb] = useState(null);           // field the on-screen keyboard types into
  const formRef = useRef(null);
  const formOpen = draft !== null;

  const load = useCallback(async () => {
    try {
      const d = await fetchApi('/api/cameras');
      setCameras(Array.isArray(d?.cameras) ? d.cameras : []);
      setEngine(d?.engine || null);
      setLoadError(false);
    } catch {
      setCameras((prev) => prev || []);
      setLoadError(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Free the previous test frame whenever a new one replaces it (and on unmount).
  useEffect(() => () => { if (test.url) URL.revokeObjectURL(test.url); }, [test.url]);

  // Motion sensor choices, fetched once the form first opens.
  useEffect(() => {
    if (!formOpen || sensors) return;
    fetchApi('/api/ha/states')
      .then((d) => {
        const all = (d?.states || []).filter((e) => e.entity_id?.startsWith('binary_sensor.'));
        const isMotion = (e) => ['motion', 'occupancy'].includes(e.attributes?.device_class);
        setSensors([...all.filter(isMotion), ...all.filter((e) => !isMotion(e))]);
      })
      .catch(() => setSensors([]));
  }, [formOpen, sensors]);

  const openForm = (cam) => {
    setDraft(cameraDraft(cam));
    setTest({ running: false, url: null, error: null });
    setFound(null);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ block: 'nearest' }));
  };

  const closeForm = () => {
    setDraft(null);
    setKb(null);
  };

  const openKb = (key) => (e) => {
    setKb(key);
    // Keep the field above the keyboard, which covers the bottom 40%.
    e?.target?.scrollIntoView?.({ block: 'center' });
  };

  const kbEdit = (fn) => {
    if (kb === 'frigateUrl') {
      const v = fn(settings.frigateUrl || '');
      setSettings({ frigateUrl: v });
      debouncedSave({ frigateUrl: v });
    } else if (kb) {
      setDraft((d) => d && { ...d, [kb]: fn(String(d[kb] ?? '')) });
    }
  };

  const save = async () => {
    const err = validateCamera(draft);
    if (err) return addToast('warning', err);
    if ((draft.kind === 'frigate' || draft.frigateCamera.trim()) && !settings.frigateUrl) {
      addToast('info', c.frigateNeedsUrl);
    }
    setSaving(true);
    try {
      await fetchApi(draft.id ? `/api/cameras/${encodeURIComponent(draft.id)}` : '/api/cameras', {
        method: draft.id ? 'PUT' : 'POST',
        body: JSON.stringify(cameraPayload(draft)),
      });
      addToast('success', draft.id ? c.saved : c.added);
      closeForm();
    } catch (e) {
      addToast('error', apiErrorText(e, c.saveFailed));
    } finally {
      setSaving(false);
      load();
    }
  };

  const runTest = async () => {
    const err = validateCamera(draft, { needName: false });
    if (err) return addToast('warning', err);
    setTest({ running: true, url: null, error: null });
    try {
      setTest({ running: false, url: await fetchCameraTest(cameraPayload(draft)), error: null });
    } catch (e) {
      setTest({ running: false, url: null, error: e.message });
    }
  };

  const setEnabled = async (cam, enabled) => {
    setCameras((list) => list.map((x) => (x.id === cam.id ? { ...x, enabled } : x)));
    try {
      // Full record back (no password, '***' in source) = everything else unchanged.
      await fetchApi(`/api/cameras/${encodeURIComponent(cam.id)}`, {
        method: 'PUT',
        body: JSON.stringify({ ...cam, enabled }),
      });
    } catch (e) {
      addToast('error', apiErrorText(e, c.saveFailed));
    }
    load();
  };

  const move = async (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= cameras.length) return;
    const next = [...cameras];
    [next[i], next[j]] = [next[j], next[i]];
    setCameras(next);
    try {
      await fetchApi('/api/cameras/order', {
        method: 'PUT',
        body: JSON.stringify({ ids: next.map((x) => x.id) }),
      });
    } catch (e) {
      addToast('error', apiErrorText(e, c.orderFailed));
    }
    load();
  };

  const remove = (cam) =>
    showConfirm({
      title: c.deleteTitle,
      message: c.deleteConfirm.replace('{name}', cam.name),
      onConfirm: async () => {
        try {
          await fetchApi(`/api/cameras/${encodeURIComponent(cam.id)}`, { method: 'DELETE' });
          addToast('success', c.deleted);
        } catch (e) {
          addToast('error', apiErrorText(e, c.deleteFailed));
        }
        load();
      },
    });

  const discover = async () => {
    setDiscovering(true);
    try {
      const d = await fetchApi('/api/cameras/discover');
      setFound(Array.isArray(d?.devices) ? d.devices : []);
    } catch (e) {
      setFound(null);
      addToast('error', apiErrorText(e, c.discoverFailed));
    } finally {
      setDiscovering(false);
    }
  };

  // go2rtc reports devices as onvif://user:pass@host:port; host/port come from there.
  const pickFound = (dev) => {
    const { host, port } = urlHostPort(dev.url || dev.host);
    openForm({ kind: 'onvif', name: dev.name || host, host: host || dev.host || '', port });
  };

  // Draft text field wired to the on-screen keyboard. Hosts/URLs read LTR.
  const field = (key, label, extra = {}) => (
    <InputRow
      label={label}
      value={draft[key]}
      onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
      onKeyboard={openKb(key)}
      dir="ltr"
      {...extra}
    />
  );

  const has = (k) => draft && (CAMERA_KIND_FIELDS[draft.kind] || []).includes(k);

  const motionOptions = draft
    ? [
        { value: '', label: c.motionNone },
        ...(sensors || []).map((e) => ({
          value: e.entity_id,
          label: e.attributes?.friendly_name ? `${e.attributes.friendly_name} · ${e.entity_id}` : e.entity_id,
        })),
        // Keep a saved sensor selectable while HA is unreachable.
        ...(draft.motionEntity && !(sensors || []).some((e) => e.entity_id === draft.motionEntity)
          ? [{ value: draft.motionEntity, label: draft.motionEntity }]
          : []),
      ]
    : [];

  const iconBtn = 'min-w-[56px] min-h-[56px] flex items-center justify-center rounded-xl text-tm ' +
    'hover:text-tp active:scale-95 transition-all duration-[var(--dur-fast)] disabled:opacity-30';

  return (
    <Section title={c.title}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ts -mt-1">{c.desc}</p>

        {engine && !engine.running && (
          <div className="flex flex-col gap-0.5 rounded-xl px-4 py-3 bg-coral/10 border border-coral/30" role="status">
            <span className="text-base font-semibold text-coral-d">{c.engineDown}</span>
            {engine.error && <span className="text-sm text-ts break-words" dir="auto">{engine.error}</span>}
          </div>
        )}

        {draft ? (
          /* ── Add / edit form ── */
          <div ref={formRef} className="flex flex-col gap-4 p-4 rounded-xl bg-s2/60 border border-bd pt:p-5">
            <h3 className="text-lg font-semibold text-tp">{draft.id ? c.editCamera : c.newCamera}</h3>

            {field('name', c.name, { placeholder: c.namePlaceholder, dir: 'auto' })}
            <SelectRow
              label={c.kind}
              value={draft.kind}
              onChange={(e) => {
                const kind = e.target.value;
                setDraft((d) => ({ ...d, kind }));
                setTest({ running: false, url: null, error: null });
              }}
              options={CAMERA_KINDS.map((k) => ({ value: k, label: c.kinds[k] }))}
            />

            {has('source') && field('source', c.source, {
              placeholder: draft.kind === 'http' ? c.sourcePlaceholderHttp : c.sourcePlaceholderRtsp,
            })}

            {has('host') && (
              <div className="grid grid-cols-3 gap-3">
                {field('host', c.host, { placeholder: '192.168.1.64', className: 'col-span-2' })}
                {field('port', c.port, { placeholder: String(CAMERA_DEFAULT_PORT[draft.kind] || '') })}
              </div>
            )}

            {has('auth') && (
              <div className="grid grid-cols-2 gap-3">
                {field('username', c.username, { placeholder: 'admin' })}
                {field('password', c.password, {
                  type: 'password',
                  placeholder: draft.passwordSet ? c.passwordKept : '',
                })}
              </div>
            )}

            {(has('channel') || has('httpPort')) && (
              <div className="grid grid-cols-2 gap-3">
                {has('channel') && field('channel', c.channel, { placeholder: '1' })}
                {has('httpPort') && field('httpPort', c.httpPort, { placeholder: '80' })}
              </div>
            )}

            {field('frigateCamera', draft.kind === 'frigate' ? c.frigateCamera : c.frigateCameraDetections, {
              placeholder: 'front_door',
            })}

            <div className="flex flex-col gap-1.5">
              <SelectRow
                label={c.motionEntity}
                value={draft.motionEntity}
                onChange={(e) => {
                  const motionEntity = e.target.value;
                  setDraft((d) => ({ ...d, motionEntity }));
                }}
                options={motionOptions}
              />
              <p className="text-sm text-tm">{c.motionHint}</p>
            </div>

            <ToggleRow
              label={c.enabled}
              checked={draft.enabled !== false}
              onChange={(enabled) => setDraft((d) => ({ ...d, enabled }))}
            />

            {(test.url || test.error) && (
              test.url ? (
                <img
                  src={test.url}
                  alt={c.testPreview}
                  className="w-full aspect-video object-contain rounded-xl bg-black"
                />
              ) : (
                <p className="text-sm text-coral-d bg-coral/10 rounded-xl px-3 py-2 break-words" dir="auto">
                  {test.error}
                </p>
              )
            )}

            <div className="flex flex-wrap gap-3">
              <Btn variant="primary" icon={saving ? <Spinner /> : <SaveIcon />} onClick={save} disabled={saving}>
                {t.common.save}
              </Btn>
              <Btn icon={test.running ? <Spinner /> : <CameraIcon />} onClick={runTest} disabled={test.running}>
                {test.running ? c.testing : c.test}
              </Btn>
              <Btn onClick={closeForm} className="ms-auto">{t.common.cancel}</Btn>
            </div>
          </div>
        ) : (
          <>
            {/* ── Camera list ── */}
            {cameras === null ? (
              <div className="flex flex-col gap-2">
                {[0, 1].map((i) => <div key={i} className="skeleton h-[72px] w-full rounded-xl" />)}
              </div>
            ) : loadError && cameras.length === 0 ? (
              <p className="text-base text-coral-d">{c.loadFailed}</p>
            ) : cameras.length === 0 ? (
              <div className="flex flex-col items-center gap-1 py-6 rounded-xl border border-dashed border-bd text-center">
                <CameraIcon className="w-8 h-8 text-tm mb-1" />
                <span className="text-base font-medium text-ts">{c.empty}</span>
                <span className="text-sm text-tm">{c.emptyHint}</span>
              </div>
            ) : (
              <div className="rounded-xl border border-bd bg-s2 divide-y divide-bd overflow-hidden">
                {cameras.map((cam, i) => {
                  const on = cam.enabled !== false;
                  const host = cameraHostLabel(cam);
                  return (
                    <div key={cam.id} className="flex items-center gap-1 ps-3 min-h-[72px]">
                      <span className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 me-2
                                        ${on ? 'bg-acc/15 text-acc' : 'bg-bd text-tm'}`}>
                        <CameraIcon className="w-5 h-5" />
                      </span>
                      <div className="flex-1 min-w-0 py-2">
                        <p className={`text-base font-medium truncate ${on ? 'text-tp' : 'text-tm'}`}>{cam.name}</p>
                        <p className="text-sm text-ts truncate">
                          {c.kinds[cam.kind] || cam.kind}
                          {host && <span dir="ltr">{` · ${host}`}</span>}
                        </p>
                      </div>
                      <ToggleRow
                        label={<span className="sr-only">{c.enabled}</span>}
                        checked={on}
                        onChange={(val) => setEnabled(cam, val)}
                      />
                      <button onClick={() => move(i, -1)} disabled={i === 0} className={iconBtn} aria-label={c.moveUp}>
                        <ArrowIcon up />
                      </button>
                      <button
                        onClick={() => move(i, 1)}
                        disabled={i === cameras.length - 1}
                        className={iconBtn}
                        aria-label={c.moveDown}
                      >
                        <ArrowIcon />
                      </button>
                      <button onClick={() => openForm(cam)} className={iconBtn} aria-label={c.edit}>
                        <PencilIcon />
                      </button>
                      <button
                        onClick={() => remove(cam)}
                        className={`${iconBtn} hover:text-coral-d`}
                        aria-label={c.remove}
                      >
                        <TrashIcon />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap gap-3">
              <Btn variant="primary" icon={<PlusIcon />} onClick={() => openForm()}>{c.add}</Btn>
              <Btn icon={discovering ? <Spinner /> : <SearchIcon />} onClick={discover} disabled={discovering}>
                {discovering ? c.discovering : c.discover}
              </Btn>
            </div>

            {found && (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-ts">{found.length ? c.discoverPick : c.discoverNone}</span>
                {found.length > 0 && (
                  <div className="rounded-xl border border-bd bg-s2 divide-y divide-bd overflow-hidden">
                    {found.map((dev) => (
                      <button
                        key={dev.url || dev.host}
                        onClick={() => pickFound(dev)}
                        className="w-full flex items-center gap-3 min-h-[56px] px-4 text-start
                                   hover:bg-bd/50 active:bg-bd transition-colors duration-[var(--dur-fast)]"
                      >
                        <CameraIcon className="w-5 h-5 text-acc shrink-0" />
                        <span className="flex-1 min-w-0 truncate text-base text-tp" dir="auto">{dev.name || dev.host}</span>
                        <span className="text-sm text-ts shrink-0" dir="ltr">{dev.host}</span>
                        <PlusIcon className="w-4 h-4 text-tm shrink-0" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* ── Detection + display (global settings) ── */}
        <div className="flex flex-col gap-4 border-t border-bd pt-4">
          <span className="text-base font-semibold text-tp">{c.detection}</span>
          <div className="flex flex-col gap-1.5">
            <InputRow
              label={c.frigateUrl}
              placeholder={c.frigateUrlPlaceholder}
              value={settings.frigateUrl || ''}
              dir="ltr"
              onChange={(e) => {
                setSettings({ frigateUrl: e.target.value });
                debouncedSave({ frigateUrl: e.target.value });
              }}
              onKeyboard={openKb('frigateUrl')}
            />
            <p className="text-sm text-tm">{c.frigateHint}</p>
          </div>

          <ToggleRow
            label={c.eventPopup}
            checked={settings.cameraEventPopup !== false}
            onChange={(val) => {
              setSettings({ cameraEventPopup: val });
              updateSettings({ cameraEventPopup: val });
            }}
          />
          {settings.cameraEventPopup !== false && (
            <CheckboxListRow
              label={c.eventTypes}
              values={Array.isArray(settings.cameraEventTypes)
                ? settings.cameraEventTypes
                : CAMERA_EVENT_TYPES.map((o) => o.value)}
              onChange={(types) => {
                setSettings({ cameraEventTypes: types });
                updateSettings({ cameraEventTypes: types });
              }}
              options={CAMERA_EVENT_TYPES.map((o) => ({ value: o.value, label: c[o.labelKey] }))}
            />
          )}

          <SliderRow
            label={c.snapshotSec}
            min={1} max={10}
            value={settings.cameraSnapshotSec ?? 3}
            onChange={(e) => {
              const val = Number(e.target.value);
              setSettings({ cameraSnapshotSec: val });
              debouncedSave({ cameraSnapshotSec: val });
            }}
            unit={` ${c.snapshotUnit}`}
          />

          <div className="flex flex-col">
            <ToggleRow
              label={c.liveVideo}
              checked={settings.cameraLiveVideo === true}
              onChange={(val) => {
                setSettings({ cameraLiveVideo: val });
                updateSettings({ cameraLiveVideo: val });
              }}
            />
            <p className="text-sm text-tm -mt-1">{c.liveVideoHint}</p>
          </div>
        </div>
      </div>

      <OnScreenKeyboard
        visible={kb !== null}
        onInput={(ch) => kbEdit((v) => v + ch)}
        onBackspace={() => kbEdit((v) => v.slice(0, -1))}
        onEnter={() => setKb(null)}
        onClose={() => setKb(null)}
      />
    </Section>
  );
}

// ─── Section: News ───────────────────────────────────────────────────────────

function NewsSection() {
  const { settings, updateSettings } = useSettings();
  const addToast = useStore((s) => s.addToast);
  const [catalog, setCatalog] = useState(null); // null = loading; [{id, name, category}] from backend
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetchApi('/api/news/sources')
      .then((res) => {
        if (cancelled) return;
        setCatalog(Array.isArray(res?.sources) ? res.sources : []);
      })
      .catch(() => {
        if (cancelled) return;
        setCatalog([]);
        setLoadError(true);
      });
    return () => { cancelled = true; };
  }, []);

  // Selected source ids: settings.news_sources (array) is authoritative —
  // the exact config key backend/routes/news.js's resolveSources() reads.
  // Unset/empty means ALL sources on (same default as the backend); the
  // explicit id list is persisted in full, including when all are selected.
  const allIds = (catalog || []).map((s) => s.id);
  const saved = Array.isArray(settings.news_sources) ? settings.news_sources : [];
  const selected = saved.length > 0 ? allIds.filter((id) => saved.includes(id)) : allIds;

  const toggleSource = useCallback((id) => {
    const isOn = selected.includes(id);
    // An empty array means "all on" to the backend, so the last selected
    // source can't be turned off — at least one source must stay selected.
    if (isOn && selected.length === 1) {
      addToast('error', t.settings.newsSourcesEmptyError);
      return;
    }
    const next = isOn ? selected.filter((s) => s !== id) : [...selected, id];
    updateSettings({ news_sources: next });
  }, [selected, updateSettings, addToast]);

  const categoryLabel = (category) =>
    (category && t.news.categories[category]) || t.news.categories.news;

  return (
    <Section title={t.settings.news}>
      <p className="text-sm text-ts mb-3">{t.settings.newsSourcesDesc}</p>
      {catalog === null && (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-14 w-full rounded-xl" />
          ))}
        </div>
      )}
      {catalog !== null && loadError && (
        <p className="text-base text-coral-d">{t.settings.newsSourcesLoadError}</p>
      )}
      {catalog !== null && !loadError && (
        <div className="flex flex-col gap-2">
          {catalog.map((src) => {
            const isOn = selected.includes(src.id);
            return (
              <button
                key={src.id}
                role="checkbox"
                aria-checked={isOn}
                onClick={() => toggleSource(src.id)}
                className={`flex items-center gap-3 min-h-[56px] px-4 rounded-xl border
                            transition-all duration-[var(--dur-fast)] active:scale-95
                            ${isOn
                              ? 'border-acc bg-s2 shadow-card'
                              : 'border-bd bg-s2'}`}
              >
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0
                              transition-colors duration-[var(--dur-fast)]
                              ${isOn ? 'bg-acc' : 'border-2 border-bd'}`}
                >
                  {isOn && (
                    <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5"
                      strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                </span>
                <span className="flex-1 text-start text-base font-medium text-tp">{src.name}</span>
                <span className="text-sm text-ts">{categoryLabel(src.category)}</span>
              </button>
            );
          })}
        </div>
      )}
    </Section>
  );
}

// ─── Section: Family / Chores People ────────────────────────────────────────

const PERSON_COLORS = ['#2a9d7f', '#5b52cc', '#c95454', '#b07c10', '#e06262', '#4a90d9', '#7b61ff', '#d4a017'];

function FamilySection() {
  const [people, setPeople] = useState([]);
  const [newName, setNewName] = useState('');
  const addToast = useStore((s) => s.addToast);
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();

  // Persist to both localStorage (so the Chores tab's sync seed converges)
  // and the backend DB (source of truth for chores).
  const persistLocal = useCallback((updated) => {
    try { localStorage.setItem('chores_people', JSON.stringify(updated)); } catch { /* ignore */ }
  }, []);

  // Initial load: seed from localStorage if present, otherwise read the DB.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const stored = JSON.parse(localStorage.getItem('chores_people') || '[]');
        if (stored.length > 0) {
          const syncParam = encodeURIComponent(JSON.stringify(
            stored.map((p) => ({ id: p.id, name: p.name, color: p.color }))
          ));
          const data = await fetchApi(`/api/tasks/people?sync=${syncParam}`);
          if (!cancelled) setPeople(data.map(({ id, name, color }) => ({ id, name, color })));
        } else {
          const data = await fetchApi('/api/tasks/people');
          if (!cancelled) {
            const mapped = data.map(({ id, name, color }) => ({ id, name, color }));
            setPeople(mapped);
            persistLocal(mapped);
          }
        }
      } catch { /* keep whatever we have */ }
    })();
    return () => { cancelled = true; };
  }, [persistLocal]);

  const addPerson = useCallback(async () => {
    if (!newName.trim()) return;
    const color = PERSON_COLORS[people.length % PERSON_COLORS.length];
    try {
      const created = await fetchApi('/api/tasks/people', {
        method: 'POST',
        body: JSON.stringify({ name: newName.trim(), color }),
      });
      const updated = [...people, { id: created.id, name: created.name, color: created.color }];
      setPeople(updated);
      persistLocal(updated);
      setNewName('');
      addToast('success', `${created.name} נוסף/ה`);
    } catch {
      addToast('error', 'שמירת בן המשפחה נכשלה');
    }
  }, [newName, people, persistLocal, addToast]);

  const removePerson = useCallback(async (id) => {
    const updated = people.filter(p => p.id !== id);
    setPeople(updated);
    persistLocal(updated);
    try {
      await fetchApi(`/api/tasks/people/${id}`, { method: 'DELETE' });
    } catch {
      addToast('error', 'מחיקת בן המשפחה נכשלה');
    }
  }, [people, persistLocal, addToast]);

  return (
    <Section title={t.settings.familyMembers}>
      <p className="text-sm text-ts mb-3">{t.settings.familyMembersDesc}</p>

      {/* Current people list */}
      <div className="flex flex-col gap-2 mb-4">
        {people.map((p) => (
          <div key={p.id} className="flex items-center gap-3 p-2 rounded-xl bg-[var(--s2)]">
            <div
              className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm shrink-0"
              style={{ backgroundColor: p.color }}
            >
              {p.name.charAt(0)}
            </div>
            <span className="flex-1 text-base font-medium text-[var(--tp)]">{p.name}</span>
            <div
              className="w-4 h-4 rounded-full"
              style={{ backgroundColor: p.color }}
              title={p.color}
            />
            <button
              onClick={() => removePerson(p.id)}
              className="min-w-[56px] min-h-[56px] rounded-xl text-[var(--tm)] hover:text-[var(--coral-d)] transition-colors"
              aria-label={t.settings.removeFamilyMember}
            >
              <TrashIcon />
            </button>
          </div>
        ))}
        {people.length === 0 && (
          <p className="text-base text-ts text-center py-3">{t.settings.noFamilyMembers}</p>
        )}
      </div>

      {/* Add new person */}
      <div className="flex gap-2">
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addPerson()}
          placeholder={t.settings.familyNamePlaceholder}
          className="flex-1 min-h-[56px] px-4 rounded-xl bg-[var(--s2)] border border-[var(--bd)] text-[var(--tp)] text-base placeholder:text-[var(--tm)] focus:outline-none focus:border-[var(--acc)]"
          dir="rtl"
        />
        <Btn variant="primary" onClick={addPerson} disabled={!newName.trim()}>
          <PlusIcon className="w-4 h-4" />
          {t.common.add}
        </Btn>
      </div>

      {/* Opt-in: the backend unchecks every chore at 00:00 (routes/tasks.js). */}
      <div className="flex flex-col border-t border-bd mt-4 pt-2">
        <ToggleRow
          label={t.settings.choresResetNightly}
          checked={settings.choresResetNightly === true}
          onChange={(val) => {
            setSettings({ choresResetNightly: val });
            updateSettings({ choresResetNightly: val });
          }}
        />
        <p className="text-sm text-tm">{t.settings.choresResetNightlyDesc}</p>
      </div>
    </Section>
  );
}

// ─── Section: Tasks ──────────────────────────────────────────────────────────

function TasksSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const debouncedSave = useDebouncedSave(updateSettings);

  const col1 = settings.taskCol1 || t.tasks.todo;
  const col2 = settings.taskCol2 || t.tasks.inProgress;
  const col3 = settings.taskCol3 || t.tasks.done;

  return (
    <Section title={t.settings.tasks}>
      <div className="flex flex-col gap-4">
        <p className="text-base font-medium text-ts -mb-1">{t.settings.columnNames}</p>
        <div className="flex gap-3">
          <InputRow
            label="1"
            value={col1}
            onChange={(e) => {
              setSettings({ taskCol1: e.target.value });
              debouncedSave({ taskCol1: e.target.value });
            }}
            className="flex-1"
          />
          <InputRow
            label="2"
            value={col2}
            onChange={(e) => {
              setSettings({ taskCol2: e.target.value });
              debouncedSave({ taskCol2: e.target.value });
            }}
            className="flex-1"
          />
          <InputRow
            label="3"
            value={col3}
            onChange={(e) => {
              setSettings({ taskCol3: e.target.value });
              debouncedSave({ taskCol3: e.target.value });
            }}
            className="flex-1"
          />
        </div>
      </div>
    </Section>
  );
}

// ─── Section: School schedule ────────────────────────────────────────────────

function ArrowIcon({ up = false, className = 'w-4 h-4' }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" className={className}>
      {up ? <polyline points="18 15 12 9 6 15" /> : <polyline points="6 9 12 15 18 9" />}
    </svg>
  );
}

/** Ordered text list with add / remove / reorder — used for both subjects and items */
function EditableList({ list, onChange, placeholder, emptyLabel, removeLabel, reorder = true, datalistId, suggestions }) {
  const [draft, setDraft] = useState('');
  // The kiosk has no physical keyboard, so text inputs must drive the app's
  // own on-screen keyboard (same pattern as Chores/Tasks/Alarms) instead of
  // relying on a native mobile keyboard that never appears on the Pi.
  const [showKeyboard, setShowKeyboard] = useState(false);
  const inputRef = useRef(null);

  const add = () => {
    const v = draft.trim();
    if (!v || list.includes(v)) { setDraft(''); return; }
    onChange([...list, v]);
    setDraft('');
  };
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    [next[i], next[j]] = [next[j], next[i]];
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      {list.map((v, i) => (
        <div key={`${v}-${i}`} className="flex items-center gap-1 ps-4 rounded-xl bg-[var(--s2)] min-h-[56px]">
          <span className="flex-1 text-base text-[var(--tp)] truncate">{v}</span>
          {reorder && (
            <>
              <button
                onClick={() => move(i, -1)}
                disabled={i === 0}
                className="min-w-[56px] min-h-[56px] flex items-center justify-center text-[var(--tm)] hover:text-[var(--tp)] disabled:opacity-30"
                aria-label={t.settings.schoolMoveUp}
              >
                <ArrowIcon up />
              </button>
              <button
                onClick={() => move(i, 1)}
                disabled={i === list.length - 1}
                className="min-w-[56px] min-h-[56px] flex items-center justify-center text-[var(--tm)] hover:text-[var(--tp)] disabled:opacity-30"
                aria-label={t.settings.schoolMoveDown}
              >
                <ArrowIcon />
              </button>
            </>
          )}
          <button
            onClick={() => onChange(list.filter((_, k) => k !== i))}
            className="min-w-[56px] min-h-[56px] flex items-center justify-center text-[var(--tm)] hover:text-[var(--coral-d)] transition-colors"
            aria-label={removeLabel}
          >
            <TrashIcon />
          </button>
        </div>
      ))}
      {list.length === 0 && emptyLabel && (
        <p className="text-sm text-tm text-center py-2">{emptyLabel}</p>
      )}
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          inputMode={IS_PHONE ? undefined : 'none'}
          value={draft}
          list={datalistId}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => !IS_PHONE && setShowKeyboard(true)}
          onClick={() => !IS_PHONE && setShowKeyboard(true)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder={placeholder}
          className="flex-1 min-h-[56px] px-4 rounded-xl bg-[var(--s2)] border border-[var(--bd)] text-[var(--tp)] text-base placeholder:text-[var(--tm)] focus:outline-none focus:border-[var(--acc)]"
          dir="rtl"
        />
        {datalistId && suggestions && (
          <datalist id={datalistId}>
            {suggestions.map((s) => <option key={s} value={s} />)}
          </datalist>
        )}
        <Btn variant="primary" onClick={add} disabled={!draft.trim()}>
          <PlusIcon className="w-4 h-4" />
          {t.common.add}
        </Btn>
      </div>
      <OnScreenKeyboard
        visible={showKeyboard}
        onInput={(char) => setDraft((prev) => prev + char)}
        onBackspace={() => setDraft((prev) => prev.slice(0, -1))}
        onEnter={() => { add(); setShowKeyboard(false); }}
        onClose={() => setShowKeyboard(false)}
      />
    </div>
  );
}

function SchoolSection() {
  const { people, schedule, items, setDaySchedule, setSubjectItems } = useSchool();
  const addToast = useStore((s) => s.addToast);
  const [personId, setPersonId] = useState(null);
  const [day, setDay] = useState(String(new Date().getDay()));
  // Subjects added to the mapping that have no items yet — they'd otherwise
  // vanish, since the backend only stores subjects with a non-empty list.
  const [draftSubjects, setDraftSubjects] = useState([]);

  const activePersonId = personId ?? people[0]?.id ?? null;
  const daySubjects = (schedule[activePersonId]?.[day]) || [];

  const scheduledSubjects = useMemo(() => {
    const set = new Set();
    Object.values(schedule).forEach((days) =>
      Object.values(days).forEach((list) => list.forEach((s) => set.add(s)))
    );
    return [...set];
  }, [schedule]);

  const mappedSubjects = useMemo(() => {
    const set = new Set([...Object.keys(items).filter((s) => items[s]?.length), ...draftSubjects]);
    return [...set];
  }, [items, draftSubjects]);

  const unmappedSuggestions = scheduledSubjects.filter((s) => !mappedSubjects.includes(s));

  const saveDay = async (subjects) => {
    try {
      await setDaySchedule(activePersonId, day, subjects);
    } catch {
      addToast('error', t.settings.schoolSaveFailed);
    }
  };

  const saveItems = async (subject, list) => {
    try {
      await setSubjectItems(subject, list);
    } catch {
      addToast('error', t.settings.schoolSaveFailed);
    }
  };

  const addSubjectMapping = (name) => {
    if (!mappedSubjects.includes(name)) setDraftSubjects((prev) => [...prev, name]);
  };

  const removeSubjectMapping = (subject) => {
    setDraftSubjects((prev) => prev.filter((s) => s !== subject));
    if (items[subject]?.length) saveItems(subject, []);
  };

  const chipClass = (active) =>
    `min-h-[56px] px-4 rounded-xl border text-base font-medium transition-all duration-[var(--dur-fast)] active:scale-95
     ${active ? 'text-white border-transparent' : 'bg-s2 border-bd text-ts'}`;

  return (
    <Section title={t.settings.school}>
      <p className="text-sm text-ts mb-4">{t.settings.schoolDesc}</p>

      {people.length === 0 ? (
        <p className="text-base text-ts text-center py-3">{t.settings.schoolNoPeople}</p>
      ) : (
        <>
          {/* Person chips */}
          <div className="flex flex-wrap gap-2 mb-3">
            {people.map((p) => {
              const active = p.id === activePersonId;
              return (
                <button
                  key={p.id}
                  onClick={() => setPersonId(p.id)}
                  className={chipClass(active)}
                  style={active ? { backgroundColor: p.color } : undefined}
                >
                  {p.name}
                </button>
              );
            })}
          </div>

          {/* Day chips — Israeli week, Sunday first */}
          <div className="flex gap-1 mb-4">
            {t.topBar.days.map((label, i) => {
              const active = String(i) === day;
              return (
                <button
                  key={i}
                  onClick={() => setDay(String(i))}
                  className={`flex-1 min-h-[56px] rounded-xl border text-sm font-medium transition-all duration-[var(--dur-fast)] active:scale-95
                    ${active ? 'bg-acc text-white border-acc' : 'bg-s2 border-bd text-ts'}`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <p className="text-base font-medium text-ts mb-2">{t.settings.schoolSubjects}</p>
          <EditableList
            list={daySubjects}
            onChange={saveDay}
            placeholder={t.settings.schoolSubjectPlaceholder}
            emptyLabel={t.settings.schoolNoSubjects}
            removeLabel={t.settings.schoolRemoveSubject}
            datalistId="school-subject-suggestions"
            suggestions={[...new Set([...scheduledSubjects, ...Object.keys(items)])]}
          />
        </>
      )}

      {/* Subject → items mapping */}
      <div className="mt-6 pt-5 border-t border-bd">
        <p className="text-base font-medium text-ts">{t.settings.schoolItemsTitle}</p>
        <p className="text-sm text-tm mb-3">{t.settings.schoolItemsDesc}</p>

        <div className="flex flex-col gap-4">
          {mappedSubjects.map((subject) => (
            <div key={subject} className="rounded-xl border border-bd p-3">
              <div className="flex items-center gap-2 mb-2">
                <span className="flex-1 text-base font-semibold text-tp truncate">{subject}</span>
                <button
                  onClick={() => removeSubjectMapping(subject)}
                  className="min-w-[56px] min-h-[56px] flex items-center justify-center text-[var(--tm)] hover:text-[var(--coral-d)] transition-colors"
                  aria-label={t.settings.schoolRemoveSubject}
                >
                  <TrashIcon />
                </button>
              </div>
              <EditableList
                list={items[subject] || []}
                onChange={(list) => saveItems(subject, list)}
                placeholder={t.settings.schoolItemPlaceholder}
                emptyLabel={t.settings.schoolNoItems}
                removeLabel={t.settings.schoolRemoveItem}
                reorder={false}
              />
            </div>
          ))}
          {mappedSubjects.length === 0 && (
            <p className="text-sm text-tm text-center py-2">{t.settings.schoolNoMappings}</p>
          )}
        </div>

        <div className="mt-3">
          <EditableList
            list={[]}
            onChange={(list) => list[0] && addSubjectMapping(list[0])}
            placeholder={t.settings.schoolNewSubjectPlaceholder}
            emptyLabel=""
            removeLabel=""
            datalistId="school-unmapped-suggestions"
            suggestions={unmappedSuggestions}
          />
        </div>
      </div>
    </Section>
  );
}

// ─── Section: Alarms ─────────────────────────────────────────────────────────

// The base a snooze is worth. Each further press of נודניק on a ringing alarm
// buys another multiple of it, so these stay small — 20 as a base is already
// an hour by the third press, where the backend caps it.
const SNOOZE_OPTIONS = [
  { value: '5',  label: '5 דקות' },
  { value: '10', label: '10 דקות' },
  { value: '15', label: '15 דקות' },
  { value: '20', label: '20 דקות' },
];

function AlarmsSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const snooze = settings.snoozeMinutes ?? 10;

  return (
    <Section title={t.settings.alarms}>
      <div className="flex flex-col gap-2">
        <SelectRow
          label={t.settings.snoozeMinutes}
          value={String(snooze)}
          onChange={(e) => {
            const val = Number(e.target.value);
            setSettings({ snoozeMinutes: val });
            updateSettings({ snoozeMinutes: val });
          }}
          options={SNOOZE_OPTIONS}
        />
        <p className="text-sm text-tm">
          {t.settings.snoozeMinutesHint
            .replace('{min}', String(snooze))
            .replace('{min2}', String(Math.min(60, snooze * 2)))}
        </p>
      </div>
    </Section>
  );
}

// ─── Section: Display ────────────────────────────────────────────────────────

// Discrete steps rather than a free slider — the phrase pool is finite, so
// only a handful of intervals are meaningfully different.
const PHRASE_INTERVAL_OPTIONS = [
  { value: '1',    label: 'דקה' },
  { value: '5',    label: '5 דקות' },
  { value: '10',   label: '10 דקות' },
  { value: '30',   label: 'חצי שעה' },
  { value: '60',   label: 'שעה' },
  { value: '180',  label: '3 שעות' },
  { value: '720',  label: '12 שעות' },
  { value: '1440', label: 'פעם ביום' },
];

// Photo-frame slide intervals. Matched to how a photo frame is actually used:
// a few seconds while someone is watching it, minutes when it is wallpaper.
// Seconds between slides. The floor is imported rather than repeated:
// Screensaver clamps anything lower, so a second copy here could drift and
// offer a value the slideshow quietly ignores. The ceiling keeps the old
// dropdown's longest choice (5 minutes), and the step keeps the slider to 60
// positions so it stays draggable on the touch frame.
const PHOTO_INTERVAL_MIN = MIN_SLIDE_SECONDS;
const PHOTO_INTERVAL_MAX = 300;
const PHOTO_INTERVAL_STEP = 5;

function DisplaySection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings, setThemeMode } = useStore();

  const debouncedSave = useDebouncedSave(updateSettings);

  // Physical panel modes, straight from xrandr (empty off the Pi's X11 session).
  const [display, setDisplay] = useState({ modes: [], current: null });
  useEffect(() => {
    fetchApi('/api/system/display').then((d) => setDisplay({ modes: d?.modes || [], current: d?.current })).catch(() => {});
  }, []);
  const applyDisplay = (orientation, resolution) =>
    fetch('/api/system/display', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orientation: orientation || 'landscape', resolution: resolution || 'auto' }),
    }).catch(() => {});

  // The cameras screensaver needs something to show, so it is offered only once
  // a camera exists. Prefer the store's list (kept fresh over the socket) and
  // fetch our own only if that slice isn't there.
  const storeCameras = useStore((s) => s.cameras);
  const [ownCameras, setOwnCameras] = useState([]);
  useEffect(() => {
    if (storeCameras !== undefined) return;
    fetchApi('/api/cameras').then((d) => setOwnCameras(d?.cameras || [])).catch(() => {});
  }, [storeCameras]);
  const cameraList = storeCameras ?? ownCameras;
  const hasCameras = (Array.isArray(cameraList) ? cameraList : cameraList?.cameras || []).length > 0;

  const idleMin = settings.idleTimeout || 5;
  const screensaver = settings.screensaverStyle || 'clock';
  const phraseIntervalMin = settings.phraseIntervalMin ?? 10;

  const photoSource = settings.photoSource || 'local';

  // How many photos the current source actually yields — the one number that
  // tells the user whether the frame will show anything at all.
  const [photoCount, setPhotoCount] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [folderOpen, setFolderOpen] = useState(false);
  const [smbOpen, setSmbOpen] = useState(false);
  const [immichAlbums, setImmichAlbums] = useState(null);
  const [immichPeople, setImmichPeople] = useState(null);
  const [immichPersonDraft, setImmichPersonDraft] = useState('');
  const [testingImmich, setTestingImmich] = useState(false);
  const [touchDevices, setTouchDevices] = useState([]);
  const [applyingTouch, setApplyingTouch] = useState(false);
  const addToast = useStore((s) => s.addToast);

  // The slider only writes after you stop moving it, with nothing on screen to say
  // so; a confirmation shows what was actually saved, or that it was not.
  const saveInterval = useCallback(
    async (patch) => {
      const ok = await updateSettings(patch);
      addToast(
        ok ? 'success' : 'error',
        ok ? t.settings.photoIntervalSaved.replace('{n}', String(patch.photoIntervalSec)) : t.settings.photoIntervalSaveFailed
      );
    },
    [updateSettings, addToast]
  );
  const debouncedIntervalSave = useDebouncedSave(saveInterval);

  useEffect(() => {
    if (screensaver !== 'slideshow') return undefined;
    let cancelled = false;
    fetchApi('/api/photoframe/list')
      .then((d) => {
        if (!cancelled) setPhotoCount(Array.isArray(d?.photos) ? d.photos.length : 0);
      })
      .catch(() => {
        if (!cancelled) setPhotoCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, [screensaver, photoSource, settings.photoSubdir, settings.immichAlbumId, settings.immichPersonIds, reloadKey]);

  // Album list for the dropdown. Refetched whenever the key changes, since a
  // wrong key is the usual reason the list is empty.
  useEffect(() => {
    if (screensaver !== 'slideshow' || photoSource !== 'immich') return undefined;
    let cancelled = false;
    fetchApi('/api/photoframe/albums')
      .then((d) => {
        if (!cancelled) setImmichAlbums(d?.albums || []);
      })
      .catch(() => {
        if (!cancelled) setImmichAlbums([]);
      });
    return () => {
      cancelled = true;
    };
  }, [screensaver, photoSource, settings.immichUrl, settings.immichApiKeySet, reloadKey]);

  useEffect(() => {
    if (screensaver !== 'slideshow' || photoSource !== 'immich') return undefined;
    let cancelled = false;
    fetchApi('/api/photoframe/people')
      .then((d) => {
        if (!cancelled) setImmichPeople(d?.people || []);
      })
      .catch(() => {
        if (!cancelled) setImmichPeople([]);
      });
    return () => {
      cancelled = true;
    };
  }, [screensaver, photoSource, settings.immichUrl, settings.immichApiKeySet, reloadKey]);

  const handleImmichTest = useCallback(async () => {
    setTestingImmich(true);
    try {
      const patch = { photoSource: 'immich', immichUrl: settings.immichUrl || '' };
      if (settings.immichApiKey) patch.immichApiKey = settings.immichApiKey;
      if (settings.immichAlbumId !== undefined) patch.immichAlbumId = settings.immichAlbumId;
      patch.immichPersonIds = Array.isArray(settings.immichPersonIds) ? settings.immichPersonIds : [];
      const saved = await updateSettings(patch);
      if (!saved) throw new Error('save-failed');

      const data = await fetchApi('/api/photoframe/list');
      if (data?.error) throw new Error(data.error);
      setPhotoCount(Array.isArray(data?.photos) ? data.photos.length : 0);
      setReloadKey((k) => k + 1);
      addToast('success', t.photoFrame.immichOk);
    } catch {
      addToast('error', t.photoFrame.immichFailed);
    } finally {
      setTestingImmich(false);
    }
  }, [settings.immichUrl, settings.immichApiKey, settings.immichAlbumId, settings.immichPersonIds, updateSettings, addToast]);

  const addImmichPersonId = useCallback(() => {
    const id = immichPersonIdFromText(immichPersonDraft);
    if (!id) return;
    const ids = Array.isArray(settings.immichPersonIds) ? settings.immichPersonIds : [];
    if (ids.includes(id)) return setImmichPersonDraft('');
    const next = [...ids, id];
    setSettings({ immichPersonIds: next });
    updateSettings({ immichPersonIds: next });
    setImmichPersonDraft('');
  }, [immichPersonDraft, settings.immichPersonIds, setSettings, updateSettings]);

  const loadTouchDevices = useCallback(() => {
    fetchApi('/api/system/touch/devices')
      .then((d) => {
        const devices = d?.devices || [];
        setTouchDevices(devices);
        if (!settings.touchDeviceId && devices[0]?.id) setSettings({ touchDeviceId: devices[0].id });
      })
      .catch(() => setTouchDevices([]));
  }, [settings.touchDeviceId, setSettings]);

  useEffect(() => {
    loadTouchDevices();
  }, [loadTouchDevices]);

  const applyTouchCalibration = useCallback(async () => {
    const deviceId = settings.touchDeviceId || touchDevices[0]?.id || '';
    if (!deviceId) return addToast('error', t.settings.touchNoDevice);
    const patch = {
      touchCalibrationEnabled: true,
      touchDeviceId: deviceId,
      touchCalLeft: Number(settings.touchCalLeft) || 0,
      touchCalRight: Number(settings.touchCalRight) || 0,
      touchCalTop: Number(settings.touchCalTop) || 0,
      touchCalBottom: Number(settings.touchCalBottom) || 0,
      touchFlipX: settings.touchFlipX === true,
      touchFlipY: settings.touchFlipY === true,
    };

    setApplyingTouch(true);
    try {
      await updateSettings(patch);
      await fetchApi('/api/system/touch/calibrate', {
        method: 'POST',
        body: JSON.stringify({ deviceId, ...patch }),
      });
      setSettings(patch);
      addToast('success', t.settings.touchApplied);
    } catch {
      addToast('error', t.settings.touchFailed);
    } finally {
      setApplyingTouch(false);
    }
  }, [settings, touchDevices, updateSettings, setSettings, addToast]);

  const resetTouchCalibration = useCallback(async () => {
    const deviceId = settings.touchDeviceId || touchDevices[0]?.id || '';
    const patch = {
      touchCalibrationEnabled: false,
      touchCalLeft: 0,
      touchCalRight: 0,
      touchCalTop: 0,
      touchCalBottom: 0,
      touchFlipX: false,
      touchFlipY: false,
    };
    setApplyingTouch(true);
    try {
      setSettings(patch);
      await updateSettings(patch);
      if (deviceId) {
        await fetchApi('/api/system/touch/calibrate', {
          method: 'POST',
          body: JSON.stringify({ deviceId, left: 0, right: 0, top: 0, bottom: 0, flipX: false, flipY: false }),
        });
      }
      addToast('success', t.settings.touchApplied);
    } catch {
      addToast('error', t.settings.touchFailed);
    } finally {
      setApplyingTouch(false);
    }
  }, [settings.touchDeviceId, touchDevices, setSettings, updateSettings, addToast]);

  return (
    <Section title={t.settings.display}>
      <div className="flex flex-col gap-5">
        <SliderRow
          label={t.settings.idleTimeout}
          min={1} max={30}
          value={idleMin}
          onChange={(e) => {
            const val = Number(e.target.value);
            setSettings({ idleTimeout: val });
            updateSettings({ idleTimeout: val });
          }}
          unit={` ${t.settings.idleTimeoutMin}`}
        />
        <SelectRow
          label={t.settings.screensaverStyle}
          value={screensaver}
          onChange={(e) => {
            setSettings({ screensaverStyle: e.target.value });
            updateSettings({ screensaverStyle: e.target.value });
          }}
          options={[
            { value: 'clock',     label: t.settings.screensaverClock },
            { value: 'slideshow', label: t.settings.screensaverSlideshow },
            // Still listed when already chosen, so the select never shows blank.
            ...(hasCameras || screensaver === 'cameras'
              ? [{ value: 'cameras', label: t.camerasSettings.screensaverCameras }]
              : []),
          ]}
        />

        {/* Photo frame — only relevant once the slideshow is the screensaver */}
        {screensaver === 'slideshow' && (
          <div className="flex flex-col gap-4 ps-3 border-s-2 border-bd">
            <div className="flex flex-col gap-1">
              <span className="text-base font-medium text-ts">{t.settings.photoFrame}</span>
              <p className="text-sm text-tm">
                {photoCount == null
                  ? '…'
                  : photoCount === 0
                    ? t.settings.photoCountEmpty
                    : photoCount === 1
                      ? t.settings.photoCountOne
                      : t.settings.photoCount.replace('{n}', String(photoCount))}
              </p>
              <p className="text-sm text-tm">{t.settings.photoHint}</p>
            </div>

            <SliderRow
              label={t.settings.photoInterval}
              min={PHOTO_INTERVAL_MIN}
              max={PHOTO_INTERVAL_MAX}
              step={PHOTO_INTERVAL_STEP}
              value={settings.photoIntervalSec ?? 15}
              onChange={(e) => {
                const val = Number(e.target.value);
                // Local state immediately so the number tracks the thumb;
                // the write is debounced because a single drag crosses
                // dozens of steps and would otherwise be dozens of PUTs.
                setSettings({ photoIntervalSec: val });
                debouncedIntervalSave({ photoIntervalSec: val });
              }}
              unit={` ${t.settings.photoIntervalUnit}`}
            />

            <SelectRow
              label={t.settings.photoFit}
              value={settings.photoFit || 'contain'}
              onChange={(e) => {
                setSettings({ photoFit: e.target.value });
                updateSettings({ photoFit: e.target.value });
              }}
              options={[
                { value: 'contain', label: t.settings.photoFitContain },
                { value: 'cover',   label: t.settings.photoFitCover },
              ]}
            />

            <SelectRow
              label={t.settings.photoTransition}
              value={settings.photoTransition || 'fade'}
              onChange={async (e) => {
                const photoTransition = e.target.value;
                setSettings({ photoTransition });
                const ok = await updateSettings({ photoTransition });
                addToast(ok ? 'success' : 'error', ok ? t.settings.photoTransitionSaved : t.settings.photoTransitionSaveFailed);
              }}
              options={[
                { value: 'fade',   label: t.settings.photoTransitionFade },
                { value: 'slide',  label: t.settings.photoTransitionSlide },
                { value: 'zoom',   label: t.settings.photoTransitionZoom },
                { value: 'quick',  label: t.settings.photoTransitionQuick },
                { value: 'random', label: t.settings.photoTransitionRandom },
              ]}
            />

            <SelectRow
              label={t.photoFrame.source}
              value={photoSource}
              onChange={(e) => {
                setSettings({ photoSource: e.target.value });
                updateSettings({ photoSource: e.target.value });
              }}
              options={[
                { value: 'local',  label: t.photoFrame.sourceLocal },
                { value: 'smb',    label: t.photoFrame.sourceSmb },
                { value: 'immich', label: t.photoFrame.sourceImmich },
              ]}
            />

            {/* A mounted share is just a folder under the photo directory, so
                local and SMB share one picker — SMB only adds the mount step. */}
            {photoSource !== 'immich' && (
              <div className="flex flex-col gap-2">
                {photoSource === 'smb' && (
                  <Btn icon={<ShareIcon />} onClick={() => setSmbOpen(true)}>
                    {t.photoFrame.smbTitle}
                  </Btn>
                )}
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="text-sm font-medium text-ts">{t.photoFrame.folder}</span>
                    <p className="text-base text-tp truncate" dir="auto">
                      {settings.photoSubdir || t.photoFrame.folderRoot}
                    </p>
                  </div>
                  <Btn onClick={() => setFolderOpen(true)}>{t.photoFrame.browse}</Btn>
                </div>
              </div>
            )}

            {photoSource === 'immich' && (
              <div className="flex flex-col gap-4">
                <InputRow
                  label={t.photoFrame.immichUrl}
                  placeholder={t.photoFrame.immichUrlPlaceholder}
                  value={settings.immichUrl || ''}
                  onChange={(e) => {
                    setSettings({ immichUrl: e.target.value });
                    debouncedSave({ immichUrl: e.target.value });
                  }}
                />
                <InputRow
                  label={t.photoFrame.immichApiKey}
                  type="password"
                  // The server never sends the key back, so an untouched field
                  // stays empty and an empty save means "keep what you have".
                  placeholder={settings.immichApiKeySet ? '••••••••' : ''}
                  value={settings.immichApiKey || ''}
                  onChange={(e) => {
                    setSettings({ immichApiKey: e.target.value });
                    debouncedSave({ immichApiKey: e.target.value });
                  }}
                />
                <SelectRow
                  label={t.photoFrame.immichAlbum}
                  value={settings.immichAlbumId || ''}
                  onChange={(e) => {
                    setSettings({ immichAlbumId: e.target.value });
                    updateSettings({ immichAlbumId: e.target.value });
                  }}
                  options={[
                    { value: '',          label: t.photoFrame.immichAlbumRandom },
                    { value: 'favorites', label: t.photoFrame.immichAlbumFavorites },
                    ...(immichAlbums || []).map((a) => ({
                      value: a.id,
                      label: `${a.name} (${a.count})`,
                    })),
                  ]}
                />
                <CheckboxListRow
                  label={t.photoFrame.immichPeople}
                  values={Array.isArray(settings.immichPersonIds) ? settings.immichPersonIds : []}
                  onChange={(ids) => {
                    setSettings({ immichPersonIds: ids });
                    updateSettings({ immichPersonIds: ids });
                  }}
                  options={[
                    ...(immichPeople || []).map((p) => ({
                      value: p.id,
                      label: p.count ? `${p.name} (${p.count})` : p.name,
                    })),
                    ...(Array.isArray(settings.immichPersonIds) ? settings.immichPersonIds : [])
                      .filter((id) => !(immichPeople || []).some((p) => p.id === id))
                      .map((id) => ({ value: id, label: id })),
                  ]}
                  emptyLabel={t.photoFrame.immichPeopleAll}
                />
                <div className="flex items-end gap-2">
                  <InputRow
                    className="flex-1"
                    label={t.photoFrame.immichPersonUrl}
                    placeholder={t.photoFrame.immichPersonUrlPlaceholder}
                    value={immichPersonDraft}
                    onChange={(e) => setImmichPersonDraft(e.target.value)}
                  />
                  <Btn onClick={addImmichPersonId} disabled={!immichPersonIdFromText(immichPersonDraft)}>
                    {t.photoFrame.immichPersonAdd}
                  </Btn>
                </div>
                <Btn icon={testingImmich ? <Spinner /> : <LinkIcon />} onClick={handleImmichTest} disabled={testingImmich}>
                  {t.photoFrame.immichTest}
                </Btn>
              </div>
            )}

            <FolderPickerPopup
              visible={folderOpen}
              value={settings.photoSubdir || ''}
              onClose={() => setFolderOpen(false)}
              onSelect={(folder) => {
                setSettings({ photoSubdir: folder });
                updateSettings({ photoSubdir: folder });
              }}
            />
            <SmbSetupPopup
              visible={smbOpen}
              onClose={() => setSmbOpen(false)}
              onMounted={() => setReloadKey((k) => k + 1)}
            />
          </div>
        )}

        <div className="flex flex-col">
          <ToggleRow
            label={t.settings.screensaverShowNews}
            checked={settings.screensaverShowNews !== false}
            onChange={(val) => {
              setSettings({ screensaverShowNews: val });
              updateSettings({ screensaverShowNews: val });
            }}
          />
          <p className="text-sm text-tm -mt-1">{t.settings.screensaverShowNewsHint}</p>
        </div>

        <SelectRow
          label={t.settings.phraseInterval}
          value={String(phraseIntervalMin)}
          onChange={(e) => {
            const val = Number(e.target.value);
            setSettings({ phraseIntervalMin: val });
            updateSettings({ phraseIntervalMin: val });
          }}
          options={PHRASE_INTERVAL_OPTIONS}
        />

        <div className="flex flex-col gap-3 border-t border-bd pt-4">
          <ToggleRow
            label={t.settings.hideCursor}
            checked={settings.hideCursor !== false}
            onChange={(val) => {
              setSettings({ hideCursor: val });
              updateSettings({ hideCursor: val });
            }}
          />
          <p className="text-sm text-tm -mt-2">{t.settings.hideCursorHint}</p>
        </div>

        <div className="flex flex-col gap-4 border-t border-bd pt-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <span className="text-base font-medium text-tp">{t.settings.touchCalibration}</span>
              <p className="text-sm text-tm">{t.settings.touchCalibrationHint}</p>
            </div>
            <Btn icon={<RefreshIcon />} onClick={loadTouchDevices}>
              {t.settings.touchDetect}
            </Btn>
          </div>

          <SelectRow
            label={t.settings.touchDevice}
            value={settings.touchDeviceId || touchDevices[0]?.id || ''}
            onChange={(e) => {
              setSettings({ touchDeviceId: e.target.value });
              updateSettings({ touchDeviceId: e.target.value });
            }}
            options={
              touchDevices.length
                ? touchDevices.map((d) => ({ value: d.id, label: `${d.name} (#${d.id})` }))
                : [{ value: '', label: t.settings.touchNoDevice }]
            }
          />

          <div className="grid grid-cols-2 gap-4">
            {[
              ['touchCalLeft', t.settings.touchLeft],
              ['touchCalRight', t.settings.touchRight],
              ['touchCalTop', t.settings.touchTop],
              ['touchCalBottom', t.settings.touchBottom],
            ].map(([key, label]) => (
              <SliderRow
                key={key}
                label={label}
                min={0}
                max={30}
                value={Number(settings[key]) || 0}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setSettings({ [key]: val });
                  updateSettings({ [key]: val });
                }}
                unit="%"
              />
            ))}
          </div>

          <div className="flex flex-col divide-y divide-bd">
            <ToggleRow
              label={t.settings.touchFlipX}
              checked={settings.touchFlipX === true}
              onChange={(val) => {
                setSettings({ touchFlipX: val });
                updateSettings({ touchFlipX: val });
              }}
            />
            <ToggleRow
              label={t.settings.touchFlipY}
              checked={settings.touchFlipY === true}
              onChange={(val) => {
                setSettings({ touchFlipY: val });
                updateSettings({ touchFlipY: val });
              }}
            />
          </div>

          <div className="flex gap-3">
            <Btn icon={applyingTouch ? <Spinner /> : <LinkIcon />} onClick={applyTouchCalibration} disabled={applyingTouch}>
              {t.settings.touchApply}
            </Btn>
            <Btn onClick={resetTouchCalibration}>{t.settings.touchReset}</Btn>
          </div>
        </div>

        <div className="flex flex-col divide-y divide-bd">
          {/* Temperature unit toggle — segmented control */}
          <div className="flex items-center justify-between py-2.5">
            <span className="text-base text-tp">{t.settings.temperatureUnit}</span>
            <div className="flex items-center gap-1 bg-s2 border border-bd rounded-xl p-1">
              {['celsius', 'fahrenheit'].map((unit) => (
                <button
                  key={unit}
                  onClick={() => {
                    setSettings({ temperatureUnit: unit });
                    updateSettings({ temperatureUnit: unit });
                  }}
                  className={`px-4 min-h-[56px] rounded-full text-lg font-semibold transition-all
                               duration-[var(--dur-fast)]
                               ${settings.temperatureUnit === unit
                                 ? 'bg-acc text-white shadow-card'
                                 : 'text-ts hover:text-tp'}`}
                >
                  {unit === 'celsius' ? t.weather.celsius : t.weather.fahrenheit}
                </button>
              ))}
            </div>
          </div>

          {/* Weather source toggle — segmented control */}
          <div className="flex items-center justify-between py-2.5">
            <span className="text-base text-tp">{t.settings.weatherSource}</span>
            <div className="flex items-center gap-1 bg-s2 border border-bd rounded-xl p-1">
              {[
                { value: 'openmeteo', label: t.settings.weatherOpenMeteo },
                { value: 'ims', label: t.settings.weatherIMS },
              ].map((src) => (
                <button
                  key={src.value}
                  onClick={() => {
                    setSettings({ weatherSource: src.value });
                    updateSettings({ weatherSource: src.value });
                  }}
                  className={`px-4 min-h-[56px] rounded-full text-lg font-semibold transition-all
                               duration-[var(--dur-fast)]
                               ${(settings.weatherSource || 'openmeteo') === src.value
                                 ? 'bg-acc text-white shadow-card'
                                 : 'text-ts hover:text-tp'}`}
                >
                  {src.label}
                </button>
              ))}
            </div>
          </div>

          <ToggleRow
            label={t.settings.showWeekend}
            checked={settings.showWeekend !== false}
            onChange={(val) => {
              setSettings({ showWeekend: val });
              updateSettings({ showWeekend: val });
            }}
          />
          {display.modes.length > 0 && (
            <SelectRow
              label={`${t.settings.resolution}${display.current ? ` (${display.current})` : ''}`}
              value={settings.resolution || 'auto'}
              onChange={(e) => {
                const resolution = e.target.value;
                setSettings({ resolution });
                updateSettings({ resolution });
                applyDisplay(settings.orientation, resolution);
              }}
              options={[{ value: 'auto', label: t.settings.resolutionAuto }, ...display.modes.map((m) => ({ value: m, label: m }))]}
            />
          )}
          <SliderRow
            label={t.settings.uiZoom}
            min={50} max={150} step={5}
            value={settings.uiZoom || 100}
            onChange={(e) => {
              const uiZoom = Number(e.target.value);
              setSettings({ uiZoom });
              debouncedSave({ uiZoom });
            }}
            unit="%"
          />
          <div className="flex items-center justify-between py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-base text-tp">{t.settings.orientation}</span>
              <span className="text-sm text-ts">{t.settings.orientationHint}</span>
            </div>
            <div className="flex items-center gap-1 bg-s2 border border-bd rounded-xl p-1">
              {[
                { value: 'landscape', label: t.settings.orientationLandscape },
                { value: 'portrait-left', label: t.settings.orientationPortraitLeft },
                { value: 'portrait-right', label: t.settings.orientationPortraitRight },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setSettings({ orientation: opt.value });
                    updateSettings({ orientation: opt.value });
                    applyDisplay(opt.value, settings.resolution);
                  }}
                  className={`px-4 min-h-[56px] rounded-xl text-lg font-semibold transition-all
                               duration-[var(--dur-fast)] active:scale-95
                               ${(settings.orientation || 'landscape') === opt.value
                                 ? 'bg-acc text-white shadow-card'
                                 : 'text-ts hover:text-tp'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-between py-2.5">
            <div className="flex flex-col gap-0.5">
              <span className="text-base text-tp">{t.settings.themeCycle}</span>
              <span className="text-sm text-ts">{t.settings.themeAutoHint}</span>
            </div>
            <div className="flex items-center gap-1 bg-s2 border border-bd rounded-xl p-1">
              {[
                { value: 'auto', label: t.settings.themeAuto },
                { value: 'light', label: t.settings.lightMode },
                { value: 'dark', label: t.settings.darkMode },
              ].map((opt) => (
                <button
                  key={opt.value}
                  onClick={() => {
                    setThemeMode(opt.value);
                    updateSettings({ themeMode: opt.value });
                  }}
                  className={`px-4 min-h-[56px] rounded-xl text-lg font-semibold transition-all
                               duration-[var(--dur-fast)] active:scale-95
                               ${(settings.themeMode || 'auto') === opt.value
                                 ? 'bg-acc text-white shadow-card'
                                 : 'text-ts hover:text-tp'}`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ─── Section: System ─────────────────────────────────────────────────────────

// Poll the health endpoint until the backend responds again (used after an
// update, where PM2 restarts the process and may drop the HTTP connection).
const HEALTH_POLL_INTERVAL = 3_000;
const HEALTH_POLL_MAX_ATTEMPTS = 60; // up to ~3 minutes

function waitForBackend() {
  return new Promise((resolve) => {
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      try {
        await fetchApi('/api/system/health');
        resolve(true);
      } catch {
        if (attempts >= HEALTH_POLL_MAX_ATTEMPTS) {
          resolve(false);
        } else {
          setTimeout(poll, HEALTH_POLL_INTERVAL);
        }
      }
    };
    // First poll immediately — the backend may never have gone down
    poll();
  });
}

/**
 * Wait for the backend to come back as a *different* process after an update.
 *
 * Polling health alone races the restart: the backend answers the update
 * request ~500ms before it actually execs `pm2 restart`, so an immediate health
 * poll succeeds against the old process and makes a pending restart look like a
 * failed one. The commit the backend booted from is the unambiguous signal, so
 * poll that until it changes.
 *
 * Resolves 'restarted' | 'timeout'.
 */
function waitForRestart(previousCommit) {
  return new Promise((resolve) => {
    let attempts = 0;
    const poll = async () => {
      attempts += 1;
      try {
        const ver = await fetchApi('/api/system/version');
        // No commit reported (git unavailable) — can't verify, don't cry wolf.
        if (!ver?.commit) return resolve('restarted');
        if (ver.commit !== previousCommit) return resolve('restarted');
      } catch {
        // Down mid-restart — expected, keep waiting.
      }
      if (attempts >= HEALTH_POLL_MAX_ATTEMPTS) return resolve('timeout');
      setTimeout(poll, HEALTH_POLL_INTERVAL);
    };
    // Give the backend's 500ms restart timer a chance to fire first.
    setTimeout(poll, 1500);
  });
}

// Ordered install stages. A determinate "step N of 4" with a named stage beats
// an indefinite spinner for a multi-minute operation — the user can see it is
// progressing and roughly how much is left.
const UPDATE_STAGE_ORDER = ['pull', 'backend-deps', 'frontend-deps', 'build', 'restart'];

const UPDATE_STAGE_LABEL = {
  'pull': t.settings.updateStagePull,
  'backend-deps': t.settings.updateStageBackendDeps,
  'frontend-deps': t.settings.updateStageFrontendDeps,
  'build': t.settings.updateStageBuild,
  'restart': t.settings.updateStageRestart,
  'rollback': t.settings.updateStageRollback,
};

/**
 * Live install progress. Rollback is deliberately styled as a warning rather
 * than an error: the update failed, but the mirror is recovering itself.
 */
function UpdateProgress({ stage }) {
  if (!stage) return null;

  const isRollback = stage.stage === 'rollback';
  const label = UPDATE_STAGE_LABEL[stage.stage] || t.settings.updatingSystem;
  const index = UPDATE_STAGE_ORDER.indexOf(stage.stage);
  const step = index >= 0 ? index + 1 : null;
  const pct = isRollback || step == null ? 100 : (step / UPDATE_STAGE_ORDER.length) * 100;

  return (
    <div className="flex flex-col gap-2 mt-3" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-3">
        <span className={`text-sm font-medium ${isRollback ? 'text-gold-d' : 'text-tp'}`}>
          {label}
        </span>
        {step != null && !isRollback && (
          <span className="text-xs text-tm font-mono shrink-0">
            {step}/{UPDATE_STAGE_ORDER.length}
          </span>
        )}
      </div>
      <div className="h-1.5 rounded-full bg-bd overflow-hidden">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ease-[var(--ease)]
                      ${isRollback ? 'bg-gold-d' : 'bg-acc'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function SystemSection() {
  const addToast = useStore((s) => s.addToast);
  const showConfirm = useStore((s) => s.showConfirm);
  const [version, setVersion] = useState('...');
  const [lastBackup, setLastBackup] = useState(null);
  const [checking, setChecking] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [restoringBackup, setRestoringBackup] = useState(false);
  const restoreInputRef = useRef(null);
  const [updateInfo, setUpdateInfo] = useState(null);
  const [updating, setUpdating] = useState(false);
  // Live stage reported by the backend over Socket.io during an install, so a
  // multi-minute update isn't a blank spinner.
  const [updateStage, setUpdateStage] = useState(null);
  // Ref guard so double-clicks can't start a second install while a confirm
  // dialog or an in-flight update is active
  const updatingRef = useRef(false);

  // Fetch version + last known update status on mount. The status is read from
  // the server's cache rather than re-running a git fetch, so a nightly check
  // that fired while Settings was closed still surfaces here.
  useEffect(() => {
    let cancelled = false;

    fetchApi('/api/system/version')
      .then((data) => {
        if (cancelled || !data?.version) return;
        // package.json's version is hand-bumped and has been "1.0.0" since the
        // first commit, so on its own this line never changes and an update
        // that worked looks like it did nothing. The booted commit is the part
        // that actually moves, so show it alongside.
        setVersion(
          data.commit ? `${data.version} · ${data.commit.slice(0, 7)}` : data.version
        );
      })
      .catch(() => {});

    fetchApi('/api/system/update-status')
      .then((data) => {
        if (!cancelled && data?.updateAvailable) setUpdateInfo(data);
      })
      .catch(() => {});

    return () => { cancelled = true; };
  }, []);

  const runCheckUpdate = useCallback(async () => {
    const data = await fetchApi('/api/system/check-update');
    setUpdateInfo(data?.updateAvailable ? data : null);
    return data;
  }, []);

  // Backend events: nightly check results and live install progress. The
  // nightly check only notifies — installing stays a deliberate user action.
  useEffect(() => {
    const sock = getSocket();

    const onAvailable = (data) => setUpdateInfo(data);
    const onProgress = (payload) => setUpdateStage(payload);

    sock.on('system:update-available', onAvailable);
    sock.on('system:update-progress', onProgress);
    return () => {
      sock.off('system:update-available', onAvailable);
      sock.off('system:update-progress', onProgress);
    };
  }, []);

  const handleCheckUpdates = useCallback(async () => {
    if (updatingRef.current) return;
    setChecking(true);
    try {
      const data = await runCheckUpdate();
      if (data?.updateAvailable) {
        addToast('info', t.settings.updateAvailable);
      } else if (data?.error) {
        addToast('error', t.settings.updateCheckFailed);
      } else {
        addToast('success', t.settings.upToDate);
      }
    } catch {
      addToast('error', t.settings.updateCheckFailed);
    } finally {
      setChecking(false);
    }
  }, [addToast, runCheckUpdate]);

  const handleInstallUpdate = useCallback(() => {
    if (updatingRef.current) return;
    showConfirm({
      title: t.settings.installUpdateTitle,
      message: t.settings.installUpdateConfirm,
      onConfirm: async () => {
        if (updatingRef.current) return;
        updatingRef.current = true;
        setUpdating(true);
        // Claim this tab as the one driving the update, so App's global
        // auto-reload leaves it alone and the prompt below gets to decide.
        try {
          sessionStorage.setItem(UPDATE_INITIATOR_KEY, '1');
        } catch {
          // Private mode / blocked storage: worst case this tab auto-reloads
          // like any other, which is still the right outcome.
        }
        setUpdateStage({ stage: 'pull', status: 'running' });
        try {
          let installFailed = false;
          let failure = null;
          let result = null;
          try {
            const res = await fetchApi('/api/system/update', { method: 'POST' });
            result = res;
            if (!res?.success) {
              installFailed = true;
              failure = res;
            }
          } catch {
            // Connection dropped — expected when PM2 restarts the backend
            // mid-response. Fall through and wait for it to come back.
          }

          if (installFailed) {
            // A rolled-back failure is materially different from a broken one:
            // the mirror is still running the previous version and is safe.
            let msg = t.settings.updateFailed;
            let level = 'error';
            if (failure?.dirtyTree) {
              msg = t.settings.updateDirtyTree;
            } else if (failure?.rolledBack) {
              msg = t.settings.updateRolledBack;
              level = 'warning';
            }
            addToast(level, msg);
            return;
          }

          // PM2 isn't managing the process, so the new code is on disk but the
          // running backend is still the old one. Nothing will restart — say so
          // without waiting.
          if (result?.restartRequired) {
            await waitForBackend();
            addToast('warning', t.settings.updateRestartRequired);
            return;
          }

          // Wait for the *new* process, not merely for something to answer.
          const outcome = result?.previousCommit
            ? await waitForRestart(result.previousCommit)
            : ((await waitForBackend()) ? 'restarted' : 'timeout');

          if (outcome === 'timeout') {
            // Either the backend never came back, or it came back still running
            // the old commit. Both mean the update did not take effect.
            addToast('warning', t.settings.updateRestartRequired);
            return;
          }

          try {
            const data = await runCheckUpdate();
            if (data?.updateAvailable) {
              addToast('error', t.settings.updateNotApplied);
            } else {
              addToast('success', t.settings.updateSuccess);
              // The backend restarted into the new code and the new bundle is
              // on disk, but THIS page is still the JS the kiosk loaded at
              // boot -- nothing in a long-lived Chromium kiosk reloads itself.
              // Without one of these the update reports success and the screen
              // keeps showing the old frontend until someone reboots the Pi.
              showConfirm({
                title: t.settings.updateReloadTitle,
                message: t.settings.updateReloadMessage,
                confirmLabel: t.settings.updateReloadApp,
                altLabel: t.settings.updateRebootPi,
                cancelLabel: t.settings.updateReloadLater,
                onConfirm: () => window.location.reload(),
                onAlt: async () => {
                  try {
                    await fetchApi('/api/system/reboot', { method: 'POST' });
                    addToast('info', t.settings.restartingPi);
                  } catch {
                    addToast('error', t.settings.restartFailed);
                  }
                },
              });
            }
          } catch {
            addToast('error', t.settings.updateCheckFailed);
          }
        } finally {
          updatingRef.current = false;
          setUpdating(false);
          setUpdateStage(null);
          // Release the claim. If it survived, the *next* update run from
          // anywhere would find this tab still marked as the initiator and
          // skip the auto-reload that is supposed to rescue it.
          try {
            sessionStorage.removeItem(UPDATE_INITIATOR_KEY);
          } catch {
            // Nothing to release if storage was unavailable to begin with.
          }
        }
      },
    });
  }, [showConfirm, addToast, runCheckUpdate]);

  const handleRestart = useCallback(() => {
    showConfirm({
      title: t.settings.restartApp,
      message: t.settings.restartConfirm,
      onConfirm: async () => {
        setRestarting(true);
        try {
          await fetchApi('/api/system/restart', { method: 'POST' });
          addToast('info', t.settings.restartingApp);
        } catch {
          addToast('error', t.settings.restartFailed);
        } finally {
          setRestarting(false);
        }
      },
    });
  }, [showConfirm, addToast]);

  const handleRestartPi = useCallback(() => {
    showConfirm({
      title: t.settings.restartPi,
      message: t.settings.restartPiConfirm,
      onConfirm: async () => {
        try {
          await fetchApi('/api/system/reboot', { method: 'POST' });
          addToast('info', t.settings.restartingPi);
        } catch {
          addToast('error', t.settings.restartFailed);
        }
      },
    });
  }, [showConfirm, addToast]);

  const handleBackup = useCallback(async () => {
    setBackingUp(true);
    try {
      const data = await fetchApi('/api/system/backup', { method: 'POST' });
      if (data?.date || data?.timestamp) {
        const when = data.date ? new Date(data.date) : new Date();
        setLastBackup(when.toLocaleString('he-IL'));
      }
      // Download the freshly created backup to the browser. Best-effort — the
      // server-side backup already succeeded, so a download failure isn't fatal.
      if (data?.file) {
        try {
          const token = localStorage.getItem('auth_token');
          const res = await fetch(`/api/system/backup/download/${encodeURIComponent(data.file)}`, {
            headers: token ? { Authorization: `******` } : {},
          });
          if (res.ok) {
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = data.file;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
          }
        } catch {
          /* download is best-effort */
        }
      }
      addToast('success', t.settings.backupSuccess);
    } catch {
      addToast('error', t.settings.backupFailed);
    } finally {
      setBackingUp(false);
    }
  }, [addToast]);

  const handleResetDevice = useCallback(() => {
    showConfirm({
      title: t.settings.resetDeviceTitle,
      message: t.settings.resetDeviceConfirm,
      onConfirm: async () => {
        setResetting(true);
        try {
          await fetchApi('/api/system/reset', { method: 'POST' });
          addToast('success', t.settings.resetSuccess);
          // Clear client-side state (queues, family, cached prefs) so the device
          // truly returns to a first-run state, then reload into the fresh app.
          try { localStorage.clear(); } catch { /* ignore */ }
          setTimeout(() => window.location.reload(), 1200);
        } catch {
          addToast('error', t.settings.resetFailed);
          setResetting(false);
        }
      },
    });
  }, [showConfirm, addToast]);

  const handleRestoreFile = useCallback((e) => {
    const file = e.target.files?.[0];
    // Reset the input so selecting the same file again re-triggers onChange.
    e.target.value = '';
    if (!file) return;
    showConfirm({
      title: t.settings.restoreTitle,
      message: t.settings.restoreConfirm,
      onConfirm: async () => {
        setRestoringBackup(true);
        try {
          const token = localStorage.getItem('auth_token');
          const res = await fetch('/api/system/restore', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/octet-stream',
              ...(token ? { Authorization: `******` } : {}),
            },
            body: file,
          });
          if (!res.ok) {
            const txt = await res.text().catch(() => '');
            throw new Error(txt || res.statusText);
          }
          addToast('success', t.settings.restoreSuccess);
          // Client-side caches now reference the old data — clear and reload.
          try { localStorage.clear(); } catch { /* ignore */ }
          setTimeout(() => window.location.reload(), 1200);
        } catch {
          addToast('error', t.settings.restoreFailed);
          setRestoringBackup(false);
        }
      },
    });
  }, [showConfirm, addToast]);

  return (
    <Section title={t.settings.system}>
      <div className="flex flex-col gap-4">
        {/* Version display */}
        <div className="flex items-center justify-between bg-s2 border border-bd rounded-xl px-4 py-3">
          <span className="text-base text-ts">{t.settings.version}</span>
          <span className="text-base font-semibold text-tp font-mono">{version}</span>
        </div>

        {/* Update available notice + install action */}
        {(updateInfo?.updateAvailable || updating) && (
          <div className="bg-acc/10 border border-acc/30 rounded-xl px-4 py-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-base font-medium text-tp">
                {updating
                  ? t.settings.updatingSystem
                  : `${t.settings.updateAvailable}${updateInfo?.behindBy > 0 ? ` · ${updateInfo.behindBy} ${t.settings.commitsBehind}` : ''}`}
              </span>
              <Btn
                variant="primary"
                icon={updating ? <Spinner /> : <RefreshIcon />}
                onClick={handleInstallUpdate}
                disabled={updating || checking}
              >
                {updating ? t.settings.updatingSystem : t.settings.installUpdate}
              </Btn>
            </div>
            {updating && <UpdateProgress stage={updateStage} />}
          </div>
        )}

        {/* Action buttons */}
        <div className="flex flex-wrap gap-3">
          <Btn
            icon={checking ? <Spinner /> : <RefreshIcon />}
            onClick={handleCheckUpdates}
            disabled={checking || updating}
          >
            {t.settings.checkUpdates}
          </Btn>
          <Btn
            icon={restarting ? <Spinner /> : <PowerIcon />}
            onClick={handleRestart}
            disabled={restarting}
          >
            {t.settings.restartApp}
          </Btn>
          <Btn icon={<PowerIcon />} variant="danger" onClick={handleRestartPi}>
            {t.settings.restartPi}
          </Btn>
          <Btn
            icon={backingUp ? <Spinner /> : <SaveIcon />}
            variant="success"
            onClick={handleBackup}
            disabled={backingUp}
          >
            {t.settings.backupNow}
          </Btn>
          <input
            ref={restoreInputRef}
            type="file"
            accept=".db,.sqlite,application/octet-stream"
            onChange={handleRestoreFile}
            className="hidden"
          />
          <Btn
            icon={restoringBackup ? <Spinner /> : <UploadIcon />}
            onClick={() => restoreInputRef.current?.click()}
            disabled={restoringBackup}
          >
            {t.settings.restoreBackup}
          </Btn>
          <Btn
            icon={resetting ? <Spinner /> : <TrashIcon />}
            variant="danger"
            onClick={handleResetDevice}
            disabled={resetting}
          >
            {t.settings.resetDevice}
          </Btn>
        </div>

        {/* Last backup timestamp */}
        <p className="text-sm text-ts">
          {t.settings.lastBackup}: {lastBackup ?? t.settings.never}
        </p>
      </div>
    </Section>
  );
}

// ─── Section: Log Viewer ────────────────────────────────────────────────────

function LogViewerSection() {
  const [logs, setLogs] = useState([]);
  const [level, setLevel] = useState('all');
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [error, setError] = useState(null);

  const fetchLogs = useCallback(async () => {
    setLoadingLogs(true);
    setError(null);
    try {
      const params = new URLSearchParams({ lines: '50' });
      if (level !== 'all') params.set('level', level);
      const data = await fetchApi(`/api/system/logs?${params}`);
      setLogs(data?.entries || []);
    } catch {
      setError(t.logs.loadError);
    } finally {
      setLoadingLogs(false);
    }
  }, [level]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const LEVEL_NAMES = { 10: 'TRACE', 20: 'DEBUG', 30: 'INFO', 40: 'WARN', 50: 'ERROR', 60: 'FATAL' };

  const formatEntry = (entry) => {
    const ts = entry.time ? new Date(entry.time).toLocaleTimeString('he-IL') : '';
    const lvl = LEVEL_NAMES[entry.level] || 'INFO';
    const msg = entry.msg || entry.message || JSON.stringify(entry);
    return `[${ts}] ${lvl}: ${msg}`;
  };

  return (
    <Section title={t.logs.viewLogs}>
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <SelectRow
            label={t.logs.levelFilter}
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            options={[
              { value: 'all',   label: t.logs.all },
              { value: 'error', label: t.logs.error },
              { value: 'warn',  label: t.logs.warn },
              { value: 'info',  label: t.logs.info },
            ]}
            className="flex-1"
          />
          <Btn
            icon={loadingLogs ? <Spinner /> : <RefreshIcon />}
            onClick={fetchLogs}
            disabled={loadingLogs}
            className="self-end"
          >
            {t.logs.refresh}
          </Btn>
        </div>

        {error && (
          <p className="text-sm text-coral-d">{error}</p>
        )}

        <textarea
          readOnly
          value={logs.length > 0 ? logs.map(formatEntry).join('\n') : t.logs.noLogs}
          className="w-full h-[240px] pt:h-[520px] bg-s2 border border-bd rounded-xl p-3 text-sm text-tp
                     font-mono resize-none focus:outline-none"
          style={{ fontFamily: "'DM Mono', monospace", direction: 'ltr' }}
        />
      </div>
    </Section>
  );
}

// ─── Section: Wi-Fi ──────────────────────────────────────────────────────────

function WifiSection() {
  const [wifiOpen, setWifiOpen] = useState(false);
  const btnRef = useRef(null);

  return (
    <Section title={t.settings.wifi}>
      <div className="relative">
        <div ref={btnRef}>
          <Btn icon={<WifiIcon />} onClick={() => setWifiOpen(true)}>
            {t.settings.openWifi}
          </Btn>
        </div>
        <WifiPopup
          visible={wifiOpen}
          onClose={() => setWifiOpen(false)}
          anchorRef={btnRef}
        />
      </div>
    </Section>
  );
}

// ─── Section: Bluetooth speakers ─────────────────────────────────────────────

function BluetoothSection() {
  const [open, setOpen] = useState(false);
  const btnRef = useRef(null);

  return (
    <Section title={t.bluetooth.title}>
      <div className="relative">
        <div ref={btnRef}>
          <Btn icon={<BluetoothIcon />} onClick={() => setOpen(true)}>
            {t.settings.openBluetooth}
          </Btn>
        </div>
        <BluetoothPopup
          visible={open}
          onClose={() => setOpen(false)}
          anchorRef={btnRef}
        />
      </div>
    </Section>
  );
}

// ─── Section: Sonos speakers ─────────────────────────────────────────────────

function SonosSection() {
  const { settings, updateSettings } = useSettings();
  const { setSettings } = useStore();
  const addToast = useStore((s) => s.addToast);
  const debouncedSave = useDebouncedSave(updateSettings);
  const [info, setInfo] = useState(null);
  const [searching, setSearching] = useState(false);

  useEffect(() => {
    fetchApi('/api/sonos/status').then(setInfo).catch(() => {});
  }, []);

  const handleSearch = useCallback(async () => {
    setSearching(true);
    try {
      // The scan reads the saved address, so flush it first (the field saves
      // on a debounce and the button can be pressed before that fires).
      await updateSettings({ sonosHosts: settings.sonosHosts || '' });
      const result = await fetchApi('/api/sonos/scan', { method: 'POST' });
      setInfo(result);
      if (!result.rooms.length) addToast('error', t.sonos.noneFound);
    } catch {
      addToast('error', t.sonos.noneFound);
    } finally {
      setSearching(false);
    }
  }, [settings.sonosHosts, updateSettings, addToast]);

  return (
    <Section title={t.sonos.title}>
      <div className="flex flex-col gap-4">
        <InputRow
          label={t.sonos.hostsLabel}
          placeholder="192.168.1.50"
          dir="ltr"
          value={settings.sonosHosts || ''}
          onChange={(e) => {
            setSettings({ sonosHosts: e.target.value });
            debouncedSave({ sonosHosts: e.target.value });
          }}
        />
        <p className="text-sm text-tm -mt-2">{t.sonos.hostsHint}</p>

        <Btn icon={searching ? <Spinner /> : <RefreshIcon />} onClick={handleSearch} disabled={searching}>
          {searching ? t.sonos.searching : t.sonos.search}
        </Btn>

        {info && info.rooms.length > 0 && (
          <div className="flex flex-col gap-1">
            {info.rooms.map((room) => (
              <div key={room.id} className="flex items-center justify-between px-4 min-h-[56px] rounded-xl bg-s2">
                <span className="text-base text-tp">{room.name}</span>
                {room.groupSize > 1 && (
                  <span className="text-sm text-ts">
                    {t.sonos.grouped.replace('{n}', String(room.groupSize - 1))}
                  </span>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </Section>
  );
}

// ─── Section: About ──────────────────────────────────────────────────────────

function formatUptime(seconds) {
  const uptimeSec = Math.max(0, Math.floor(Number(seconds) || 0));
  const days = Math.floor(uptimeSec / 86400);
  const hours = Math.floor((uptimeSec % 86400) / 3600);
  const minutes = Math.floor((uptimeSec % 3600) / 60);
  if (days > 0) return `${days} ${t.settings.days}, ${hours} ${t.settings.hours}`;
  if (hours > 0) return `${hours} ${t.settings.hours}, ${minutes} ${t.settings.minutes}`;
  if (minutes > 0) return `${minutes} ${t.settings.minutes}`;
  return t.settings.lessThanMinute;
}

function AboutSection() {
  const [info, setInfo] = useState({
    version: '...',
    ip: '...',
    bootedAt: null,
    buildDate: '...',
  });
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const [versionData, healthData] = await Promise.all([
          fetchApi('/api/system/version').catch(() => null),
          fetchApi('/api/system/health').catch(() => null),
        ]);

        if (cancelled) return;

        const uptimeSec = healthData?.systemUptime ?? healthData?.uptime ?? 0;

        // All LAN IPs (Ethernet + WiFi can both be up now), or '---'
        const ip = healthData?.ips?.length
          ? healthData.ips.join(' · ')
          : (healthData?.ip || '---');

        setInfo({
          version: versionData?.version || '---',
          ip,
          bootedAt: Date.now() - (Number(uptimeSec) || 0) * 1000,
          buildDate: versionData?.buildDate || new Date().toLocaleDateString('he-IL'),
        });
      } catch {
        // Silently fail, keep placeholders
      }
    }

    load();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const rows = [
    { label: t.settings.version,   value: info.version },
    { label: t.settings.ipAddress, value: info.ip },
    { label: t.settings.uptime,    value: info.bootedAt == null ? '...' : formatUptime((now - info.bootedAt) / 1000) },
    { label: t.settings.buildDate, value: info.buildDate },
  ];

  return (
    <Section title={t.settings.about}>
      <div className="flex flex-col divide-y divide-bd">
        {rows.map(({ label, value }) => (
          <div key={label} className="flex items-center justify-between py-2.5">
            <span className="text-base text-ts">{label}</span>
            <span className="text-base font-medium text-tp font-mono">{value}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ─── Section: Chore stars ────────────────────────────────────────────────────
// Stars are earned on their own (the server gives one when a child ticks the last
// chore of the day). This is where a parent steps in: ADD one for a day the chores
// were done but never ticked, take one back for behaviour, or give it back if that
// was a mistake or too harsh. Adding only reaches days of this week up to today.

function StarsSection() {
  const [people, setPeople] = useState(null);
  const [failed, setFailed] = useState(false);
  const showConfirm = useStore((s) => s.showConfirm);
  const addToast = useStore((s) => s.addToast);

  const load = useCallback(async () => {
    try {
      setPeople(await fetchApi('/api/tasks/people'));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const askRemove = (person, day, dayName) =>
    showConfirm({
      title: t.stars.removeTitle,
      message: t.stars.removeMessage.replace('{name}', person.name).replace('{day}', dayName),
      confirmLabel: t.stars.removeConfirm,
      onConfirm: async () => {
        try {
          await fetchApi(`/api/tasks/people/${encodeURIComponent(person.id)}/stars/${day}`, { method: 'DELETE' });
          addToast('success', t.stars.removed);
        } catch {
          addToast('error', t.stars.removeFailed);
        }
        load();
      },
    });

  // Adding a star is the one that grants something, so it asks first.
  const askAdd = (person, day, dayName) =>
    showConfirm({
      title: t.stars.addTitle,
      message: t.stars.addMessage.replace('{name}', person.name).replace('{day}', dayName),
      confirmLabel: t.stars.addConfirm,
      onConfirm: async () => {
        try {
          await fetchApi(`/api/tasks/people/${encodeURIComponent(person.id)}/stars/${day}`, { method: 'POST' });
          addToast('success', t.stars.added);
        } catch {
          addToast('error', t.stars.addFailed);
        }
        load();
      },
    });

  // Giving a star back needs no confirmation: it undoes a removal, and tapping it
  // again takes it away with one.
  const restore = async (person, day) => {
    try {
      await fetchApi(`/api/tasks/people/${encodeURIComponent(person.id)}/stars/${day}/restore`, { method: 'POST' });
      addToast('success', t.stars.restored);
    } catch {
      addToast('error', t.stars.restoreFailed);
    }
    load();
  };

  return (
    <Section title={t.stars.title}>
      <p className="text-base text-ts mb-4">{t.stars.desc}</p>
      {failed && <p className="text-base text-coral-d mb-3">{t.stars.loadFailed}</p>}
      {people && people.length === 0 && <p className="text-base text-ts">{t.stars.noKids}</p>}

      <div className="flex flex-col gap-4">
        {(people || []).filter((p) => p.stars).map((p) => (
          <div key={p.id} className="rounded-2xl border border-bd bg-s2 p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
              <span className="text-lg font-semibold text-tp">{p.name}</span>
              <span className={`text-base font-bold ${p.stars.reward ? 'text-[var(--gold-d)]' : 'text-ts'}`}>
                {p.stars.reward ? `${t.stars.rewardBadge} ` : ''}{p.stars.week}/{p.stars.goal}
              </span>
            </div>

            <div className="grid grid-cols-7 gap-2">
              {p.stars.days.map((d, i) => {
                const earned = d.status === 'earned';
                const dayName = t.stars.weekdays[i];
                const base = `min-h-[76px] rounded-xl border bg-surf flex flex-col items-center justify-center gap-1 ${
                  d.day === p.stars.today ? 'border-acc' : 'border-bd'
                }`;
                const addable = d.status === null && d.day <= p.stars.today;
                const face = (
                  <>
                    <span className="text-sm text-ts">{t.stars.weekdayShort[i]}</span>
                    <StarIcon filled={earned} crossed={d.status === 'removed'} plus={addable} className="w-8 h-8" />
                  </>
                );
                if (earned) {
                  return (
                    <button
                      key={d.day}
                      type="button"
                      aria-label={t.stars.dayEarned.replace('{day}', dayName)}
                      onClick={() => askRemove(p, d.day, dayName)}
                      className={`${base} active:scale-95 transition-transform duration-[var(--dur-fast)]`}
                    >
                      {face}
                    </button>
                  );
                }
                if (d.status === 'removed') {
                  return (
                    <button
                      key={d.day}
                      type="button"
                      aria-label={t.stars.dayRemoved.replace('{day}', dayName)}
                      onClick={() => restore(p, d.day)}
                      className={`${base} border-dashed active:scale-95 transition-transform duration-[var(--dur-fast)]`}
                    >
                      {face}
                    </button>
                  );
                }
                if (addable) {
                  return (
                    <button
                      key={d.day}
                      type="button"
                      aria-label={t.stars.dayAddable.replace('{day}', dayName)}
                      onClick={() => askAdd(p, d.day, dayName)}
                      className={`${base} active:scale-95 transition-transform duration-[var(--dur-fast)]`}
                    >
                      {face}
                    </button>
                  );
                }
                return (
                  <div key={d.day} role="img" aria-label={t.stars.dayFuture.replace('{day}', dayName)} className={`${base} opacity-60`}>
                    {face}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ─── SettingsPage ─────────────────────────────────────────────────────────────

export default function SettingsPage() {
  return (
    <div
      className="h-full overflow-y-auto px-8 py-6 pt:px-6 pt:py-8 ph:px-3 ph:py-4"
      style={{ scrollbarWidth: 'thin' }}
    >
      <h1 className="text-3xl font-bold text-tp mb-6 pt:text-4xl pt:mb-8 pt:px-2 ph:text-2xl ph:mb-4 ph:px-1">{t.tabs.settings}</h1>

      {/* Two fixed columns, balanced by hand; single column in portrait.
          Heights measured at 1920x1080 (px): the right column is Profile 290,
          Location 428, Display 3779 (one huge section: screensaver, photo
          frame, Immich, touch), Wi-Fi 166, Bluetooth 166, Sonos 292, Alarms 220,
          Stars 514 (two kids; ~230 more per child) = ~5850; the left is Family
          555, Tasks 228, School 797, Home Assistant
          362, Cameras 995, News 710, Google ~560 (one account, two calendars;
          ~900 while its setup steps show), iCal 965, System 336, Logs 444,
          About 313 = ~6250. They were 7160 vs 3890, which left the whole lower left of the
          screen empty. Re-measure after adding a big section: a CSS multi-column
          layout would balance itself, but it reflows sections between columns
          whenever one grows, which moves buttons under a finger. */}
      <div className="grid grid-cols-2 gap-x-6 items-start max-w-[1600px] mx-auto pt:grid-cols-1 pt:max-w-none ph:grid-cols-1">
        {/* Column A (right in RTL — rendered first): you, the screen, devices */}
        <div>
          <ProfileSection />
          <LocationSection />
          <DisplaySection />
          <WifiSection />
          <BluetoothSection />
          <SonosSection />
          <AlarmsSection />
          <StarsSection />
        </div>

        {/* Column B (left in RTL): family, connections, then the system itself */}
        <div>
          <FamilySection />
          <TasksSection />
          <SchoolSection />
          <HomeAssistantSection />
          <CamerasSection />
          <NewsSection />
          <GoogleCalendarSection />
          <IcsCalendarSection />
          <SystemSection />
          <LogViewerSection />
          <AboutSection />
        </div>
      </div>
    </div>
  );
}
