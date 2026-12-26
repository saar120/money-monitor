import { todayInIsrael } from '@shared/dates';
import { useEffect, useState } from 'react';

const israelTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

export function useToday() {
  const [today, setToday] = useState(() => todayInIsrael());
  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = new Date();
      setToday(todayInIsrael());
      const [hours = 0, minutes = 0, seconds = 0] = israelTime.format(now).split(':').map(Number);
      const remaining =
        ((24 - hours) * 3600 - minutes * 60 - seconds) * 1000 - now.getMilliseconds();
      // Recheck hourly in case the UTC offset changes overnight.
      timer = window.setTimeout(refresh, Math.min(remaining, 3600000));
    }
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return today;
}
