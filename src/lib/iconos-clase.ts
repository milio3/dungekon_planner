// Emblema minimalista de cada clase: un trazo sencillo sobre un círculo con el color de la clase.
// Se usa igual en el servidor (Astro) y en el navegador, por eso devuelve el SVG como texto.

interface Emblema {
  color: string;
  trazo: string;
}

const EMBLEMAS: Record<string, Emblema> = {
  // Estrella arcana de cuatro puntas.
  mage: { color: "#7fb2ff", trazo: '<path d="M12 3.5 13.9 10.1 20.5 12 13.9 13.9 12 20.5 10.1 13.9 3.5 12 10.1 10.1Z"/>' },
  // Llama.
  elementalist: {
    color: "#ff9a4d",
    trazo: '<path d="M12 3c.9 3.4 5 5.3 5 10.3a5 5 0 0 1-10 0c0-2.4 1.2-4 2.4-5.1.2 1.9 1.1 3 2.4 3.3.8-2.6-.4-5.6.2-8.5Z"/>',
  },
  // Escudo con su eje.
  knight: { color: "#e2bd62", trazo: '<path d="M12 3.5 18.5 6v5c0 4.3-2.7 7.6-6.5 9.5-3.8-1.9-6.5-5.2-6.5-9.5V6Z"/><path d="M12 7.5v9"/>' },
  // Arco con flecha.
  ranger: { color: "#7dd47d", trazo: '<path d="M8 3.5Q19.5 12 8 20.5"/><path d="M8 3.5v17"/><path d="M4 12h16.5M18 9.5l2.5 2.5-2.5 2.5"/>' },
  // Daga.
  assassin: { color: "#b58cff", trazo: '<path d="M12 2.5 14 5.5V14h-4V5.5Z"/><path d="M7.5 14h9M12 14v4.5"/><circle cx="12" cy="20" r="1.3"/>' },
  // Ensō: círculo de pincel abierto con su centro.
  monk: { color: "#4fd1c5", trazo: '<path d="M18.6 7.2A7.8 7.8 0 1 0 19.7 13"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/>' },
  // Luna de sangre menguante.
  doomcaller: { color: "#e2525b", trazo: '<path d="M15.5 3.8a8.5 8.5 0 1 0 4.8 11.4 6.6 6.6 0 1 1-4.8-11.4Z"/>' },
};

const PREDETERMINADO: Emblema = { color: "#9aa3c7", trazo: '<circle cx="12" cy="12" r="6"/>' };

export const colorClase = (clase: string): string => (EMBLEMAS[clase] ?? PREDETERMINADO).color;

/** `<span class="emblema">` con el SVG de la clase; decorativo salvo que se le dé `titulo`. */
export function emblemaClase(clase: string, titulo = ""): string {
  const { color, trazo } = EMBLEMAS[clase] ?? PREDETERMINADO;
  const etiqueta = titulo ? ` role="img" aria-label="${titulo.replace(/"/g, "&quot;")}"` : ' aria-hidden="true"';
  return `<span class="emblema" style="--clase:${color}"${etiqueta}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${trazo}</svg></span>`;
}
