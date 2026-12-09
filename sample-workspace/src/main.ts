import './style.css';
import { Environment, isFeatureEnabled } from './flags';
import { banner, catalog, checkout, companyProfile } from './screens';

const app = document.querySelector<HTMLDivElement>('#app') as HTMLDivElement;

const environments: readonly Environment[] = ['dev', 'staging', 'prod'];
let currentEnv: Environment = 'dev';

function envSwitcher(): HTMLElement {
  const bar = document.createElement('div');
  bar.className = 'env-bar';
  for (const env of environments) {
    const btn = document.createElement('button');
    btn.textContent = env.toUpperCase();
    btn.className = env === currentEnv ? 'env active' : 'env';
    btn.addEventListener('click', () => {
      currentEnv = env;
      render();
    });
    bar.appendChild(btn);
  }
  return bar;
}

function hint(): HTMLElement {
  const el = document.createElement('p');
  el.className = 'hint';
  el.textContent =
    `Entorno ${currentEnv.toUpperCase()} — cambia un checkbox en la vista de Flag Matrix ` +
    'y esta página se actualiza sola (HMR de Vite).';
  return el;
}

function render(): void {
  const parts = [
    envSwitcher(),
    checkout(isFeatureEnabled('nuevo checkout', currentEnv)),
    catalog(isFeatureEnabled('buscador con filtros', currentEnv)),
  ];
  if (isFeatureEnabled('notificaciones push', currentEnv)) {
    parts.push(banner());
  }
  if (isFeatureEnabled('perfil de empresa', currentEnv)) {
    parts.push(companyProfile());
  }
  parts.push(hint());
  app.replaceChildren(...parts);
}

render();
