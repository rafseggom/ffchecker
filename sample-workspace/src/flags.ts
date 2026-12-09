import { featureFlags } from '../flags';

export type FeatureFlag = keyof typeof featureFlags;
export type Environment = 'dev' | 'staging' | 'prod';

/**
 * Recommended consumption helper: `keyof` makes typos impossible at
 * compile time, and the runtime guard protects dynamic/cast keys.
 */
export function isFeatureEnabled(flag: FeatureFlag, env: Environment): boolean {
  if (!(flag in featureFlags)) {
    console.warn(`Feature flag desconocida: '${String(flag)}'`);
    return false;
  }
  return featureFlags[flag][env];
}
