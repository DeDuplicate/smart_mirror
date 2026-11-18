import { useState, useEffect, useCallback, useRef } from 'react';
import { io } from 'socket.io-client';
import { fetchApi } from './useApi.js';
import { toLocalDateKey } from './useCalendar.js';

// ─── Socket.io singleton (same pattern as useTasks / useChores) ────────────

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

const REFRESH_INTERVAL = 2 * 60 * 1000;

// Subject-level "packed" toggles use the same checklist endpoint with a
// synthetic itemKey of `${subject}::__packed__` (backend contract).
export const PACKED_SUFFIX = '::__packed__';
export const packedKey = (subject) => `${subject}${PACKED_SUFFIX}`;

// The checklist is what to pack for school, so from 12:00 it already shows the next day.
// The day therefore changes at noon, not midnight (it is the same day either side of 00:00).
export const SWITCH_HOUR = 12;
export function schoolDay(now = new Date()) {
  const day = new Date(now);
  if (day.getHours() >= SWITCH_HOUR) day.setDate(day.getDate() + 1);
  return day;
}

function applyToggle(prev, personId, itemKey, checked) {
  if (!prev) return prev;
  const isSubject = itemKey.endsWith(PACKED_SUFFIX);
  const subjectName = isSubject ? itemKey.slice(0, -PACKED_SUFFIX.length) : null;
  return {
    ...prev,
    people: prev.people.map((p) =>
      String(p.personId) !== String(personId)
        ? p
        : {
            ...p,
            subjects: p.subjects.map((sub) =>
              isSubject
                ? sub.subject === subjectName ? { ...sub, checked } : sub
                : {
                    ...sub,
                    items: sub.items.map((it) =>
                      it.itemKey === itemKey ? { ...it, checked } : it
                    ),
                  }
            ),
          }
    ),
  };
}

// ─── Hook ──────────────────────────────────────────────────────────────────

export default function useSchool() {
  const [today, setToday] = useState(null);      // { date, people: [...] }
  const [schedule, setSchedule] = useState({});  // { personId: { "0": [...], ... } }
  const [items, setItems] = useState({});        // { subject: [item, ...] }
  const [people, setPeople] = useState([]);      // chore_people (Settings editor)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const intervalRef = useRef(null);

  const fetchToday = useCallback(async () => {
    try {
      const data = await fetchApi(`/api/school/today?date=${toLocalDateKey(schoolDay())}`);
      setToday(data);
      setError(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    try {
      const [sched, its, ppl] = await Promise.all([
        fetchApi('/api/school/schedule'),
        fetchApi('/api/school/items'),
        fetchApi('/api/tasks/people'),
      ]);
      setSchedule(sched?.schedule || {});
      setItems(its?.items || {});
      setPeople((ppl || []).map(({ id, name, color, avatar }) => ({ id, name, color, avatar })));
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  const refetch = useCallback(async () => {
    await Promise.all([fetchToday(), fetchConfig()]);
  }, [fetchToday, fetchConfig]);

  // ── Initial fetch + polling + live socket updates ──────────────────────
  useEffect(() => {
    refetch();
    // Polling is the fallback; the switch itself is timed so it lands at 12:00, not up to 2 minutes later.
    intervalRef.current = setInterval(refetch, REFRESH_INTERVAL);
    let noonTimer;
    const scheduleNoon = () => {
      const next = new Date();
      next.setHours(SWITCH_HOUR, 0, 1, 0); // one second past, so the clock has certainly crossed the hour
      if (next <= new Date()) next.setDate(next.getDate() + 1);
      noonTimer = setTimeout(() => { refetch(); scheduleNoon(); }, next - new Date());
    };
    scheduleNoon();

    const s = getSocket();
    const onUpdated = () => refetch();
    const onChecklist = ({ personId, date, itemKey, checked } = {}) => {
      setToday((prev) => {
        if (!prev || prev.date !== date) return prev;
        return applyToggle(prev, personId, itemKey, !!checked);
      });
    };
    s.on('school:updated', onUpdated);
    s.on('school:checklist-updated', onChecklist);

    return () => {
      clearInterval(intervalRef.current);
      clearTimeout(noonTimer);
      s.off('school:updated', onUpdated);
      s.off('school:checklist-updated', onChecklist);
    };
  }, [refetch]);

  // ── Toggle one checklist item (optimistic) ─────────────────────────────
  const toggleItem = useCallback(
    async (personId, itemKey, checked) => {
      const date = today?.date || toLocalDateKey(schoolDay());
      setToday((prev) => applyToggle(prev, personId, itemKey, checked));
      try {
        await fetchApi('/api/school/checklist/toggle', {
          method: 'POST',
          body: JSON.stringify({ personId, date, itemKey, checked }),
        });
      } catch {
        await fetchToday();
      }
    },
    [today, fetchToday]
  );

  // ── Settings: replace one person+day subject list ──────────────────────
  const setDaySchedule = useCallback(
    async (personId, dayOfWeek, subjects) => {
      const day = String(dayOfWeek);
      setSchedule((prev) => ({
        ...prev,
        [personId]: { ...(prev[personId] || {}), [day]: subjects },
      }));
      await fetchApi(`/api/school/schedule/${personId}/${day}`, {
        method: 'PUT',
        body: JSON.stringify({ subjects }),
      });
      fetchToday();
    },
    [fetchToday]
  );

  // ── Settings: replace one subject's item list ─────────────────────────
  const setSubjectItems = useCallback(
    async (subject, list) => {
      setItems((prev) => {
        const next = { ...prev };
        if (list.length) next[subject] = list;
        else delete next[subject];
        return next;
      });
      await fetchApi(`/api/school/items/${encodeURIComponent(subject)}`, {
        method: 'PUT',
        body: JSON.stringify({ items: list }),
      });
      fetchToday();
    },
    [fetchToday]
  );

  return {
    today,
    schedule,
    items,
    people,
    loading,
    error,
    toggleItem,
    setDaySchedule,
    setSubjectItems,
    refetch,
  };
}
