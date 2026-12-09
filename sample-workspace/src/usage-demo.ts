import { featureFlags } from '../flags';
import { FeatureFlag, isFeatureEnabled } from './flags';

export function renderCheckout(): string {
  // Uso vía helper (recomendado): aparece bajo "Usages" de la flag
  if (isFeatureEnabled('nuevo checkout', 'dev')) {
    return 'checkout-v2';
  }
  return 'checkout-v1';
}

export function hasPushNotifications(env: 'dev' | 'staging' | 'prod'): boolean {
  // Uso por acceso directo: la extensión también lo detecta
  return featureFlags['notificaciones push'][env];
}

export function searchFiltersEnabled(env: 'dev' | 'staging' | 'prod'): boolean {
  return isFeatureEnabled('buscador con filtros', env);
}

export function companyProfile(): boolean {
  return isFeatureEnabled('perfil de empresa', 'staging');
}

export function legacyEntryPoint(): boolean {
  // Clave mal escrita con cast (simula una clave dinámica en runtime).
  // El literal aparece en el punto de llamada, así que la regla
  // "used but not defined" la detecta.
  return isFeatureEnabled('nuevo checkuot' as FeatureFlag, 'dev');
}
