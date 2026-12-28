const DAY = 24 * 60 * 60 * 1000;
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function dayName(date) {
  const diff = Math.round((midnight(date) - midnight(new Date())) / DAY);
  const near = { '-1': '어제', 0: '오늘', 1: '내일' }[diff];
  if (near) return near;
  const year = date.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' };
  return date.toLocaleDateString('ko-KR', { ...year, month: 'long', day: 'numeric', weekday: 'short' });
}
const clock = (date) => date.toLocaleTimeString('ko-KR', { hour: 'numeric', minute: '2-digit' });
const dueDate = (due) => new Date(due.includes('T') ? due : `${due}T00:00`);
const formatDue = (due) => (due.includes('T') ? `${dayName(dueDate(due))} ${clock(dueDate(due))}` : dayName(dueDate(due)));

function untilDue(due) {
  const minutes = Math.round((dueDate(due) - Date.now()) / 60_000);
  if (minutes === 0) return '지금이에요';
  const n = Math.abs(minutes);
  const span = n < 60 ? `${n}분` : `${Math.floor(n / 60)}시간${n % 60 ? ` ${n % 60}분` : ''}`;
  return minutes > 0 ? `${span} 남았어요` : `${span} 지났어요`;
}
