"use client";

import { ChangeEvent, FormEvent, useEffect, useState } from "react";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { useRouter } from "next/navigation";
import { auth, db } from "@/lib/firebase";
import {
  SelectorIdioma,
  tr,
  useIdioma,
} from "@/lib/i18n";
import { parsearArchivoProductos } from "@/lib/importar-productos";
import styles from "./dashboard.module.css";

function DashboardSkeleton() {
  return (
    <main className={styles.loadingScreen} aria-label="Cargando Enci-Intel">
      <div className={styles.loadingShell}>
        <div className={`${styles.skeleton} ${styles.skeletonTopbar}`} />

        <div className={styles.loadingWorkspace}>
          <div className={`${styles.skeleton} ${styles.skeletonSidebar}`} />

          <div className={styles.loadingMain}>
            <div className={styles.loadingCards}>
              {[0, 1, 2, 3].map((item) => (
                <div
                  key={item}
                  className={`${styles.skeleton} ${styles.skeletonMetric}`}
                />
              ))}
            </div>

            <div className={styles.loadingPanels}>
              <div className={`${styles.skeleton} ${styles.skeletonPanel}`} />
              <div className={`${styles.skeleton} ${styles.skeletonPanel}`} />
            </div>

            <div className={`${styles.skeleton} ${styles.skeletonSession}`} />
          </div>
        </div>
      </div>
    </main>
  );
}

function TableSkeleton() {
  return (
    <div className={styles.tableSkeleton} aria-hidden="true">
      {[0, 1, 2, 3].map((item) => (
        <div className={styles.tableSkeletonRow} key={item}>
          <span className={styles.skeleton} />
          <span className={styles.skeleton} />
          <span className={styles.skeleton} />
          <span className={styles.skeleton} />
        </div>
      ))}
    </div>
  );
}

type Perfil = {
  email?: string;
  empresaId?: string | null;
  rol?: string;
  estado?: string;
};

type Empresa = {
  id: string;
  nombre: string;
  estado?: string;
};

type Competidor = {
  id: string;
  nombre: string;
  tipo?: string;
  estado?: string;

  origen?: "manual" | "web" | "integracion";
  fuenteNombre?: string | null;
  fuenteUrl?: string | null;
  fechaConsulta?: string | null;

  estadoValidacion?: "pendiente" | "validado" | "descartado";
};

type Producto = {
  id: string;
  nombre: string;
  categoria?: string;
  competidorId: string;
  precio?: number | null;
  estado?: string;

  moneda?: string | null;
  presentacionPrecio?: string | null;
  fuentePrecioNombre?: string | null;
  fuentePrecioUrl?: string | null;
  fechaPrecio?: string | null;
  precioTipo?: string | null;

  origen?: "manual" | "web" | "integracion";
  fuenteNombre?: string | null;
  fuenteUrl?: string | null;
  fechaConsulta?: string | null;
};

// Carga competidores y productos de UNA empresa.
// La usan tanto los usuarios normales (su propia empresa)
// como el superadmin (la empresa que elija en el selector).
async function obtenerDatosEmpresa(empresaId: string) {
  const competidoresQuery = query(
    collection(db, "competidores"),
    where("empresaId", "==", empresaId)
  );

  const competidoresSnap = await getDocs(competidoresQuery);

  const competidores: Competidor[] = competidoresSnap.docs.map(
    (documento) => ({
      id: documento.id,
      nombre: documento.data().nombre ?? documento.id,
      tipo: documento.data().tipo,
      estado: documento.data().estado,

      origen: documento.data().origen ?? "manual",
      fuenteNombre: documento.data().fuenteNombre ?? null,
      fuenteUrl: documento.data().fuenteUrl ?? null,
      fechaConsulta: documento.data().fechaConsulta ?? null,
      estadoValidacion:
        documento.data().estadoValidacion ?? "pendiente",
    })
  );

  const listasProductos = await Promise.all(
    competidores.map(async (competidor) => {
      const productosQuery = query(
        collection(db, "productos"),
        where("competidorId", "==", competidor.id)
      );

      const productosSnap = await getDocs(productosQuery);

      return productosSnap.docs.map((documento) => ({
        id: documento.id,
        nombre: documento.data().nombre ?? documento.id,
        categoria: documento.data().categoria,
        competidorId: documento.data().competidorId,
        precio: documento.data().precio ?? null,
        estado: documento.data().estado,

        moneda: documento.data().moneda ?? null,
        presentacionPrecio:
          documento.data().presentacionPrecio ?? null,
        fuentePrecioNombre:
          documento.data().fuentePrecioNombre ?? null,
        fuentePrecioUrl:
          documento.data().fuentePrecioUrl ?? null,
        fechaPrecio:
          documento.data().fechaPrecio ?? null,
        precioTipo:
          documento.data().precioTipo ?? null,

        origen: documento.data().origen ?? "manual",
        fuenteNombre: documento.data().fuenteNombre ?? null,
        fuenteUrl: documento.data().fuenteUrl ?? null,
        fechaConsulta: documento.data().fechaConsulta ?? null,
      })) as Producto[];
    })
  );

  return { competidores, productos: listasProductos.flat() };
}

export default function DashboardPage() {
  const router = useRouter();
  const { idioma, cambiarIdioma } = useIdioma();
  const t = (es: string, en: string) =>
    tr(idioma, es, en);

  const [usuario, setUsuario] = useState<User | null>(null);
  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresaSeleccionada, setEmpresaSeleccionada] = useState("");
  const [competidores, setCompetidores] = useState<Competidor[]>([]);
  const [productos, setProductos] = useState<Producto[]>([]);
  const [cargando, setCargando] = useState(true);
  const [cargandoDatos, setCargandoDatos] = useState(false);
  const [error, setError] = useState("");

  const [nombreCompetidor, setNombreCompetidor] = useState("");
  const [tipoCompetidor, setTipoCompetidor] = useState("empresa");

  const [origenCompetidor, setOrigenCompetidor] = useState<
    "manual" | "web" | "integracion"
  >("manual");

  const [fuenteNombreCompetidor, setFuenteNombreCompetidor] =
    useState("");

  const [fuenteUrlCompetidor, setFuenteUrlCompetidor] =
    useState("");

  const [fechaConsultaCompetidor, setFechaConsultaCompetidor] =
    useState("");

  const [guardandoCompetidor, setGuardandoCompetidor] = useState(false);
  const [mensajeCompetidor, setMensajeCompetidor] = useState("");

  const [nombreProducto, setNombreProducto] = useState("");
  const [categoriaProducto, setCategoriaProducto] = useState("");
  const [precioProducto, setPrecioProducto] = useState("");
  const [competidorProducto, setCompetidorProducto] = useState("");
  const [guardandoProducto, setGuardandoProducto] = useState(false);
  const [mensajeProducto, setMensajeProducto] = useState("");

  const [importandoCsv, setImportandoCsv] = useState(false);
  const [mensajeCsv, setMensajeCsv] = useState("");
  const [competidorPlantillaId, setCompetidorPlantillaId] = useState("");

  const [seccionActiva, setSeccionActiva] = useState<
    "resumen" | "competidores" | "productos" | "importacion"
  >("resumen");

  const [busquedaCompetidor, setBusquedaCompetidor] = useState("");
  const [filtroEstadoCompetidor, setFiltroEstadoCompetidor] =
    useState("todos");
  const [paginaCompetidores, setPaginaCompetidores] = useState(1);

  const [busquedaProducto, setBusquedaProducto] = useState("");
  const [filtroEstadoProducto, setFiltroEstadoProducto] =
    useState("todos");
  const [paginaProductos, setPaginaProductos] = useState(1);

  const REGISTROS_POR_PAGINA = 8;

  const [editandoCompetidorId, setEditandoCompetidorId] = useState("");
  const [nombreCompetidorEdicion, setNombreCompetidorEdicion] = useState("");
  const [tipoCompetidorEdicion, setTipoCompetidorEdicion] = useState("");

  const [
    estadoValidacionCompetidorEdicion,
    setEstadoValidacionCompetidorEdicion,
  ] = useState<"pendiente" | "validado" | "descartado">(
    "pendiente"
  );
  const [accionCompetidorId, setAccionCompetidorId] = useState("");

  const [editandoProductoId, setEditandoProductoId] = useState("");
  const [nombreProductoEdicion, setNombreProductoEdicion] = useState("");
  const [categoriaProductoEdicion, setCategoriaProductoEdicion] = useState("");
  const [precioProductoEdicion, setPrecioProductoEdicion] = useState("");
  const [competidorProductoEdicion, setCompetidorProductoEdicion] = useState("");
  const [accionProductoId, setAccionProductoId] = useState("");

  const esSuperadmin = perfil?.rol === "superadmin";
  const puedeGestionarCompetidores =
    perfil?.rol === "admin" || esSuperadmin;
  const puedeGestionarProductos =
    perfil?.rol === "admin" || esSuperadmin;

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      setUsuario(user);

      try {
        const userRef = doc(db, "users", user.uid);
        const userSnap = await getDoc(userRef);

        if (!userSnap.exists()) {
          await signOut(auth);
          router.replace("/login");
          return;
        }

        const datosPerfil = userSnap.data() as Perfil;
        const perfilEsSuperadmin = datosPerfil.rol === "superadmin";

        if (
          datosPerfil.estado !== "activo" ||
          !datosPerfil.rol ||
          (!perfilEsSuperadmin && !datosPerfil.empresaId)
        ) {
          await signOut(auth);
          router.replace("/login");
          return;
        }

        setPerfil(datosPerfil);

        if (perfilEsSuperadmin) {
          // El superadmin ve todas las empresas de la plataforma
          // y elige cuál revisar.
          const empresasSnap = await getDocs(collection(db, "empresas"));

          const listaEmpresas: Empresa[] = empresasSnap.docs.map(
            (documento) => ({
              id: documento.id,
              nombre: documento.data().nombre ?? documento.id,
              estado: documento.data().estado,
            })
          );

          setEmpresas(listaEmpresas);

          if (listaEmpresas.length > 0) {
            const primera = listaEmpresas[0].id;
            setEmpresaSeleccionada(primera);
            const datos = await obtenerDatosEmpresa(primera);
            setCompetidores(datos.competidores);
            setProductos(datos.productos);
          }
        } else {
          const empresaId = datosPerfil.empresaId as string;
          // Solo consulta el documento del tenant asignado al perfil.
          const empresaSnap = await getDoc(doc(db, "empresas", empresaId)).catch(() => null);
          if (empresaSnap?.exists()) {
            setEmpresas([{ id: empresaId, nombre: empresaSnap.data().nombre ?? empresaId, estado: empresaSnap.data().estado }]);
          }
          const datos = await obtenerDatosEmpresa(empresaId);
          setCompetidores(datos.competidores);
          setProductos(datos.productos);
        }
      } catch (err) {
        console.error(err);
        setError("No fue posible cargar los datos de la empresa.");
      } finally {
        setCargando(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (competidores.length === 0) {
      if (competidorPlantillaId) {
        setCompetidorPlantillaId("");
      }
      return;
    }

    const sigueDisponible = competidores.some(
      (competidor) => competidor.id === competidorPlantillaId
    );

    if (!sigueDisponible) {
      const preferido =
        competidores.find((competidor) => competidor.estado !== "inactivo") ??
        competidores[0];
      setCompetidorPlantillaId(preferido.id);
    }
  }, [competidores, competidorPlantillaId]);

  async function cambiarEmpresa(empresaId: string) {
    if (!esSuperadmin || cargandoDatos || guardandoCompetidor || guardandoProducto || importandoCsv || accionCompetidorId || accionProductoId || empresaId === empresaSeleccionada) return;
    setEmpresaSeleccionada(empresaId);
    setCompetidores([]);
    setProductos([]);
    setNombreCompetidor("");
    setTipoCompetidor("empresa");
    setOrigenCompetidor("manual");
    setFuenteNombreCompetidor("");
    setFuenteUrlCompetidor("");
    setFechaConsultaCompetidor("");
    setMensajeCompetidor("");
    setNombreProducto("");
    setCategoriaProducto("");
    setPrecioProducto("");
    setCompetidorPlantillaId("");
    setBusquedaCompetidor("");
    setBusquedaProducto("");
    setFiltroEstadoCompetidor("todos");
    setFiltroEstadoProducto("todos");
    setPaginaCompetidores(1);
    setPaginaProductos(1);
    setCompetidorProducto("");
    setMensajeProducto("");
    setMensajeCsv("");
    setEditandoCompetidorId("");
    setEditandoProductoId("");
    setError("");
    setCargandoDatos(true);

    try {
      const datos = await obtenerDatosEmpresa(empresaId);
      setCompetidores(datos.competidores);
      setProductos(datos.productos);
    } catch (err) {
      console.error(err);
      setCompetidores([]);
      setProductos([]);
      setError("No fue posible cargar los datos de esta empresa.");
    } finally {
      setCargandoDatos(false);
    }
  }

  async function crearCompetidor(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    setMensajeCompetidor("");
    setError("");

    if (!puedeGestionarCompetidores) {
      setError(t(
        "Tu rol no tiene permiso para crear competidores.",
        "Your role does not have permission to create competitors."
      ));
      return;
    }

    const empresaDestino = esSuperadmin
      ? empresaSeleccionada
      : perfil?.empresaId ?? "";

    if (!empresaDestino) {
      setError(t(
        "No hay una empresa seleccionada para crear el competidor.",
        "There is no selected company for creating the competitor."
      ));
      return;
    }

    const nombre = nombreCompetidor.trim();
    const tipo = tipoCompetidor.trim() || "empresa";

    const origen = origenCompetidor;

    const fuenteNombre =
      fuenteNombreCompetidor.trim() || null;

    const fuenteUrlTexto =
      fuenteUrlCompetidor.trim();

    const fechaConsulta =
      fechaConsultaCompetidor.trim() || null;

    let fuenteUrl: string | null = null;

    if (origen === "web" && !fuenteUrlTexto) {
      setError(
        t(
          "Los competidores obtenidos desde la web deben incluir una URL de fuente.",
          "Competitors obtained from the web must include a source URL."
        )
      );
      return;
    }

    if (fuenteUrlTexto) {
      try {
        const url = new URL(fuenteUrlTexto);

        if (
          url.protocol !== "http:" &&
          url.protocol !== "https:"
        ) {
          throw new Error("PROTOCOLO_INVALIDO");
        }

        fuenteUrl = url.toString();
      } catch {
        setError(
          t(
            "La URL de la fuente no es válida.",
            "The source URL is not valid."
          )
        );
        return;
      }
    }

    if (!nombre) {
      setError(t(
        "Debes ingresar el nombre del competidor.",
        "You must enter the competitor name."
      ));
      return;
    }

    setGuardandoCompetidor(true);

    try {
      const competidorRef = doc(collection(db, "competidores"));

      await setDoc(competidorRef, {
        id: competidorRef.id,
        nombre,
        tipo,
        empresaId: empresaDestino,
        estado: "activo",

        origen,
        fuenteNombre:
          origen === "manual" ? null : fuenteNombre,
        fuenteUrl:
          origen === "manual" ? null : fuenteUrl,
        fechaConsulta:
          origen === "manual" ? null : fechaConsulta,

        estadoValidacion: "pendiente",

        creado_en: serverTimestamp(),
      });

      const datosActualizados = await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(datosActualizados.competidores);
      setProductos(datosActualizados.productos);

      setNombreCompetidor("");
      setTipoCompetidor("empresa");
      setOrigenCompetidor("manual");
      setFuenteNombreCompetidor("");
      setFuenteUrlCompetidor("");
      setFechaConsultaCompetidor("");

      setMensajeCompetidor(t(
        "Competidor agregado correctamente.",
        "Competitor added successfully."
      ));
    } catch (err) {
      console.error(err);
      setError(t(
        "No fue posible crear el competidor.",
        "The competitor could not be created."
      ));
    } finally {
      setGuardandoCompetidor(false);
    }
  }

  async function crearProducto(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();

    setMensajeProducto("");
    setError("");

    if (!puedeGestionarProductos) {
      setError(t(
        "Tu rol no tiene permiso para crear productos.",
        "Your role does not have permission to create products."
      ));
      return;
    }

    const nombre = nombreProducto.trim();
    const categoria = categoriaProducto.trim();
    const competidorId = competidorProducto;

    if (!nombre) {
      setError(t(
        "Debes ingresar el nombre del producto.",
        "You must enter the product name."
      ));
      return;
    }

    if (!categoria) {
      setError(t(
        "Debes ingresar la categoría del producto.",
        "You must enter the product category."
      ));
      return;
    }

    if (!competidorId) {
      setError(t(
        "Debes seleccionar un competidor.",
        "You must select a competitor."
      ));
      return;
    }

    const competidorValido = competidores.some(
      (competidor) => competidor.id === competidorId
    );

    if (!competidorValido) {
      setError(t(
        "El competidor seleccionado no pertenece a la empresa actual.",
        "The selected competitor does not belong to the current company."
      ));
      return;
    }

    let precio: number | null = null;

    if (precioProducto.trim() !== "") {
      precio = Number(precioProducto);

      if (!Number.isFinite(precio) || precio < 0) {
        setError(t(
          "El precio debe ser un número válido mayor o igual a 0.",
          "The price must be a valid number greater than or equal to 0."
        ));
        return;
      }
    }

    const empresaDestino = esSuperadmin
      ? empresaSeleccionada
      : perfil?.empresaId ?? "";

    if (!empresaDestino) {
      setError(t(
        "No hay una empresa seleccionada para crear el producto.",
        "There is no selected company for creating the product."
      ));
      return;
    }

    setGuardandoProducto(true);

    try {
      const competidorRef = doc(db, "competidores", competidorId);
      const competidorSnap = await getDoc(competidorRef);

      if (
        !competidorSnap.exists() ||
        competidorSnap.data().empresaId !== empresaDestino
      ) {
        setError(t(
          "El competidor no pertenece a la empresa seleccionada.",
          "The competitor does not belong to the selected company."
        ));
        return;
      }

      const productoRef = doc(collection(db, "productos"));

      await setDoc(productoRef, {
        id: productoRef.id,
        nombre,
        categoria,
        precio,
        competidorId,
        estado: "activo",

        origen: "manual",
        fuenteNombre: null,
        fuenteUrl: null,
        fechaConsulta: null,

        creado_en: serverTimestamp(),
      });

      const datosActualizados = await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(datosActualizados.competidores);
      setProductos(datosActualizados.productos);

      setNombreProducto("");
      setCategoriaProducto("");
      setPrecioProducto("");
      setCompetidorProducto("");
      setMensajeProducto(t(
        "Producto agregado correctamente.",
        "Product added successfully."
      ));
    } catch (err) {
      console.error(err);
      setError(t(
        "No fue posible crear el producto.",
        "The product could not be created."
      ));
    } finally {
      setGuardandoProducto(false);
    }
  }

  function empresaDestinoActual() {
    return esSuperadmin
      ? empresaSeleccionada
      : perfil?.empresaId ?? "";
  }

  function iniciarEdicionCompetidor(
    competidor: Competidor
  ) {
    setError("");
    setMensajeCompetidor("");
    setEditandoProductoId("");

    setEditandoCompetidorId(competidor.id);
    setNombreCompetidorEdicion(competidor.nombre);
    setTipoCompetidorEdicion(
      competidor.tipo ?? "empresa"
    );

    setEstadoValidacionCompetidorEdicion(
      competidor.estadoValidacion ?? "pendiente"
    );
  }

  function cancelarEdicionCompetidor() {
    setEditandoCompetidorId("");
    setNombreCompetidorEdicion("");
    setTipoCompetidorEdicion("");
    setEstadoValidacionCompetidorEdicion("pendiente");
  }

  async function guardarEdicionCompetidor(
    evento: FormEvent<HTMLFormElement>
  ) {
    evento.preventDefault();

    setError("");
    setMensajeCompetidor("");

    if (!puedeGestionarCompetidores) {
      setError(
        t(
          "Tu rol no tiene permiso para editar competidores.",
          "Your role does not have permission to edit competitors."
        )
      );
      return;
    }

    const empresaDestino = empresaDestinoActual();

    if (!empresaDestino || !editandoCompetidorId) {
      setError(
        t(
          "No hay un competidor válido para editar.",
          "There is no valid competitor to edit."
        )
      );
      return;
    }

    const nombre = nombreCompetidorEdicion.trim();
    const tipo =
      tipoCompetidorEdicion.trim() || "empresa";

    if (!nombre) {
      setError(
        t(
          "Debes ingresar el nombre del competidor.",
          "You must enter the competitor name."
        )
      );
      return;
    }

    setAccionCompetidorId(editandoCompetidorId);

    try {
      const competidorRef = doc(
        db,
        "competidores",
        editandoCompetidorId
      );

      const competidorSnap =
        await getDoc(competidorRef);

      if (
        !competidorSnap.exists() ||
        competidorSnap.data().empresaId !==
          empresaDestino
      ) {
        throw new Error(
          t(
            "El competidor no pertenece a la empresa actual.",
            "The competitor does not belong to the current company."
          )
        );
      }

      await setDoc(
        competidorRef,
        {
          nombre,
          tipo,
          estadoValidacion: estadoValidacionCompetidorEdicion,
          actualizado_en: serverTimestamp(),
        },
        { merge: true }
      );

      const datosActualizados =
        await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(
        datosActualizados.competidores
      );

      setProductos(
        datosActualizados.productos
      );

      cancelarEdicionCompetidor();

      setMensajeCompetidor(
        t(
          "Competidor actualizado correctamente.",
          "Competitor updated successfully."
        )
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : t(
              "No fue posible actualizar el competidor.",
              "The competitor could not be updated."
            )
      );
    } finally {
      setAccionCompetidorId("");
    }
  }

  async function cambiarEstadoCompetidor(
    competidor: Competidor
  ) {
    setError("");
    setMensajeCompetidor("");

    if (!puedeGestionarCompetidores) {
      setError(
        t(
          "Tu rol no tiene permiso para cambiar el estado de competidores.",
          "Your role does not have permission to change competitor status."
        )
      );
      return;
    }

    const empresaDestino = empresaDestinoActual();

    if (!empresaDestino) {
      return;
    }

    const nuevoEstado =
      competidor.estado === "inactivo"
        ? "activo"
        : "inactivo";

    setAccionCompetidorId(competidor.id);

    try {
      const competidorRef = doc(
        db,
        "competidores",
        competidor.id
      );

      const competidorSnap =
        await getDoc(competidorRef);

      if (
        !competidorSnap.exists() ||
        competidorSnap.data().empresaId !==
          empresaDestino
      ) {
        throw new Error(
          t(
            "El competidor no pertenece a la empresa actual.",
            "The competitor does not belong to the current company."
          )
        );
      }

      await setDoc(
        competidorRef,
        {
          estado: nuevoEstado,
          actualizado_en: serverTimestamp(),
        },
        { merge: true }
      );

      const datosActualizados =
        await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(
        datosActualizados.competidores
      );

      setProductos(
        datosActualizados.productos
      );

      if (
        editandoCompetidorId === competidor.id
      ) {
        cancelarEdicionCompetidor();
      }

      setMensajeCompetidor(
        nuevoEstado === "activo"
          ? t(
              "Competidor reactivado correctamente.",
              "Competitor reactivated successfully."
            )
          : t(
              "Competidor desactivado correctamente.",
              "Competitor deactivated successfully."
            )
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : t(
              "No fue posible cambiar el estado del competidor.",
              "The competitor status could not be changed."
            )
      );
    } finally {
      setAccionCompetidorId("");
    }
  }

  function iniciarEdicionProducto(
    producto: Producto
  ) {
    setError("");
    setMensajeProducto("");
    setEditandoCompetidorId("");

    setEditandoProductoId(producto.id);
    setNombreProductoEdicion(producto.nombre);
    setCategoriaProductoEdicion(
      producto.categoria ?? ""
    );

    setPrecioProductoEdicion(
      producto.precio === null ||
        producto.precio === undefined
        ? ""
        : String(producto.precio)
    );

    setCompetidorProductoEdicion(
      producto.competidorId
    );
  }

  function cancelarEdicionProducto() {
    setEditandoProductoId("");
    setNombreProductoEdicion("");
    setCategoriaProductoEdicion("");
    setPrecioProductoEdicion("");
    setCompetidorProductoEdicion("");
  }

  async function guardarEdicionProducto(
    evento: FormEvent<HTMLFormElement>
  ) {
    evento.preventDefault();

    setError("");
    setMensajeProducto("");

    if (!puedeGestionarProductos) {
      setError(
        t(
          "Tu rol no tiene permiso para editar productos.",
          "Your role does not have permission to edit products."
        )
      );
      return;
    }

    const empresaDestino = empresaDestinoActual();

    if (!empresaDestino || !editandoProductoId) {
      setError(
        t(
          "No hay un producto válido para editar.",
          "There is no valid product to edit."
        )
      );
      return;
    }

    const nombre = nombreProductoEdicion.trim();
    const categoria =
      categoriaProductoEdicion.trim();

    const competidorId =
      competidorProductoEdicion;

    if (!nombre || !categoria || !competidorId) {
      setError(
        t(
          "Nombre, categoría y competidor son obligatorios.",
          "Name, category and competitor are required."
        )
      );
      return;
    }

    let precio: number | null = null;

    if (precioProductoEdicion.trim() !== "") {
      precio = Number(precioProductoEdicion);

      if (!Number.isFinite(precio) || precio < 0) {
        setError(
          t(
            "El precio debe ser un número válido mayor o igual a 0.",
            "The price must be a valid number greater than or equal to 0."
          )
        );
        return;
      }
    }

    setAccionProductoId(editandoProductoId);

    try {
      const productoRef = doc(
        db,
        "productos",
        editandoProductoId
      );

      const productoSnap =
        await getDoc(productoRef);

      if (!productoSnap.exists()) {
        throw new Error(
          t(
            "El producto ya no existe.",
            "The product no longer exists."
          )
        );
      }

      const competidorActualId =
        productoSnap.data().competidorId;

      const [
        competidorActualSnap,
        competidorNuevoSnap,
      ] = await Promise.all([
        getDoc(
          doc(
            db,
            "competidores",
            competidorActualId
          )
        ),
        getDoc(
          doc(
            db,
            "competidores",
            competidorId
          )
        ),
      ]);

      if (
        !competidorActualSnap.exists() ||
        competidorActualSnap.data().empresaId !==
          empresaDestino ||
        !competidorNuevoSnap.exists() ||
        competidorNuevoSnap.data().empresaId !==
          empresaDestino
      ) {
        throw new Error(
          t(
            "El producto o el competidor seleccionado no pertenece a la empresa actual.",
            "The product or selected competitor does not belong to the current company."
          )
        );
      }

      await setDoc(
        productoRef,
        {
          nombre,
          categoria,
          precio,
          competidorId,
          actualizado_en: serverTimestamp(),
        },
        { merge: true }
      );

      const datosActualizados =
        await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(
        datosActualizados.competidores
      );

      setProductos(
        datosActualizados.productos
      );

      cancelarEdicionProducto();

      setMensajeProducto(
        t(
          "Producto actualizado correctamente.",
          "Product updated successfully."
        )
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : t(
              "No fue posible actualizar el producto.",
              "The product could not be updated."
            )
      );
    } finally {
      setAccionProductoId("");
    }
  }

  async function cambiarEstadoProducto(
    producto: Producto
  ) {
    setError("");
    setMensajeProducto("");

    if (!puedeGestionarProductos) {
      setError(
        t(
          "Tu rol no tiene permiso para cambiar el estado de productos.",
          "Your role does not have permission to change product status."
        )
      );
      return;
    }

    const empresaDestino = empresaDestinoActual();

    if (!empresaDestino) {
      return;
    }

    const nuevoEstado =
      producto.estado === "inactivo"
        ? "activo"
        : "inactivo";

    setAccionProductoId(producto.id);

    try {
      const productoRef = doc(
        db,
        "productos",
        producto.id
      );

      const productoSnap =
        await getDoc(productoRef);

      if (!productoSnap.exists()) {
        throw new Error(
          t(
            "El producto ya no existe.",
            "The product no longer exists."
          )
        );
      }

      const competidorId =
        productoSnap.data().competidorId;

      const competidorSnap = await getDoc(
        doc(
          db,
          "competidores",
          competidorId
        )
      );

      if (
        !competidorSnap.exists() ||
        competidorSnap.data().empresaId !==
          empresaDestino
      ) {
        throw new Error(
          t(
            "El producto no pertenece a la empresa actual.",
            "The product does not belong to the current company."
          )
        );
      }

      await setDoc(
        productoRef,
        {
          estado: nuevoEstado,
          actualizado_en: serverTimestamp(),
        },
        { merge: true }
      );

      const datosActualizados =
        await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(
        datosActualizados.competidores
      );

      setProductos(
        datosActualizados.productos
      );

      if (editandoProductoId === producto.id) {
        cancelarEdicionProducto();
      }

      setMensajeProducto(
        nuevoEstado === "activo"
          ? t(
              "Producto reactivado correctamente.",
              "Product reactivated successfully."
            )
          : t(
              "Producto desactivado correctamente.",
              "Product deactivated successfully."
            )
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? err.message
          : t(
              "No fue posible cambiar el estado del producto.",
              "The product status could not be changed."
            )
      );
    } finally {
      setAccionProductoId("");
    }
  }

  function descargarTexto(
    nombreArchivo: string,
    contenido: string,
    tipo: string
  ) {
    const blob = new Blob([contenido], { type: tipo });
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombreArchivo;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    URL.revokeObjectURL(url);
  }

  function descargarPlantillaCsv() {
    const competidor = competidores.find(
      (item) => item.id === competidorPlantillaId
    );

    if (!competidor) {
      setError(
        t(
          "Selecciona un competidor antes de descargar la plantilla.",
          "Select a competitor before downloading the template."
        )
      );
      return;
    }

    const cabecera =
      idioma === "es"
        ? "nombre,categoria,precio,competidorId,estado,origen,fuenteNombre,fuenteUrl,fechaConsulta"
        : "name,category,price,competitorId,status,origin,sourceName,sourceUrl,consultationDate";

    const fila =
      idioma === "es"
        ? `Producto de ejemplo,Salud animal,15990,${competidor.id},activo,manual,,,`
        : `Sample product,Animal health,15990,${competidor.id},active,manual,,,`;

    descargarTexto(
      idioma === "es" ? "productos-plantilla.csv" : "products-template.csv",
      `\uFEFF${cabecera}\n${fila}\n`,
      "text/csv;charset=utf-8"
    );
  }

  function descargarPlantillaJson() {
    const competidor = competidores.find(
      (item) => item.id === competidorPlantillaId
    );

    if (!competidor) {
      setError(
        t(
          "Selecciona un competidor antes de descargar la plantilla.",
          "Select a competitor before downloading the template."
        )
      );
      return;
    }

    const contenido = [
      {
        nombre: idioma === "es" ? "Producto de ejemplo" : "Sample product",
        categoria: idioma === "es" ? "Salud animal" : "Animal health",
        precio: 15990,
        competidorId: competidor.id,
        estado: idioma === "es" ? "activo" : "active",
        origen: "manual",
        fuenteNombre: null,
        fuenteUrl: null,
        fechaConsulta: null,
      },
    ];

    descargarTexto(
      idioma === "es" ? "productos-plantilla.json" : "products-template.json",
      JSON.stringify(contenido, null, 2),
      "application/json;charset=utf-8"
    );
  }

  async function copiarCompetidorId() {
    if (!competidorPlantillaId) {
      return;
    }

    try {
      await navigator.clipboard.writeText(competidorPlantillaId);
      setMensajeCsv(
        t(
          "ID del competidor copiado. Puedes pegarlo en la columna competidorId de tu Excel.",
          "Competitor ID copied. You can paste it into the competitorId column of your Excel file."
        )
      );
    } catch {
      setMensajeCsv(
        t(
          `ID del competidor: ${competidorPlantillaId}`,
          `Competitor ID: ${competidorPlantillaId}`
        )
      );
    }
  }

  async function importarProductosArchivo(
    evento: ChangeEvent<HTMLInputElement>
  ) {
    const archivo = evento.target.files?.[0];

    if (!archivo) {
      return;
    }

    setError("");
    setMensajeCsv("");

    if (!puedeGestionarProductos) {
      setError(t(
        "Tu rol no tiene permiso para importar productos.",
        "Your role does not have permission to import products."
      ));
      evento.target.value = "";
      return;
    }

    const extension =
      archivo.name.split(".").pop()?.toLowerCase();

    if (
      !extension ||
      !["csv", "xlsx", "json"].includes(extension)
    ) {
      setError(
        t(
          "Formato no soportado. Usa CSV, XLSX o JSON.",
          "Unsupported format. Use CSV, XLSX or JSON."
        )
      );
      evento.target.value = "";
      return;
    }

    const empresaDestino = esSuperadmin
      ? empresaSeleccionada
      : perfil?.empresaId ?? "";

    if (!empresaDestino) {
      setError(
        "No hay una empresa seleccionada para realizar la importación."
      );
      evento.target.value = "";
      return;
    }

    setImportandoCsv(true);

    try {
      const filas =
        await parsearArchivoProductos(
          archivo,
          idioma
        );

      if (filas.length > 450) {
        throw new Error(
          t(
            "El MVP admite un máximo de 450 productos por archivo.",
            "The MVP supports a maximum of 450 products per file."
          )
        );
      }

      const competidoresPermitidos = new Set(
        competidores.map((competidor) => competidor.id)
      );

      const competidoresCsv = [
        ...new Set(filas.map((fila) => fila.competidorId)),
      ];

      for (const competidorId of competidoresCsv) {
        if (!competidoresPermitidos.has(competidorId)) {
          throw new Error(
            `El competidor ${competidorId} no pertenece a la empresa actual.`
          );
        }

        const competidorRef = doc(
          db,
          "competidores",
          competidorId
        );

        const competidorSnap = await getDoc(competidorRef);

        if (
          !competidorSnap.exists() ||
          competidorSnap.data().empresaId !== empresaDestino
        ) {
          throw new Error(
            `El competidor ${competidorId} no pertenece al tenant seleccionado.`
          );
        }
      }

      // Todas las filas se validan ANTES de escribir.
      // Se usa un único batch para que la carga del MVP sea atómica.
      const batch = writeBatch(db);

      filas.forEach((fila) => {
        const productoRef = doc(collection(db, "productos"));

        batch.set(productoRef, {
          id: productoRef.id,
          nombre: fila.nombre,
          categoria: fila.categoria,
          precio: fila.precio,
          competidorId: fila.competidorId,
          estado: fila.estado,

          origen: fila.origen,
          fuenteNombre: fila.fuenteNombre,
          fuenteUrl: fila.fuenteUrl,
          fechaConsulta: fila.fechaConsulta,
          moneda: fila.moneda,
          presentacionPrecio: fila.presentacionPrecio,
          fuentePrecioNombre: fila.fuentePrecioNombre,
          fuentePrecioUrl: fila.fuentePrecioUrl,
          fechaPrecio: fila.fechaPrecio,
          precioTipo: fila.precioTipo,

          creado_en: serverTimestamp(),
        });
      });

      await batch.commit();

      const datosActualizados =
        await obtenerDatosEmpresa(empresaDestino);

      setCompetidores(datosActualizados.competidores);
      setProductos(datosActualizados.productos);

      setMensajeCsv(
        `Carga batch completada: ${filas.length} producto${
          filas.length === 1 ? "" : "s"
        } importado${filas.length === 1 ? "" : "s"} correctamente.`
      );
    } catch (err) {
      console.error(err);

      setError(
        err instanceof Error
          ? t(
              `No se pudo importar el archivo: ${err.message}`,
              `The file could not be imported: ${err.message}`
            )
          : t(
              "No se pudo importar el archivo.",
              "The file could not be imported."
            )
      );
    } finally {
      setImportandoCsv(false);
      evento.target.value = "";
    }
  }

  async function cerrarSesion() {
    await signOut(auth);
    router.replace("/login");
  }

  if (cargando) {
    return <DashboardSkeleton />;
  }

  const competidoresWeb = competidores.filter(
    (competidor) => competidor.origen === "web"
  ).length;

  const productosWeb = productos.filter(
    (producto) => producto.origen === "web"
  ).length;

  const pendientesValidacion = competidores.filter(
    (competidor) =>
      (competidor.estadoValidacion ?? "pendiente") === "pendiente"
  ).length;

  const fuentesWeb = new Set(
    [...competidores, ...productos]
      .filter(
        (registro) =>
          registro.origen === "web" &&
          registro.fuenteNombre
      )
      .map((registro) => registro.fuenteNombre)
  ).size;

  const registrosMercado = [
    ...competidores,
    ...productos,
  ];

  const registrosTrazables = registrosMercado.filter(
    (registro) =>
      registro.origen === "web" &&
      Boolean(registro.fuenteUrl) &&
      Boolean(registro.fechaConsulta)
  ).length;

  const coberturaTrazabilidad =
    registrosMercado.length === 0
      ? 0
      : Math.round(
          (registrosTrazables / registrosMercado.length) * 100
        );

  const fechasConsulta = registrosMercado
    .map((registro) => registro.fechaConsulta)
    .filter(
      (fecha): fecha is string =>
        Boolean(fecha)
    )
    .sort();

  const ultimaConsulta =
    fechasConsulta.length > 0
      ? fechasConsulta[fechasConsulta.length - 1]
      : null;

  const productosConPrecio = productos.filter(
    (producto) =>
      typeof producto.precio === "number" &&
      Number.isFinite(producto.precio)
  ).length;

  const coberturaPrecios =
    productos.length === 0
      ? 0
      : Math.round(
          (productosConPrecio / productos.length) * 100
        );

  const fuentesPrecio = new Set(
    productos
      .map((producto) => producto.fuentePrecioNombre)
      .filter(
        (fuente): fuente is string =>
          Boolean(fuente)
      )
  ).size;

  const textoCompetidor = busquedaCompetidor.trim().toLowerCase();

  const competidoresFiltrados = competidores.filter((competidor) => {
    const coincideBusqueda =
      !textoCompetidor ||
      competidor.nombre.toLowerCase().includes(textoCompetidor) ||
      (competidor.tipo ?? "").toLowerCase().includes(textoCompetidor);

    const coincideEstado =
      filtroEstadoCompetidor === "todos" ||
      competidor.estado === filtroEstadoCompetidor;

    return coincideBusqueda && coincideEstado;
  });

  const totalPaginasCompetidores = Math.max(
    1,
    Math.ceil(competidoresFiltrados.length / REGISTROS_POR_PAGINA)
  );

  const paginaCompetidoresActual = Math.min(
    paginaCompetidores,
    totalPaginasCompetidores
  );

  const competidoresPagina = competidoresFiltrados.slice(
    (paginaCompetidoresActual - 1) * REGISTROS_POR_PAGINA,
    paginaCompetidoresActual * REGISTROS_POR_PAGINA
  );

  const textoProducto = busquedaProducto.trim().toLowerCase();

  const productosFiltrados = productos.filter((producto) => {
    const nombreCompetidor =
      competidores.find(
        (competidor) => competidor.id === producto.competidorId
      )?.nombre ?? "";

    const coincideBusqueda =
      !textoProducto ||
      producto.nombre.toLowerCase().includes(textoProducto) ||
      (producto.categoria ?? "").toLowerCase().includes(textoProducto) ||
      nombreCompetidor.toLowerCase().includes(textoProducto) ||
      (producto.fuenteNombre ?? "")
        .toLowerCase()
        .includes(textoProducto);

    const coincideEstado =
      filtroEstadoProducto === "todos" ||
      producto.estado === filtroEstadoProducto;

    return coincideBusqueda && coincideEstado;
  });

  const totalPaginasProductos = Math.max(
    1,
    Math.ceil(productosFiltrados.length / REGISTROS_POR_PAGINA)
  );

  const paginaProductosActual = Math.min(
    paginaProductos,
    totalPaginasProductos
  );

  const productosPagina = productosFiltrados.slice(
    (paginaProductosActual - 1) * REGISTROS_POR_PAGINA,
    paginaProductosActual * REGISTROS_POR_PAGINA
  );

  const tarjeta = {
    background: "#fff",
    padding: "24px",
    borderRadius: "12px",
    marginBottom: "20px",
  };
  const empresaActualId = empresaDestinoActual();
  const empresaActualNombre = empresas.find((empresa) => empresa.id === empresaActualId)?.nombre ?? empresaActualId;
  const operacionEnCurso = Boolean(cargandoDatos || guardandoCompetidor || guardandoProducto || importandoCsv || accionCompetidorId || accionProductoId);
  const titulos = {
    resumen: t("Resumen de mercado", "Market overview"),
    competidores: t("Competidores", "Competitors"),
    productos: t("Catálogo de productos", "Product catalog"),
    importacion: t("Importación de productos", "Product import"),
  };
  const rolVisible = perfil?.rol === "superadmin" ? "Superadmin" : perfil?.rol === "admin" ? t("Administrador", "Administrator") : perfil?.rol === "gerencia" ? t("Gerencia", "Management") : perfil?.rol === "comercial" ? t("Comercial", "Sales") : perfil?.rol;

  return (
    <main className={styles.dashboardShell}>
      <div className={styles.dashboardContainer}>
        <header className={styles.topbar}>
          <div className={styles.brandLockup}>
            <span className={styles.brandMark} aria-hidden="true">EI</span>
            <div>
              <h1>Enci-Intel</h1>
              <p>{t("Inteligencia de mercado", "Market intelligence")}</p>
            </div>
          </div>
          <div className={styles.topbarActions}>
            <span className={styles.roleLabel}>{rolVisible}</span>
            <SelectorIdioma idioma={idioma} onChange={cambiarIdioma} />
            <button type="button" onClick={cerrarSesion} className={styles.logoutButton}>
              {t("Cerrar sesión", "Sign out")}
            </button>
          </div>
        </header>

        <div className={styles.workspace}>
          <aside className={styles.sidebar}>
            <div className={styles.sidebarBrand}>
              <span>ENCI-INTEL</span>
            </div>

            <div className={styles.sidebarTitle}>
              {t("Navegación", "Navigation")}
            </div>

            <button
              type="button"
              className={
                seccionActiva === "resumen"
                  ? styles.navButtonActive
                  : styles.navButton
              }
              aria-current={seccionActiva === "resumen" ? "page" : undefined}
              onClick={() => setSeccionActiva("resumen")}
            >
              {t("Resumen", "Overview")}
            </button>

            <button
              type="button"
              className={
                seccionActiva === "competidores"
                  ? styles.navButtonActive
                  : styles.navButton
              }
              aria-current={seccionActiva === "competidores" ? "page" : undefined}
              onClick={() => setSeccionActiva("competidores")}
            >
              {t("Competidores", "Competitors")}
              <span className={styles.navCounter}>
                {competidores.length}
              </span>
            </button>

            <button
              type="button"
              className={
                seccionActiva === "productos"
                  ? styles.navButtonActive
                  : styles.navButton
              }
              aria-current={seccionActiva === "productos" ? "page" : undefined}
              onClick={() => setSeccionActiva("productos")}
            >
              {t("Productos", "Products")}
              <span className={styles.navCounter}>
                {productos.length}
              </span>
            </button>

            {puedeGestionarProductos && (
              <button
                type="button"
                className={
                  seccionActiva === "importacion"
                    ? styles.navButtonActive
                    : styles.navButton
                }
                aria-current={seccionActiva === "importacion" ? "page" : undefined}
              onClick={() => setSeccionActiva("importacion")}
              >
                {t("Importación", "Import")}
              </button>
            )}

            <div className={styles.sidebarInfo}>
              <span>{t("Empresa actual", "Current company")}</span>
              <strong>
                {empresaActualNombre || t("Sin seleccionar", "Not selected")}
              </strong>

              <span>{t("Rol", "Role")}</span>
              <strong>{rolVisible}</strong>
            </div>
          </aside>

          <div className={styles.contentArea}>
            <div className={styles.pageHeading}>
              <div>
                <span className={styles.eyebrow}>{esSuperadmin ? t("Administración de plataforma", "Platform administration") : t("Espacio de trabajo", "Workspace")}</span>
                <h2>{titulos[seccionActiva]}</h2>
                <p>{empresaActualNombre || t("Sin empresa seleccionada", "No company selected")}</p>
              </div>
              {esSuperadmin && (
                <div className={styles.tenantSwitcher}>
                  <label htmlFor="empresa">{t("Empresa en consulta", "Company in view")}</label>
                  <select id="empresa" value={empresaSeleccionada} disabled={operacionEnCurso || empresas.length === 0} onChange={(e) => void cambiarEmpresa(e.target.value)}>
                    {empresas.length === 0 && <option value="">{t("Sin empresas", "No companies")}</option>}
                    {empresas.map((empresa) => <option key={empresa.id} value={empresa.id}>{empresa.nombre}</option>)}
                  </select>
                </div>
              )}
            </div>
            {esSuperadmin && seccionActiva === "resumen" && (
              <section className={styles.tenantPanel} aria-label={t("Empresas de la plataforma", "Platform companies")}>
                <div className={styles.tenantPanelHeading}>
                  <div>
                    <h3>{t("Empresas de la plataforma", "Platform companies")}</h3>
                    <p>{t("Selecciona una empresa para consultar sus indicadores y registros.", "Select a company to view its metrics and records.")}</p>
                  </div>
                  <span className={styles.sectionCount}>{empresas.length} {t("empresas", "companies")}</span>
                </div>
                <div className={styles.tenantGrid}>
                  {empresas.map((empresa) => (
                    <button key={empresa.id} type="button" aria-pressed={empresaSeleccionada === empresa.id} disabled={operacionEnCurso} onClick={() => void cambiarEmpresa(empresa.id)} className={`${styles.tenantCard} ${empresaSeleccionada === empresa.id ? styles.tenantCardSelected : ""}`}>
                      <strong>{empresa.nombre}</strong>
                      <span className={styles.tenantId}>{empresa.id}</span>
                      <span>{empresa.estado === "activo" ? t("Activa", "Active") : empresa.estado === "inactivo" ? t("Inactiva", "Inactive") : t("Estado sin definir", "Status undefined")}</span>
                      <span className={styles.tenantCardAction}>{empresaSeleccionada === empresa.id ? t("En consulta", "In view") : t("Consultar empresa →", "View company →")}</span>
                    </button>
                  ))}
                  {empresas.length === 0 && <p className={styles.emptyState}>{t("No hay empresas registradas.", "No companies registered.")}</p>}
                </div>
              </section>
            )}

            {error && (
              <section
                className={styles.errorCard}
                role="alert"
                style={{
                  ...tarjeta,
                  background: "#fff3f3",
                }}
              >
                {error}
              </section>
            )}

            {cargandoDatos ? <TableSkeleton /> : (
            <div key={empresaActualId} aria-busy={cargandoDatos}>
            {seccionActiva === "resumen" && (
              <>

        <div className={styles.scopeHeading}>
          <h3>{t("Indicadores de la empresa", "Company metrics")}</h3>
          <span>{empresaActualNombre}</span>
        </div>
        <section className={styles.metricsGrid}>
          <article className={styles.metricCard}>
            <div className={styles.metricLabel}>
              {t("Competidores monitoreados", "Monitored competitors")}
            </div>

            <div className={styles.metricValue}>
              {competidores.length}
            </div>

            <div className={styles.metricSubtext}>
              {t(
                `${competidoresWeb} obtenidos desde fuentes web`,
                `${competidoresWeb} obtained from web sources`
              )}
            </div>
          </article>

          <article className={styles.metricCard}>
            <div className={styles.metricLabel}>
              {t("Productos registrados", "Registered products")}
            </div>

            <div className={styles.metricValue}>
              {productos.length}
            </div>

            <div className={styles.metricSubtext}>
              {t(
                `${productosWeb} con origen web`,
                `${productosWeb} from web sources`
              )}
            </div>
          </article>

          <article className={styles.metricCard}>
            <div className={styles.metricLabel}>
              {t("Fuentes web", "Web sources")}
            </div>

            <div className={styles.metricValue}>
              {fuentesWeb}
            </div>

            <div className={styles.metricSubtext}>
              {t(
                "Fuentes declaradas en los registros",
                "Sources declared in records"
              )}
            </div>
          </article>

          <article className={styles.metricCard}>
            <div className={styles.metricLabel}>
              {t(
                "Pendientes de validación",
                "Pending validation"
              )}
            </div>

            <div className={styles.metricValue}>
              {pendientesValidacion}
            </div>

            <div className={styles.metricSubtext}>
              {t(
                "Requieren validación del negocio",
                "Require business validation"
              )}
            </div>
          </article>
        </section>

        <section className={styles.intelligenceGrid}>
          <article className={styles.intelligenceCard}>
            <div className={styles.intelligenceHeader}>
              <div>
                <span className={styles.eyebrow}>
                  {t(
                    "Calidad de información",
                    "Information quality"
                  )}
                </span>

                <h2>
                  {t(
                    "Cobertura de datos",
                    "Data coverage"
                  )}
                </h2>
              </div>

              <span className={styles.coverageValue}>
                {coberturaTrazabilidad}%
              </span>
            </div>

            <div className={styles.coverageTrack}>
              <div
                className={styles.coverageBar}
                style={{
                  width: `${coberturaTrazabilidad}%`,
                }}
              />
            </div>

            <div className={styles.coverageDetails}>
              <div>
                <strong>{registrosTrazables}</strong>
                <span>
                  {t(
                    "registros trazables",
                    "traceable records"
                  )}
                </span>
              </div>

              <div>
                <strong>{competidoresWeb}</strong>
                <span>
                  {t(
                    "competidores desde web",
                    "competitors from web"
                  )}
                </span>
              </div>

              <div>
                <strong>{productosWeb}</strong>
                <span>
                  {t(
                    "productos desde web",
                    "products from web"
                  )}
                </span>
              </div>

              <div>
                <strong>
                  {productosConPrecio} / {productos.length}
                </strong>
                <span>
                  {t(
                    `productos con precio (${coberturaPrecios}%)`,
                    `products with price (${coberturaPrecios}%)`
                  )}
                </span>
              </div>

              <div>
                <strong>{fuentesPrecio}</strong>
                <span>
                  {t(
                    "fuentes comerciales de precio",
                    "commercial price sources"
                  )}
                </span>
              </div>

              <div>
                <strong>{ultimaConsulta ?? "—"}</strong>
                <span>
                  {t(
                    "última consulta",
                    "last consultation"
                  )}
                </span>
              </div>
            </div>
          </article>

          <article className={styles.intelligenceCard}>
            <div className={styles.intelligenceHeader}>
              <div>
                <span className={styles.eyebrow}>
                  {t(
                    "Inteligencia competitiva",
                    "Competitive intelligence"
                  )}
                </span>

                <h2>
                  {t(
                    "Competidores monitoreados",
                    "Monitored competitors"
                  )}
                </h2>
              </div>

              <span className={styles.sectionCount}>
                {competidores.length}
              </span>
            </div>

            {competidores.length === 0 ? (
              <p className={styles.emptyState}>
                {t(
                  "No existen competidores monitoreados.",
                  "There are no monitored competitors."
                )}
              </p>
            ) : (
              <div className={styles.monitoredList}>
                {competidores.map((competidor) => (
                  <div
                    key={competidor.id}
                    className={styles.monitoredRow}
                  >
                    <div className={styles.monitoredInfo}>
                      <strong>{competidor.nombre}</strong>

                      <span>
                        {competidor.tipo ??
                          t(
                            "Sin tipo definido",
                            "No type defined"
                          )}
                      </span>
                    </div>

                    <span
                      className={
                        competidor.estadoValidacion === "validado"
                          ? styles.validationApproved
                          : competidor.estadoValidacion === "descartado"
                          ? styles.validationRejected
                          : styles.validationPending
                      }
                    >
                      {competidor.estadoValidacion === "validado"
                        ? t("Validado", "Validated")
                        : competidor.estadoValidacion === "descartado"
                        ? t("Descartado", "Rejected")
                        : t("Pendiente", "Pending")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </article>
        </section>

        <section
          className={styles.sessionCard}
          style={tarjeta}
        >
          <h2>{t("Sesión activa", "Active session")}</h2>
          <p><strong>{t("Usuario", "User")}:</strong> {usuario?.email}</p>
          <p>
            <strong>{t("Empresa", "Company")}:</strong>{" "}
            {empresaActualNombre}
          </p>
          <p><strong>{t("Rol", "Role")}:</strong> {perfil?.rol}</p>
        </section>

              </>
            )}

            {seccionActiva === "competidores" && (
        <section
          className={styles.sectionCard}
          style={tarjeta}
        >
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.eyebrow}>
                {t("Gestión", "Management")}
              </span>
              <h2>
                    {t("Competidores", "Competitors")}
                {esSuperadmin && empresaActualNombre ? ` · ${empresaActualNombre}` : ""}
              </h2>
            </div>

            <span className={styles.sectionCount}>
              {competidores.length}{" "}
              {t("registros", "records")}
            </span>
          </div>

          {puedeGestionarCompetidores && (
            <details className={styles.managementPanel}>
              <summary className={styles.managementSummary}>
                {t("Nuevo competidor", "New competitor")}
              </summary>

            <form
              onSubmit={crearCompetidor}
              style={{
                padding: "18px",
                marginBottom: "22px",
                border: "1px solid #e5e5e5",
                borderRadius: "10px",
                background: "#fafafa",
              }}
            >
              <h3 style={{ marginTop: 0 }}>
                {t("Agregar competidor", "Add competitor")}
              </h3>

              <p style={{ color: "#666" }}>
                {t("Empresa destino", "Target company")}:{" "}
                <strong>
                  {empresaActualNombre}
                </strong>
              </p>

              <label
                htmlFor="nombreCompetidor"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t("Nombre", "Name")}
              </label>

              <input
                id="nombreCompetidor"
                value={nombreCompetidor}
                onChange={(e) => setNombreCompetidor(e.target.value)}
                placeholder="Ej: Competidor XYZ"
                disabled={guardandoCompetidor}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              />

              <label
                htmlFor="tipoCompetidor"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t("Tipo", "Type")}
              </label>

              <input
                id="tipoCompetidor"
                value={tipoCompetidor}
                onChange={(e) => setTipoCompetidor(e.target.value)}
                disabled={guardandoCompetidor}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              />

              <label
                htmlFor="origenCompetidor"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t("Origen del dato", "Data source")}
              </label>

              <select
                id="origenCompetidor"
                value={origenCompetidor}
                onChange={(e) =>
                  setOrigenCompetidor(
                    e.target.value as
                      | "manual"
                      | "web"
                      | "integracion"
                  )
                }
                disabled={guardandoCompetidor}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              >
                <option value="manual">
                  {t("Manual", "Manual")}
                </option>
                <option value="web">
                  Web
                </option>
                <option value="integracion">
                  {t("Integración", "Integration")}
                </option>
              </select>

              {origenCompetidor !== "manual" && (
                <>
                  <label
                    htmlFor="fuenteNombreCompetidor"
                    style={{
                      display: "block",
                      marginBottom: "6px",
                    }}
                  >
                    {t("Nombre de la fuente", "Source name")}
                  </label>

                  <input
                    id="fuenteNombreCompetidor"
                    value={fuenteNombreCompetidor}
                    onChange={(e) =>
                      setFuenteNombreCompetidor(
                        e.target.value
                      )
                    }
                    placeholder={t(
                      "Ej: Sitio oficial Veterquimica",
                      "E.g. Official Veterquimica website"
                    )}
                    disabled={guardandoCompetidor}
                    style={{
                      width: "100%",
                      padding: "10px",
                      marginBottom: "14px",
                      border: "1px solid #ccc",
                      borderRadius: "8px",
                      boxSizing: "border-box",
                    }}
                  />

                  <label
                    htmlFor="fuenteUrlCompetidor"
                    style={{
                      display: "block",
                      marginBottom: "6px",
                    }}
                  >
                    {t("URL de la fuente", "Source URL")}
                  </label>

                  <input
                    id="fuenteUrlCompetidor"
                    type="url"
                    value={fuenteUrlCompetidor}
                    onChange={(e) =>
                      setFuenteUrlCompetidor(e.target.value)
                    }
                    placeholder="https://..."
                    disabled={guardandoCompetidor}
                    style={{
                      width: "100%",
                      padding: "10px",
                      marginBottom: "14px",
                      border: "1px solid #ccc",
                      borderRadius: "8px",
                      boxSizing: "border-box",
                    }}
                  />

                  <label
                    htmlFor="fechaConsultaCompetidor"
                    style={{
                      display: "block",
                      marginBottom: "6px",
                    }}
                  >
                    {t(
                      "Fecha de consulta",
                      "Consultation date"
                    )}
                  </label>

                  <input
                    id="fechaConsultaCompetidor"
                    type="date"
                    value={fechaConsultaCompetidor}
                    onChange={(e) =>
                      setFechaConsultaCompetidor(
                        e.target.value
                      )
                    }
                    disabled={guardandoCompetidor}
                    style={{
                      width: "100%",
                      padding: "10px",
                      marginBottom: "14px",
                      border: "1px solid #ccc",
                      borderRadius: "8px",
                      boxSizing: "border-box",
                    }}
                  />

                  <p
                    style={{
                      marginTop: "-4px",
                      marginBottom: "16px",
                      color: "#68756f",
                      fontSize: "12px",
                    }}
                  >
                    {t(
                      "El registro quedará pendiente hasta que sea validado como competidor.",
                      "The record will remain pending until it is validated as a competitor."
                    )}
                  </p>
                </>
              )}

              <button
                type="submit"
                disabled={guardandoCompetidor}
                style={{
                  padding: "10px 18px",
                  border: "none",
                  borderRadius: "8px",
                  background: "#111",
                  color: "#fff",
                  cursor: guardandoCompetidor ? "wait" : "pointer",
                  fontWeight: 600,
                }}
              >
                {guardandoCompetidor
                  ? t("Guardando...", "Saving...")
                  : t("Agregar competidor", "Add competitor")}
              </button>

              {mensajeCompetidor && (
                <p role="status" style={{ marginBottom: 0, color: "#176b35" }}>
                  {mensajeCompetidor}
                </p>
              )}
            </form>
            </details>
          )}

          <div className={styles.toolbar}>
            <input
              className={styles.searchInput}
              aria-label={t("Buscar competidor", "Search competitor")}
              value={busquedaCompetidor}
              onChange={(e) => {
                setBusquedaCompetidor(e.target.value);
                setPaginaCompetidores(1);
              }}
              placeholder={t(
                "Buscar competidor...",
                "Search competitor..."
              )}
            />

            <select
              className={styles.filterSelect}
              aria-label={t("Estado de competidores", "Competitor status")}
              value={filtroEstadoCompetidor}
              onChange={(e) => {
                setFiltroEstadoCompetidor(e.target.value);
                setPaginaCompetidores(1);
              }}
            >
              <option value="todos">
                {t("Todos los estados", "All statuses")}
              </option>
              <option value="activo">
                {t("Activos", "Active")}
              </option>
              <option value="inactivo">
                {t("Inactivos", "Inactive")}
              </option>
            </select>
          </div>

          {cargandoDatos ? (
            <TableSkeleton />
          ) : competidoresFiltrados.length === 0 ? (
            <p className={styles.emptyState}>
              {t(
                "No se encontraron competidores.",
                "No competitors were found."
              )}
            </p>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>{t("Nombre", "Name")}</th>
                      <th>{t("Tipo", "Type")}</th>
                      <th>{t("Estado", "Status")}</th>
                      <th>{t("Origen", "Source")}</th>
                      <th>{t("Validación", "Validation")}</th>
                      {puedeGestionarCompetidores && (
                        <th>{t("Acciones", "Actions")}</th>
                      )}
                    </tr>
                  </thead>

                  <tbody>
                    {competidoresPagina.map((competidor) =>
                      editandoCompetidorId === competidor.id ? (
                        <tr key={competidor.id}>
                          <td
                            colSpan={
                              puedeGestionarCompetidores ? 6 : 5
                            }
                          >
                            <form
                              className={styles.inlineEdit}
                              onSubmit={guardarEdicionCompetidor}
                            >
                              <div>
                                <label>{t("Nombre", "Name")}</label>
                                <input
                                  value={nombreCompetidorEdicion}
                                  onChange={(e) =>
                                    setNombreCompetidorEdicion(
                                      e.target.value
                                    )
                                  }
                                />
                              </div>

                              <div>
                                <label>{t("Tipo", "Type")}</label>
                                <input
                                  value={tipoCompetidorEdicion}
                                  onChange={(e) =>
                                    setTipoCompetidorEdicion(
                                      e.target.value
                                    )
                                  }
                                />
                              </div>

                              <div>
                                <label>
                                  {t("Validación", "Validation")}
                                </label>

                                <select
                                  value={
                                    estadoValidacionCompetidorEdicion
                                  }
                                  onChange={(e) =>
                                    setEstadoValidacionCompetidorEdicion(
                                      e.target.value as
                                        | "pendiente"
                                        | "validado"
                                        | "descartado"
                                    )
                                  }
                                >
                                  <option value="pendiente">
                                    {t("Pendiente", "Pending")}
                                  </option>

                                  <option value="validado">
                                    {t("Validado", "Validated")}
                                  </option>

                                  <option value="descartado">
                                    {t("Descartado", "Rejected")}
                                  </option>
                                </select>
                              </div>

                              <div className={styles.inlineActions}>
                                <button
                                  className={styles.primaryButton}
                                  type="submit"
                                  disabled={
                                    accionCompetidorId === competidor.id
                                  }
                                >
                                  {t("Guardar", "Save")}
                                </button>

                                <button
                                  className={styles.secondaryButton}
                                  type="button"
                                  onClick={cancelarEdicionCompetidor}
                                >
                                  {t("Cancelar", "Cancel")}
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      ) : (
                        <tr key={competidor.id}>
                          <td className={styles.nameCell}>
                            {competidor.nombre}
                          </td>

                          <td>
                            {competidor.tipo ??
                              t("Sin definir", "Not defined")}
                          </td>

                          <td>
                            <span
                              className={
                                competidor.estado === "activo"
                                  ? styles.badgeActive
                                  : competidor.estado === "inactivo"
                                  ? styles.badgeInactive
                                  : styles.badgeNeutral
                              }
                            >
                              {competidor.estado === "activo"
                                ? t("Activo", "Active")
                                : competidor.estado === "inactivo"
                                ? t("Inactivo", "Inactive")
                                : t("Sin definir", "Not defined")}
                            </span>
                          </td>

                          <td className={styles.sourceCell}>
                            <span
                              className={
                                competidor.origen === "web"
                                  ? styles.sourceBadgeWeb
                                  : competidor.origen === "integracion"
                                  ? styles.sourceBadgeIntegration
                                  : styles.sourceBadgeManual
                              }
                            >
                              {competidor.origen === "web"
                                ? "WEB"
                                : competidor.origen === "integracion"
                                ? t("INTEGRACIÓN", "INTEGRATION")
                                : t("MANUAL", "MANUAL")}
                            </span>

                            {competidor.fuenteNombre && (
                              <span className={styles.sourceName}>
                                {competidor.fuenteNombre}
                              </span>
                            )}

                            {competidor.fechaConsulta && (
                              <span className={styles.sourceDate}>
                                {competidor.fechaConsulta}
                              </span>
                            )}

                            {competidor.fuenteUrl && (
                              <a
                                className={styles.sourceLink}
                                href={competidor.fuenteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {t("Ver fuente", "View source")}
                              </a>
                            )}
                          </td>

                          <td>
                            <span
                              className={
                                competidor.estadoValidacion === "validado"
                                  ? styles.validationApproved
                                  : competidor.estadoValidacion === "descartado"
                                  ? styles.validationRejected
                                  : styles.validationPending
                              }
                            >
                              {competidor.estadoValidacion === "validado"
                                ? t("Validado", "Validated")
                                : competidor.estadoValidacion === "descartado"
                                ? t("Descartado", "Rejected")
                                : t("Pendiente", "Pending")}
                            </span>
                          </td>

                          {puedeGestionarCompetidores && (
                            <td>
                              <div className={styles.actions}>
                                <button
                                  className={styles.secondaryButton}
                                  type="button"
                                  onClick={() =>
                                    iniciarEdicionCompetidor(
                                      competidor
                                    )
                                  }
                                >
                                  {t("Editar", "Edit")}
                                </button>

                                <button
                                  className={
                                    competidor.estado === "inactivo"
                                      ? styles.reactivateButton
                                      : styles.dangerButton
                                  }
                                  type="button"
                                  disabled={
                                    accionCompetidorId === competidor.id
                                  }
                                  onClick={() =>
                                    cambiarEstadoCompetidor(
                                      competidor
                                    )
                                  }
                                >
                                  {competidor.estado === "inactivo"
                                    ? t("Reactivar", "Reactivate")
                                    : t("Desactivar", "Deactivate")}
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              <div className={styles.pagination}>
                <span>
                  {t("Mostrando", "Showing")}{" "}
                  {(paginaCompetidoresActual - 1) *
                    REGISTROS_POR_PAGINA +
                    1}
                  –
                  {Math.min(
                    paginaCompetidoresActual *
                      REGISTROS_POR_PAGINA,
                    competidoresFiltrados.length
                  )}{" "}
                  {t("de", "of")}{" "}
                  {competidoresFiltrados.length}
                </span>

                <div className={styles.paginationControls}>
                  <button
                    type="button"
                    disabled={paginaCompetidoresActual <= 1}
                    onClick={() =>
                      setPaginaCompetidores(
                        Math.max(
                          1,
                          paginaCompetidoresActual - 1
                        )
                      )
                    }
                  >
                    {t("Anterior", "Previous")}
                  </button>

                  <strong>
                    {paginaCompetidoresActual} /{" "}
                    {totalPaginasCompetidores}
                  </strong>

                  <button
                    type="button"
                    disabled={
                      paginaCompetidoresActual >=
                      totalPaginasCompetidores
                    }
                    onClick={() =>
                      setPaginaCompetidores(
                        Math.min(
                          totalPaginasCompetidores,
                          paginaCompetidoresActual + 1
                        )
                      )
                    }
                  >
                    {t("Siguiente", "Next")}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
            )}

            {seccionActiva === "productos" && (
        <section
          className={styles.sectionCard}
          style={{ ...tarjeta, marginBottom: 0 }}
        >
          <div className={styles.sectionHeader}>
            <div>
              <span className={styles.eyebrow}>
                {t("Catálogo", "Catalog")}
              </span>
              <h2>{t("Productos", "Products")}</h2>
            </div>

            <span className={styles.sectionCount}>
              {productos.length}{" "}
              {t("registros", "records")}
            </span>
          </div>



          {puedeGestionarProductos && (
            <details className={styles.managementPanel}>
              <summary className={styles.managementSummary}>
                {t("Nuevo producto", "New product")}
              </summary>

            <form
              onSubmit={crearProducto}
              style={{
                padding: "18px",
                marginBottom: "22px",
                border: "1px solid #e5e5e5",
                borderRadius: "10px",
                background: "#fafafa",
              }}
            >
              <h3 style={{ marginTop: 0 }}>
                {t("Agregar producto", "Add product")}
              </h3>

              <p style={{ color: "#666" }}>
                {t("Empresa destino", "Target company")}:{" "}
                <strong>
                  {empresaActualNombre}
                </strong>
              </p>

              <label
                htmlFor="nombreProducto"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t("Nombre", "Name")}
              </label>

              <input
                id="nombreProducto"
                value={nombreProducto}
                onChange={(e) => setNombreProducto(e.target.value)}
                placeholder="Ej: Producto veterinario"
                disabled={guardandoProducto}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              />

              <label
                htmlFor="categoriaProducto"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t("Categoría", "Category")}
              </label>

              <input
                id="categoriaProducto"
                value={categoriaProducto}
                onChange={(e) => setCategoriaProducto(e.target.value)}
                placeholder="Ej: Antiparasitario"
                disabled={guardandoProducto}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              />

              <label
                htmlFor="precioProducto"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t(
                  "Precio CLP (opcional)",
                  "CLP price (optional)"
                )}
              </label>

              <input
                id="precioProducto"
                type="number"
                min="0"
                step="1"
                value={precioProducto}
                onChange={(e) => setPrecioProducto(e.target.value)}
                placeholder="Ej: 19990"
                disabled={guardandoProducto}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              />

              <label
                htmlFor="competidorProducto"
                style={{ display: "block", marginBottom: "6px" }}
              >
                {t("Competidor", "Competitor")}
              </label>

              <select
                id="competidorProducto"
                value={competidorProducto}
                onChange={(e) => setCompetidorProducto(e.target.value)}
                disabled={guardandoProducto || competidores.length === 0}
                style={{
                  width: "100%",
                  padding: "10px",
                  marginBottom: "14px",
                  border: "1px solid #ccc",
                  borderRadius: "8px",
                  boxSizing: "border-box",
                }}
              >
                <option value="">
                  {t(
                    "Seleccionar competidor",
                    "Select competitor"
                  )}
                </option>

                {competidores.map((competidor) => (
                  <option key={competidor.id} value={competidor.id}>
                    {competidor.nombre}
                  </option>
                ))}
              </select>

              {competidores.length === 0 && (
                <p style={{ color: "#666" }}>
                  {t(
                    "Primero debes registrar un competidor para esta empresa.",
                    "You must first register a competitor for this company."
                  )}
                </p>
              )}

              <button
                type="submit"
                disabled={guardandoProducto || competidores.length === 0}
                style={{
                  padding: "10px 18px",
                  border: "none",
                  borderRadius: "8px",
                  background: "#111",
                  color: "#fff",
                  cursor:
                    guardandoProducto || competidores.length === 0
                      ? "not-allowed"
                      : "pointer",
                  fontWeight: 600,
                }}
              >
                {guardandoProducto
                  ? t("Guardando...", "Saving...")
                  : t("Agregar producto", "Add product")}
              </button>

              {mensajeProducto && (
                <p role="status" style={{ marginBottom: 0, color: "#176b35" }}>
                  {mensajeProducto}
                </p>
              )}
            </form>
            </details>
          )}

          <div className={styles.toolbar}>
            <input
              className={styles.searchInput}
              aria-label={t("Buscar producto", "Search product")}
              value={busquedaProducto}
              onChange={(e) => {
                setBusquedaProducto(e.target.value);
                setPaginaProductos(1);
              }}
              placeholder={t(
                "Buscar producto...",
                "Search product..."
              )}
            />

            <select
              className={styles.filterSelect}
              aria-label={t("Estado de productos", "Product status")}
              value={filtroEstadoProducto}
              onChange={(e) => {
                setFiltroEstadoProducto(e.target.value);
                setPaginaProductos(1);
              }}
            >
              <option value="todos">
                {t("Todos los estados", "All statuses")}
              </option>
              <option value="activo">
                {t("Activos", "Active")}
              </option>
              <option value="inactivo">
                {t("Inactivos", "Inactive")}
              </option>
            </select>
          </div>

          {cargandoDatos ? (
            <TableSkeleton />
          ) : productosFiltrados.length === 0 ? (
            <p className={styles.emptyState}>
              {t(
                "No se encontraron productos.",
                "No products were found."
              )}
            </p>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.dataTable}>
                  <thead>
                    <tr>
                      <th>{t("Nombre", "Name")}</th>
                      <th>{t("Categoría", "Category")}</th>
                      <th>{t("Precio", "Price")}</th>
                      <th>{t("Competidor", "Competitor")}</th>
                      <th>{t("Estado", "Status")}</th>
                      <th>{t("Fuente", "Source")}</th>
                      {puedeGestionarProductos && (
                        <th>{t("Acciones", "Actions")}</th>
                      )}
                    </tr>
                  </thead>

                  <tbody>
                    {productosPagina.map((producto) =>
                      editandoProductoId === producto.id ? (
                        <tr key={producto.id}>
                          <td
                            colSpan={
                              puedeGestionarProductos ? 7 : 6
                            }
                          >
                            <form
                              className={styles.inlineEditProduct}
                              onSubmit={guardarEdicionProducto}
                            >
                              <div>
                                <label>{t("Nombre", "Name")}</label>
                                <input
                                  value={nombreProductoEdicion}
                                  onChange={(e) =>
                                    setNombreProductoEdicion(
                                      e.target.value
                                    )
                                  }
                                />
                              </div>

                              <div>
                                <label>
                                  {t("Categoría", "Category")}
                                </label>
                                <input
                                  value={categoriaProductoEdicion}
                                  onChange={(e) =>
                                    setCategoriaProductoEdicion(
                                      e.target.value
                                    )
                                  }
                                />
                              </div>

                              <div>
                                <label>{t("Precio", "Price")}</label>
                                <input
                                  type="number"
                                  min="0"
                                  step="1"
                                  value={precioProductoEdicion}
                                  onChange={(e) =>
                                    setPrecioProductoEdicion(
                                      e.target.value
                                    )
                                  }
                                />
                              </div>

                              <div>
                                <label>
                                  {t("Competidor", "Competitor")}
                                </label>
                                <select
                                  value={competidorProductoEdicion}
                                  onChange={(e) =>
                                    setCompetidorProductoEdicion(
                                      e.target.value
                                    )
                                  }
                                >
                                  {competidores.map(
                                    (competidor) => (
                                      <option
                                        key={competidor.id}
                                        value={competidor.id}
                                      >
                                        {competidor.nombre}
                                      </option>
                                    )
                                  )}
                                </select>
                              </div>

                              <div className={styles.inlineActions}>
                                <button
                                  className={styles.primaryButton}
                                  type="submit"
                                  disabled={
                                    accionProductoId === producto.id
                                  }
                                >
                                  {t("Guardar", "Save")}
                                </button>

                                <button
                                  className={styles.secondaryButton}
                                  type="button"
                                  onClick={cancelarEdicionProducto}
                                >
                                  {t("Cancelar", "Cancel")}
                                </button>
                              </div>
                            </form>
                          </td>
                        </tr>
                      ) : (
                        <tr key={producto.id}>
                          <td className={styles.nameCell}>
                            {producto.nombre}
                          </td>

                          <td>
                            {producto.categoria ??
                              t("Sin definir", "Not defined")}
                          </td>

                          <td className={styles.priceCell}>
                            {producto.precio === null ||
                            producto.precio === undefined ? (
                              <span className={styles.noPrice}>
                                {t(
                                  "Sin precio público",
                                  "No public price"
                                )}
                              </span>
                            ) : (
                              <>
                                <strong className={styles.priceValue}>
                                  ${producto.precio.toLocaleString(
                                    "es-CL"
                                  )}{" "}
                                  {producto.moneda ?? "CLP"}
                                </strong>

                                {producto.presentacionPrecio && (
                                  <span className={styles.pricePresentation}>
                                    {producto.presentacionPrecio}
                                  </span>
                                )}

                                {producto.fuentePrecioNombre && (
                                  <span className={styles.priceSource}>
                                    {producto.fuentePrecioNombre}
                                  </span>
                                )}

                                {producto.fechaPrecio && (
                                  <span className={styles.priceDate}>
                                    {producto.fechaPrecio}
                                  </span>
                                )}

                                {producto.fuentePrecioUrl && (
                                  <a
                                    className={styles.priceSourceLink}
                                    href={producto.fuentePrecioUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    {t(
                                      "Ver precio",
                                      "View price"
                                    )}
                                  </a>
                                )}
                              </>
                            )}
                          </td>

                          <td>
                            {competidores.find(
                              (competidor) =>
                                competidor.id ===
                                producto.competidorId
                            )?.nombre ?? producto.competidorId}
                          </td>

                          <td>
                            <span
                              className={
                                producto.estado === "activo"
                                  ? styles.badgeActive
                                  : producto.estado === "inactivo"
                                  ? styles.badgeInactive
                                  : styles.badgeNeutral
                              }
                            >
                              {producto.estado === "activo"
                                ? t("Activo", "Active")
                                : producto.estado === "inactivo"
                                ? t("Inactivo", "Inactive")
                                : t("Sin definir", "Not defined")}
                            </span>
                          </td>

                          <td className={styles.sourceCell}>
                            <span
                              className={
                                producto.origen === "web"
                                  ? styles.sourceBadgeWeb
                                  : producto.origen === "integracion"
                                  ? styles.sourceBadgeIntegration
                                  : styles.sourceBadgeManual
                              }
                            >
                              {producto.origen === "web"
                                ? "WEB"
                                : producto.origen === "integracion"
                                ? t("INTEGRACIÓN", "INTEGRATION")
                                : t("MANUAL", "MANUAL")}
                            </span>

                            {producto.fuenteNombre && (
                              <span className={styles.sourceName}>
                                {producto.fuenteNombre}
                              </span>
                            )}

                            {producto.fechaConsulta && (
                              <span className={styles.sourceDate}>
                                {producto.fechaConsulta}
                              </span>
                            )}

                            {producto.fuenteUrl && (
                              <a
                                className={styles.sourceLink}
                                href={producto.fuenteUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {t("Ver fuente", "View source")}
                              </a>
                            )}
                          </td>

                          {puedeGestionarProductos && (
                            <td>
                              <div className={styles.actions}>
                                <button
                                  className={styles.secondaryButton}
                                  type="button"
                                  onClick={() =>
                                    iniciarEdicionProducto(producto)
                                  }
                                >
                                  {t("Editar", "Edit")}
                                </button>

                                <button
                                  className={
                                    producto.estado === "inactivo"
                                      ? styles.reactivateButton
                                      : styles.dangerButton
                                  }
                                  type="button"
                                  disabled={
                                    accionProductoId === producto.id
                                  }
                                  onClick={() =>
                                    cambiarEstadoProducto(producto)
                                  }
                                >
                                  {producto.estado === "inactivo"
                                    ? t("Reactivar", "Reactivate")
                                    : t("Desactivar", "Deactivate")}
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      )
                    )}
                  </tbody>
                </table>
              </div>

              <div className={styles.pagination}>
                <span>
                  {t("Mostrando", "Showing")}{" "}
                  {(paginaProductosActual - 1) *
                    REGISTROS_POR_PAGINA +
                    1}
                  –
                  {Math.min(
                    paginaProductosActual *
                      REGISTROS_POR_PAGINA,
                    productosFiltrados.length
                  )}{" "}
                  {t("de", "of")} {productosFiltrados.length}
                </span>

                <div className={styles.paginationControls}>
                  <button
                    type="button"
                    disabled={paginaProductosActual <= 1}
                    onClick={() =>
                      setPaginaProductos(
                        Math.max(1, paginaProductosActual - 1)
                      )
                    }
                  >
                    {t("Anterior", "Previous")}
                  </button>

                  <strong>
                    {paginaProductosActual} /{" "}
                    {totalPaginasProductos}
                  </strong>

                  <button
                    type="button"
                    disabled={
                      paginaProductosActual >= totalPaginasProductos
                    }
                    onClick={() =>
                      setPaginaProductos(
                        Math.min(
                          totalPaginasProductos,
                          paginaProductosActual + 1
                        )
                      )
                    }
                  >
                    {t("Siguiente", "Next")}
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
            )}


            {seccionActiva === "importacion" &&
              puedeGestionarProductos && (
                <section
                  className={styles.sectionCard}
                  style={tarjeta}
                >
                  <div className={styles.sectionHeader}>
                    <div>
                      <span className={styles.eyebrow}>
                        {t("Carga de datos", "Data upload")}
                      </span>
                      <h2>
                        {t(
                          "Importación masiva",
                          "Bulk import"
                        )}
                      </h2>
                    </div>

                    <span className={styles.formatBadge}>
                      CSV · XLSX · JSON
                    </span>
                  </div>

                  <div className={styles.importCard}>
                    <h3>
                      {t(
                        "Importar productos",
                        "Import products"
                      )}
                    </h3>

                    <p>
                      {t(
                        "Carga múltiples productos mediante un archivo estructurado. Todos los registros se validan antes de escribir en Firestore y solo pueden asociarse a competidores de la empresa actual.",
                        "Upload multiple products using a structured file. All records are validated before writing to Firestore and can only be linked to competitors from the current company."
                      )}
                    </p>

                    <div className={styles.importInfoGrid}>
                      <div>
                        <span>
                          {t(
                            "Formatos admitidos",
                            "Supported formats"
                          )}
                        </span>
                        <strong>CSV, XLSX, JSON</strong>
                      </div>

                      <div>
                        <span>
                          {t(
                            "Máximo por archivo",
                            "Maximum per file"
                          )}
                        </span>
                        <strong>450</strong>
                      </div>

                      <div>
                        <span>
                          {t(
                            "Empresa destino",
                            "Target company"
                          )}
                        </span>
                        <strong>
                          {empresaActualNombre}
                        </strong>
                      </div>
                    </div>

                    <div className={styles.requiredFields}>
                      <span>
                        {t(
                          "Campos requeridos",
                          "Required fields"
                        )}
                      </span>

                      <code>
                        {idioma === "es"
                          ? "nombre, categoria, precio, competidorId, estado"
                          : "name, category, price, competitorId, status"}
                      </code>
                    </div>

                    <div className={styles.optionalFields}>
                      <span>
                        {t(
                          "Campos de trazabilidad opcionales",
                          "Optional traceability fields"
                        )}
                      </span>

                      <code>
                        {idioma === "es"
                          ? "origen, fuenteNombre, fuenteUrl, fechaConsulta, moneda, presentacionPrecio, fuentePrecioNombre, fuentePrecioUrl, fechaPrecio, precioTipo"
                          : "origin, sourceName, sourceUrl, consultationDate, currency, pricePresentation, priceSourceName, priceSourceUrl, priceDate, priceType"}
                      </code>

                      <p>
                        {t(
                          "Si origen es web, fuenteUrl es obligatoria. fechaConsulta debe usar formato YYYY-MM-DD.",
                          "If origin is web, sourceUrl is required. consultationDate must use YYYY-MM-DD format."
                        )}
                      </p>
                    </div>

                    {competidores.length === 0 ? (
                      <div className={styles.importBlocked}>
                        <strong>
                          {t(
                            "Esta empresa todavía no tiene competidores.",
                            "This company does not have competitors yet."
                          )}
                        </strong>
                        <p>
                          {t(
                            "La importación necesita asociar cada producto a un competidor del tenant actual. Crea primero un competidor y luego vuelve a esta sección.",
                            "The import must associate every product with a competitor from the current tenant. Create a competitor first and then return to this section."
                          )}
                        </p>
                        <button
                          type="button"
                          className={styles.secondaryButton}
                          onClick={() => setSeccionActiva("competidores")}
                        >
                          {t(
                            "Ir a Competidores",
                            "Go to Competitors"
                          )}
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className={styles.tenantTemplate}>
                          <div>
                            <span>
                              {t(
                                "Competidor para la plantilla",
                                "Competitor for the template"
                              )}
                            </span>
                            <select
                              value={competidorPlantillaId}
                              onChange={(evento) =>
                                setCompetidorPlantillaId(evento.target.value)
                              }
                            >
                              {competidores.map((competidor) => (
                                <option
                                  key={competidor.id}
                                  value={competidor.id}
                                >
                                  {competidor.nombre}
                                  {competidor.estado === "inactivo"
                                    ? t(" (inactivo)", " (inactive)")
                                    : ""}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className={styles.competitorIdBox}>
                            <span>competidorId</span>
                            <code>{competidorPlantillaId}</code>
                            <button
                              type="button"
                              onClick={copiarCompetidorId}
                            >
                              {t("Copiar ID", "Copy ID")}
                            </button>
                          </div>
                        </div>

                        <p className={styles.xlsxHint}>
                          {t(
                            "Para un archivo XLSX, usa este mismo ID en la columna competidorId. Así la carga funciona tanto en Empresa A como en Empresa B sin mezclar tenants.",
                            "For an XLSX file, use this same ID in the competitorId column. This keeps imports working for Company A or Company B without mixing tenants."
                          )}
                        </p>

                        <div className={styles.downloadLinks}>
                          <button
                            type="button"
                            onClick={descargarPlantillaCsv}
                          >
                            {t(
                              "Descargar plantilla CSV",
                              "Download CSV template"
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={descargarPlantillaJson}
                          >
                            {t(
                              "Descargar plantilla JSON",
                              "Download JSON template"
                            )}
                          </button>
                        </div>

                        <label
                          className={`${styles.filePicker} ${
                            importandoCsv ? styles.filePickerDisabled : ""
                          }`}
                        >
                          <span className={styles.uploadIcon} aria-hidden="true">↑</span>
                          <span>
                            {importandoCsv
                              ? t(
                                  "Validando y cargando...",
                                  "Validating and uploading..."
                                )
                              : t(
                                  "Seleccionar CSV, XLSX o JSON",
                                  "Select CSV, XLSX or JSON"
                                )}
                          </span>

                          <input
                            type="file"
                            aria-label={t("Seleccionar archivo de productos", "Select product file")}
                            accept=".csv,.xlsx,.json,text/csv,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                            onChange={importarProductosArchivo}
                            disabled={importandoCsv}
                          />
                        </label>
                      </>
                    )}

                    {mensajeCsv && (
                      <div className={styles.successMessage} role="status" aria-live="polite">
                        {mensajeCsv}
                      </div>
                    )}
                  </div>
                </section>
              )}

            </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
