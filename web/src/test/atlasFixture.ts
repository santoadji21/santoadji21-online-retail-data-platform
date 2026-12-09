// Atlas mini untuk tes: tiga poligon (dua negara + Antartika) dalam format TopoJSON tanpa kuantisasi.
const ring = (a: number, b: number, c: number, d: number): number[][] => [[a, b], [a, d], [c, d], [c, b], [a, b]]

export const ATLAS_FIXTURE = {
  type: 'Topology',
  arcs: [ring(-40, 30, -10, 60), ring(10, 30, 40, 60), ring(-20, -85, 20, -70)],
  objects: {
    countries: {
      type: 'GeometryCollection',
      geometries: [
        { type: 'Polygon', arcs: [[0]], properties: { name: 'Ireland' } },
        { type: 'Polygon', arcs: [[1]], properties: { name: 'Germany' } },
        { type: 'Polygon', arcs: [[2]], properties: { name: 'Antarctica' } },
      ],
    },
  },
}
