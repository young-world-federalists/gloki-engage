/** Hands a calendar file to the browser. */
export function downloadCalendar(text: string, name: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some phones read the file only after the tap has ended.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
