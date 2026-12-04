export function InstallHint() {
  const ua = navigator.userAgent;
  const ios = /iphone|ipad|ipod/i.test(ua);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone;
  if (standalone) return null;
  return (
    <div className="mt-4 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">
      📲 <b>Add to Home Screen</b> for race morning:{' '}
      {ios ? <>tap the Share button <span aria-hidden>⎋</span> in Safari, then “Add to Home Screen”.</> : <>open your browser menu (⋮) and choose “Install app” or “Add to Home screen”.</>}
    </div>
  );
}
