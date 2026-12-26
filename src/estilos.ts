// Simbología compartida entre el mapa, las referencias y los listados
export const SERVICIOS: Record<string, { nombre: string; letra: string; color: string }> = {
  hospital: { nombre: 'Hospital / centro de salud', letra: 'H', color: '#d7263d' },
  clinic: { nombre: 'Clínica', letra: 'C', color: '#b5367a' },
  police: { nombre: 'Seguridad', letra: 'P', color: '#2457b8' },
  fire_station: { nombre: 'Bomberos', letra: 'B', color: '#d96a00' },
}

export const BORDE_FRANJA = ['#9c2f41', '#c9754f', '#c9a93a', '#83ad52', '#2f7d4f']
