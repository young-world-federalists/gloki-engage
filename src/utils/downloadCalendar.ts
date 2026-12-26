// Hands a calendar file (text/calendar) to the browser, which opens it in the
// phone's calendar or saves it. Nothing is sent anywhere.
export function downloadCalendar(text: string, name = 'gloki-vote.ics'): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  // Some phones read the file only after the tap has ended.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
