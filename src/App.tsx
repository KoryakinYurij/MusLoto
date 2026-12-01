import { ConsolePage } from './pages/ConsolePage';
import { DisplayPage } from './pages/DisplayPage';
import { PrintCheatSheetPage } from './pages/PrintCheatSheetPage';

export default function App() {
  const pathname = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/console';

  if (pathname.startsWith('/display')) {
    return <DisplayPage />;
  }

  if (pathname.startsWith('/print')) {
    return <PrintCheatSheetPage />;
  }

  return <ConsolePage />;
}
