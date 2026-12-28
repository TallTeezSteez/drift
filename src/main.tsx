import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '../theme/theme.css';
import './styles/app.css';
import './styles/fresh.css';
import { installMacKeyLabels } from './lib/platform';
import { installDialogKeys } from './lib/dialogs';
import { isTauri } from './lib/fs';
import { getSettings } from './lib/settings';

installMacKeyLabels();
installDialogKeys();

const StartPage = lazy(() => import('./ui/StartPage'));
const SignIn = lazy(() => import('./ui/SignIn'));
const root = createRoot(document.getElementById('root')!);
const app = () => root.render(<StrictMode><App /></StrictMode>);
/** Drift opens to the sign-in page until you sign in, or pick "Use without signing in" on this computer (#signin shows it in a preview). */
const needSignIn = () => location.hash.includes('signin') || (!getSettings().account && !getSettings().signinSkipped);
const show = (start: boolean) => {
  if (start) root.render(<StrictMode><Suspense fallback={null}><StartPage /></Suspense></StrictMode>);
  else if (needSignIn()) {
    // The app's own look, before App sets it: the same theme, dark or light, new look.
    const r = document.documentElement, st = getSettings();
    r.dataset.theme = st.theme; r.dataset.clean = 'on'; r.dataset.fresh = 'on';
    r.dataset.mode = getComputedStyle(r).colorScheme === 'light' ? 'light' : 'dark';
    root.render(<StrictMode><Suspense fallback={null}><SignIn onDone={app} /></Suspense></StrictMode>);
  }
  else app();
};

// First start: pick or make a harbor before Drift touches any folder. (#start shows the page in a browser preview.)
if (location.hash.includes('start')) show(true);
else if (isTauri) {
  import('@tauri-apps/api/core')
    .then(({ invoke }) => invoke<{ first_run: boolean }>('harbor_list'))
    .then((h) => show(!!h.first_run))
    .catch(() => show(false));
} else show(false);
