import { describe, expect, it } from "vitest";
import { parsearArchivoProductos } from "@/lib/importar-productos";

const base = {
  nombre: "Registro de prueba", categoria: "Prueba", competidorId: "c1",
  estado: "activo", precio: 1234, moneda: "clp", presentacionPrecio: "1 unidad",
  fuentePrecioNombre: "Fuente de prueba", fuentePrecioUrl: "https://example.com/precio",
  fechaPrecio: "2026-11-24", precioTipo: "precio_publicado_web",
};
function archivo(datos: object) { return new File([JSON.stringify([datos])], "prueba.json"); }

describe("Trazabilidad comercial", () => {
  it("conserva los seis campos comerciales", async () => {
    const [r] = await parsearArchivoProductos(archivo(base), "es");
    expect(r).toMatchObject({ precio: 1234, moneda: "CLP", presentacionPrecio: "1 unidad", fuentePrecioNombre: "Fuente de prueba", fuentePrecioUrl: "https://example.com/precio", fechaPrecio: "2026-11-24", precioTipo: "precio_publicado_web" });
  });
  it("rechaza una URL comercial insegura", async () => {
    await expect(parsearArchivoProductos(archivo({ ...base, fuentePrecioUrl: "javascript:alert(1)" }), "es")).rejects.toThrow(/fuentePrecioUrl/);
  });
  it("rechaza una fecha comercial imposible", async () => {
    await expect(parsearArchivoProductos(archivo({ ...base, fechaPrecio: "2026-02-30" }), "es")).rejects.toThrow(/fechaPrecio/);
  });
  it("rechaza un precio publicado sin fuente comercial", async () => {
    await expect(parsearArchivoProductos(archivo({ ...base, fuentePrecioNombre: "" }), "es")).rejects.toThrow(/fuente comercial/);
  });
  it("mantiene compatibilidad con CSV anteriores", async () => {
    const f = new File(["nombre,categoria,competidorId,estado,precio\nA,Cat,c1,activo,1000"], "prueba.csv");
    const [r] = await parsearArchivoProductos(f, "es");
    expect(r).toMatchObject({ precio: 1000, moneda: null, fuentePrecioUrl: null });
  });
});
