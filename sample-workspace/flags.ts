/**
 * Sample flag file for developing Flag Matrix.
 * Shape: export const <object> = { 'flag name': { env: boolean, ... } }
 *
 * Environment names (dev / staging / prod here) are auto-detected from the
 * union of the inner properties — any set of names works.
 */
export const featureFlags = {
  'nuevo checkout':        { dev: true,  staging: true,  prod: false },
  'buscador con filtros': { dev: true,  staging: false, prod: false },
  'perfil de empresa':     { dev: false, staging: false, prod: false },
  'notificaciones push':   { dev: true,  staging: true,  prod: true },
  'feature abandonada':    { dev: true,  staging: true,  prod: false }, // sin usos → aparece en Problemas
};
