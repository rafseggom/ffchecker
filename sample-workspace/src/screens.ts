/**
 * Pantallas de la mini-tienda. Reciben el booleano ya resuelto por el
 * helper tipado (ver src/main.ts), así que son presentación pura.
 */

export function checkout(v2: boolean): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card';
  if (v2) {
    card.innerHTML = `
      <h2>🛍️ Checkout</h2>
      <p class="tag on">nuevo checkout · ON</p>
      <ol>
        <li>Datos de envío</li>
        <li>Pago</li>
        <li>Confirmación ✨</li>
      </ol>`;
  } else {
    card.innerHTML = `
      <h2>🛍️ Checkout</h2>
      <p class="tag off">nuevo checkout · OFF</p>
      <p>Checkout clásico en un solo paso.</p>`;
  }
  return card;
}

export function catalog(filters: boolean): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card';
  if (filters) {
    card.innerHTML = `
      <h2>🔎 Catálogo</h2>
      <p class="tag on">buscador con filtros · ON</p>
      <input type="search" placeholder="Buscar productos…" />
      <div class="chips">
        <span class="chip">Marca</span>
        <span class="chip">Precio</span>
        <span class="chip">Valoración</span>
      </div>`;
  } else {
    card.innerHTML = `
      <h2>🔎 Catálogo</h2>
      <p class="tag off">buscador con filtros · OFF</p>
      <p>Lista simple, sin buscador.</p>`;
  }
  return card;
}

export function banner(): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card';
  card.innerHTML = `
    <h2>🔔 Notificaciones</h2>
    <p class="tag on">notificaciones push · ON</p>
    <p>«Tu pedido #1042 va en camino.»</p>`;
  return card;
}

export function companyProfile(): HTMLElement {
  const card = document.createElement('section');
  card.className = 'card';
  card.innerHTML = `
    <h2>🏢 Perfil de empresa</h2>
    <p class="tag on">perfil de empresa · ON</p>
    <p>Sección B2B: facturación mensual, multi-usuario, soporte prioritario.</p>`;
  return card;
}
