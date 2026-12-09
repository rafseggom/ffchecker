# Mi Tienda — demo de Flag Matrix

Mini-app web (Vite + TypeScript, sin framework) para ver Flag Matrix en acción
sin necesidad del proyecto real. Las dos pantallas (Checkout y Catálogo) y dos
extras (banner push, perfil de empresa) se renderizan según el estado de cada
feature flag para el **entorno seleccionado** (dev / staging / prod).

El demo funciona **zero-config** con los defaults de la extensión
(`flags.ts` exportando `featureFlags`). Si tu proyecto usa otros nombres
(fichero, const, entornos), no hay que tocar nada del código: se configura
en `.vscode/settings.json` del repo y la extensión se adapta:

```jsonc
// .vscode/settings.json — en vuestro repo, se queda en vuestra empresa
{
  "flagMatrix.flagFileGlob": "**/feature-flags.ts",
  "flagMatrix.constantName": "allowedFeatures"
}
```

## Cómo probarlo (2 minutos)

1. Abre la carpeta `ffchecker` en VS Code y pulsa **F5** ("Run Extension").
   Se abre una segunda ventana de VS Code (extension host) con
   `sample-workspace` como workspace.
2. En esa segunda ventana, abre un terminal y ejecuta una vez:
   ```bash
   npm install
   npm run dev
   ```
   El navegador se abre en `http://localhost:5173`.
3. En la **activity bar** de esa misma ventana aparece Flag Matrix:
   - **By Flag** / **By Environment**: marca/desmarca checkboxes y observa
     cómo `flags.ts` cambia solo (Ctrl+Z lo revierte) y la página
     del navegador se refresca al instante (HMR).
   - Cambia el entorno en la barra superior de la web para ver el estado
     de cada flag según el entorno.
   - **Usages (N)** bajo cada flag: click en cada ocurrencia salta a su línea.
   - **Problems**: verás `'nuevo checkuot'` (typo, uso sin definición, en
     `src/usage-demo.ts`) y `'feature abandonada'` (definida pero sin usos).
4. Click en una flag → salta a su línea; menú contextual → activar/desactivar
   en todos los entornos, copiar clave, ir a definición.

## Mapa del demo

| Fichero | Papel |
|---|---|
| `flags.ts` | El fichero de flags (el que la extensión edita) |
| `src/flags.ts` | Helper tipado `isFeatureEnabled` (el recomendado) |
| `src/main.ts` + `src/screens.ts` | Las pantallas que consumen las flags |
| `src/usage-demo.ts` | Usos "de código": acceso directo, helper y un typo a propósito |

`feature abandonada` no la usa nadie: por eso aparece en Problemas.
