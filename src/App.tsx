import { NavLink, Route, Routes } from 'react-router-dom';
import { useStore } from './lib/store';
import Join from './screens/Join';
import LiveBoard from './screens/LiveBoard';
import RunnerPage from './screens/RunnerPage';
import MyPledges from './screens/MyPledges';
import Predictions from './screens/Predictions';
import Settlement from './screens/Settlement';
import Admin from './screens/admin/Admin';

export default function App() {
  const { booting, me, data } = useStore();
  if (booting) return <Splash />;
  if (!me) return <Join />;
  if (!data) return <Splash />;

  const nav = [
    ['/', '🏠', 'Live'],
    ['/me', '💰', 'My pledges'],
    ['/predictions', '🔮', 'Predict'],
    ['/settlement', '🏅', 'Settle'],
    ...(me.is_admin ? [['/admin', '🛠️', 'Admin'] as const] : []),
  ] as const;

  return (
    <div className="mx-auto min-h-screen max-w-xl pb-24">
      <header className="sticky top-0 z-20 flex items-center justify-between bg-orange-50/90 px-4 py-3 backdrop-blur">
        <NavLink to="/" className="text-lg font-extrabold text-red-700">Jiayou Ledger</NavLink>
        <span className="text-sm text-stone-600">Hi, {me.display_name}{me.is_admin ? ' 🛠️' : ''}</span>
      </header>
      <main className="px-3">
        <Routes>
          <Route path="/" element={<LiveBoard />} />
          <Route path="/runner/:id" element={<RunnerPage />} />
          <Route path="/me" element={<MyPledges />} />
          <Route path="/predictions" element={<Predictions />} />
          <Route path="/settlement" element={<Settlement />} />
          <Route path="/admin" element={<Admin />} />
          <Route path="*" element={<LiveBoard />} />
        </Routes>
        <p className="mt-8 text-center text-xs text-stone-400">
          Sponsorship, not betting: money only goes to the runners or to charity. <NavLink to="/admin" className="underline">Organiser</NavLink>
        </p>
      </main>
      <nav className="pb-safe fixed bottom-0 left-0 right-0 z-30 border-t border-orange-100 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-xl">
          {nav.map(([to, icon, label]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex flex-1 flex-col items-center py-2 text-[11px] font-semibold ${isActive ? 'text-red-700' : 'text-stone-500'}`}>
              <span className="text-xl">{icon}</span>
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

function Splash() {
  return <div className="grid min-h-screen place-items-center text-4xl">🏃‍♀️</div>;
}
