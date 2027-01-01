// ============================================================================
// PEÑA SEGURO 1410 - BACKEND Y APP WEB EN GOOGLE APPS SCRIPT (USUARIO + ADMIN)
// Planilla Oficial: BD_Peña_Seguro_1410_Inspectores
// ID: 1E8xewBE2aUIzy0yUfydUc1ljiVWh09WVGwsAooD-_FQ
// ============================================================================

const CONFIG = {
  SPREADSHEET_ID: "1E8xewBE2aUIzy0yUfydUc1ljiVWh09WVGwsAooD-_FQ",
  FOLDER_ID_FOTOS: "",
  FOLDER_NAME_AUTO: "Peña_Seguro_1410_Evidencias",
  FOLDER_NAME_PDF_CENCO: "Peña_Seguro_1410_Actas_CENCO_PDF",
  EMAIL_CENTRAL: "central1410@penaflor.cl",
  EMAIL_JEFATURA: "inspeccion@penaflor.cl",
  ENVIAR_CORREOS_REALES: false,
  WIALON_HOSTS: ["https://hst-api.wialon.us", "https://hst-api.wialon.com", "https://cliente.gps-vision.cl"]
};

const SHEETS = {
  TURNOS: "Turnos_y_Checklist",
  PROCEDIMIENTOS: "Procedimientos",
  TAREAS: "Tareas_Cuadrante",
  CIERRES: "Cierres_Turno",
  USUARIOS: "Usuarios",
  CATALOGO_TAREAS: "Catalogo_Tareas",
  CONFIG_FLOTA: "Config_Flota",
  MANTENCIONES: "Mantenciones",
  ALERTAS_FLOTA: "Alertas_Flota",
  // --- Hojas del Sistema CAD CENCO 1410 ---
  CENCO_BITACORA: "CENCO_Bitacora_CAD",
  CENCO_TURNOS: "CENCO_Turnos",
  CENCO_CCTV_ALERTAS: "CENCO_Alertas_CCTV",
  CENCO_CAMARAS: "CENCO_Catalogo_Camaras",
  CENCO_DESPACHOS: "CENCO_Despachos",
  // --- Hojas de Inteligencia Operativa y Mapa de Calor (v24) ---
  INTEL_MECHEROS: "Intel_Mecheros",
  INTEL_ROBADOS: "Intel_Vehiculos_Robados",
  INTEL_CALLE: "Intel_Situacion_Calle",
  INTEL_CALOR: "Intel_Puntos_Calor",
  // --- Directorio Oficial de Funcionarios (v34) ---
  STAFF_FUNCIONARIOS: "Staff_Funcionarios",
  // --- Directorio Oficial de Correos Destinatarios (v40) ---
  CORREOS_DESTINATARIOS: "Correos_Destinatarios",
  // --- Call Center 1410: Servicios Agendados (v75) ---
  CALLCENTER_SERVICIOS: "CallCenter_Servicios_Agendados",
  // --- Academia CAD 1410 y Control Portería Municipal ---
  ACADEMIA_CERTIFICADOS: "Academia_Certificados",
  PORTERIA_CONTROL: "Porteria_Control",
  // --- Portal Comercio — Botón de Pánico Virtual (v116) ---
  COMERCIO_LOCALES: "Comercio_Locales",
  COMERCIO_ALERTAS: "Comercio_Alertas_Panico",
  // --- Inventario Equipos (Bodycam Axon 4, Radios Kenwood NX-100, Pilas) + Entregas Malloquito (v126) ---
  INVENTARIO_EQUIPOS: "Inventario_Equipos",
  BODYCAM_ENTREGAS: "Malloquito_Bodycam_Entregas",
  // --- Analítica IA CCTV + Lectura de Patentes LPR (v131) ---
  IA_ANALITICA: "IA_Analitica_Eventos",
  // --- Calendario Anual Dotación 6x2 Sincronizado (v132) ---
  CALENDARIO_DOTACION: "Calendario_Dotacion_6x2",
  // --- Fiscalización Vehicular y Comercial (Actas + Oficios JPL) ---
  CENCO_FISCALIZACIONES: "CENCO_Fiscalizaciones"
};

/**
 * Función principal por defecto al presionar "Ejecutar" en la barra de Apps Script.
 * Crea y verifica las 7 pestañas del Excel y la carpeta de fotos en Google Drive.
 */
function inicializarHojas() {
  const ss = obtenerSpreadsheet();

  const definiciones = [
    {
      name: SHEETS.TURNOS,
      headers: [
        "ID Turno", "Fecha/Hora Inicio", "RUT Funcionario", "Rango Horario",
        "Móvil / Unidad", "Cuadrante", "Km Inicial", "Estado Checklist",
        "Ítems Malos", "Observaciones Checklist", "Foto General / Odómetro (Drive)",
        "Foto Desperfecto (Drive)", "Detalle Completo Checklist (JSON)",
        "Estado Turno", "Fecha/Hora Término", "Km Término", "Km Recorridos"
      ]
    },
    {
      name: SHEETS.PROCEDIMIENTOS,
      headers: [
        "ID Procedimiento", "Fecha/Hora Registro", "ID Turno", "RUT Funcionario",
        "Rango Horario", "Móvil / Unidad", "Cuadrante", "Tipo de Procedimiento",
        "Dirección / Coordenadas GPS", "Observaciones / Detalle",
        "Fotografía Evidencia (Drive)", "Notificar Central 1410", "Notificar Jefatura"
      ]
    },
    {
      name: SHEETS.TAREAS,
      headers: [
        "ID Registro", "Fecha/Hora Visto Bueno", "Fecha Operativa (YYYY-MM-DD)",
        "ID Tarea", "Descripción Tarea", "ID Turno", "RUT Funcionario",
        "Rango Horario", "Móvil / Unidad", "Cuadrante",
        "Ubicación Verificación GPS", "Observaciones", "Evidencia Fotográfica (Drive)"
      ]
    },
    {
      name: SHEETS.CIERRES,
      headers: [
        "ID Cierre", "Fecha/Hora Término", "ID Turno", "RUT Funcionario",
        "Rango Horario", "Móvil / Unidad", "Cuadrante", "Km Inicial",
        "Km Término", "Total Km Recorridos"
      ]
    },
    {
      name: SHEETS.USUARIOS,
      headers: [
        "RUT", "Nombre Completo", "Cargo", "Contraseña", "Rol", "Estado", "Fecha Creación"
      ]
    },
    {
      name: SHEETS.CATALOGO_TAREAS,
      headers: [
        "ID Tarea", "Rango Horario", "Cuadrante", "Descripción de la Tarea", "Estado"
      ]
    },
    {
      name: SHEETS.CONFIG_FLOTA,
      headers: [
        "ID Unidad", "Nombre Unidad", "Tipo", "Patente / Código", "Estado Operativo",
        "Cuadrante Base", "Km Actual", "Km Última Mantención", "Fecha Última Mantención",
        "Venc. Permiso Circulación", "Venc. Homologación", "Venc. SOAP", "Venc. Revisión Técnica",
        "Km Cambio Urea (Camioneta)"
      ]
    },
    {
      name: SHEETS.MANTENCIONES,
      headers: [
        "ID Mantención", "Fecha/Hora", "ID Unidad", "Nombre Unidad", "Tipo",
        "Patente / Código", "Km Mantención", "Próxima Mantención (Km)",
        "Observaciones", "Registrado Por"
      ]
    },
    {
      name: SHEETS.ALERTAS_FLOTA,
      headers: [
        "ID Alerta", "Fecha/Hora", "Móvil / Unidad", "Cuadrante", "Inspector",
        "Categoría", "Prioridad", "Ítem Checklist", "Estado Reportado",
        "Acción Recomendada", "Observaciones", "Foto Evidencia",
        "Estado Gestión", "Fecha Resolución", "Resuelto Por", "Nota Resolución"
      ]
    },
    {
      name: SHEETS.CENCO_BITACORA,
      headers: [
        "ID Folio CAD", "Fecha/Hora Ingreso", "Origen / Canal", "Estado CAD",
        "Prioridad", "Categoría", "Subcategoría", "Cuadrante",
        "Dirección / Sector", "Referencia / Cámara CCTV", "Nombre Denunciante",
        "Teléfono Denunciante", "Detalle / Relato", "Ingresado Por",
        "Despachador Asignado", "Móvil(es) Despachado(s)", "Hora Despacho",
        "Hora Arribo", "Hora Cierre", "Resultado / Resolución",
        "Imágenes Evidencia (Drive)", "ID Turno CENCO", "ID Proc Inspector",
        "Historial Cadena (JSON)"
      ]
    },
    {
      name: SHEETS.CENCO_TURNOS,
      headers: [
        "ID Turno CENCO", "Fecha/Hora Inicio", "RUT / Usuario", "Nombre Operador",
        "Rol CENCO", "Puesto / Consola", "Rango Horario", "Novedades Inicio Turno",
        "Estado Turno", "Fecha/Hora Cierre", "Total Ingresados", "Total Despachados",
        "Total Finalizados", "Resumen Cierre Turno", "URL PDF Acta Turno (Drive)",
        "Conformación Completa (JSON)"
      ]
    },
    {
      name: SHEETS.CENCO_CCTV_ALERTAS,
      headers: [
        "ID Alerta CCTV", "Fecha/Hora", "ID Cámara", "Nombre / Ubicación Cámara",
        "Cuadrante", "Categoría Evento", "Prioridad", "Descripción Visual",
        "Operador CCTV", "Imágenes Captura CCTV (Drive)", "Estado",
        "Móvil Cercano Sugerido", "Folio CAD Vinculado", "Atendido Por"
      ]
    },
    {
      name: SHEETS.CENCO_CAMARAS,
      headers: [
        "ID Cámara", "Nombre / Intersección", "Cuadrante", "Sector / Villa",
        "Tipo Cámara", "Estado", "Coordenadas GPS", "Observaciones"
      ]
    },
    {
      name: SHEETS.CENCO_FISCALIZACIONES,
      headers: [
        "ID Registro", "Folio", "Módulo", "Estado", "Fecha Infracción",
        "Hora Infracción", "Inspector", "Cuadrante", "Dirección",
        "Patente / Local", "Tipo Vehículo / Giro", "Infractor",
        "Tipificación", "Fecha Citación", "Datos JSON", "Historial JSON",
        "Actualizado En"
      ]
    },
    {
      name: SHEETS.CENCO_DESPACHOS,
      headers: [
        "ID Despacho", "Fecha/Hora Despacho", "ID Folio CAD", "Móvil / Unidad",
        "Cuadrante", "Despachador", "Estado Unidad", "Hora Arribo",
        "Hora Liberación", "Observación Despacho"
      ]
    },
    {
      name: SHEETS.INTEL_MECHEROS,
      headers: [
        "ID", "Fecha Registro", "Nombre / Alias", "Cuadrante", "Sector / Comercio Habitual",
        "Vestimenta / Señas", "Nivel Riesgo", "Estado", "Observaciones", "Foto (Drive)", "Registrado Por"
      ]
    },
    {
      name: SHEETS.INTEL_ROBADOS,
      headers: [
        "ID", "Fecha Registro", "Patente", "Marca / Modelo", "Color",
        "Tipo Encargo", "Cuadrante / Lugar", "Estado", "Observaciones", "Foto (Drive)", "Registrado Por"
      ]
    },
    {
      name: SHEETS.INTEL_CALLE,
      headers: [
        "ID", "Fecha Catastro", "Nombre / Apodo", "RUT / Edad", "Cuadrante",
        "Ubicación Habitual", "GPS", "Perfil Social / Salud", "Estado / Derivación", "Observaciones", "Foto (Drive)", "Registrado Por"
      ]
    },
    {
      name: SHEETS.INTEL_CALOR,
      headers: [
        "ID", "Fecha Registro", "Tipo Punto", "Cuadrante", "Dirección",
        "GPS", "Estado", "Descripción", "Foto (Drive)", "Registrado Por"
      ]
    },
    {
      name: SHEETS.STAFF_FUNCIONARIOS,
      headers: [
        "ID", "N° Funcionario", "Nombre Completo", "RUT", "Cargo Actual", "Estado"
      ]
    },
    {
      name: SHEETS.CORREOS_DESTINATARIOS,
      headers: [
        "ID", "Nombre / Área", "Cargo / Institución", "Correo Electrónico", "Estado"
      ]
    },
    {
      name: SHEETS.CALLCENTER_SERVICIOS,
      headers: [
        "ID Solicitud", "Fecha/Hora Registro", "Fecha Programada", "Hora Programada",
        "Tipo Requerimiento", "Dirección", "Cuadrante", "Funcionario Solicitante",
        "Teléfono", "Descripción", "Estado", "Agendado Por", "Folio Despacho"
      ]
    },
    {
      name: SHEETS.COMERCIO_LOCALES,
      headers: [
        "ID Local", "Fecha Registro", "Nombre Local Comercial", "Nombre Dueño",
        "RUT", "Teléfono", "Dirección", "Cuadrante",
        "Latitud", "Longitud", "URL Waze", "Foto Local (Drive)",
        "Estado", "Permisos JSON", "Observaciones", "Autorizado Por"
      ]
    },
    {
      name: SHEETS.COMERCIO_ALERTAS,
      headers: [
        "ID Alerta", "Fecha/Hora", "ID Local", "Nombre Local",
        "Nombre Dueño", "RUT", "Teléfono", "Tipo Emergencia",
        "Cuadrante", "Dirección", "Coordenadas GPS", "URL Waze", "Folio CENCO CAD"
      ]
    },
    {
      name: SHEETS.INVENTARIO_EQUIPOS,
      headers: [
        "ID", "Tipo", "Código / N°", "Modelo / Serie", "Estado",
        "Observaciones", "Actualizado Por", "Fecha Actualización"
      ]
    },
    {
      name: SHEETS.BODYCAM_ENTREGAS,
      headers: [
        "ID Entrega", "Fecha/Hora Entrega", "ID Cámara", "Código Cámara", "Serie",
        "Funcionario", "Turno", "Entregado Por", "Estado",
        "Fecha/Hora Devolución", "Observaciones", "ID Turno CENCO"
      ]
    },
    {
      name: SHEETS.IA_ANALITICA,
      headers: [
        "ID Evento", "Fecha/Hora", "Camara ID", "Camara Nombre", "Tipo Vehiculo",
        "Confianza", "Direccion", "Color", "Confianza Color", "Patente",
        "Patente Formateada", "Confianza Patente", "Formato CL Valido",
        "Alerta Lista Negra", "Motivo Alerta", "Foto Vehiculo (URL)", "Foto Patente (URL)",
        "Velocidad km/h"
      ]
    },
    {
      name: SHEETS.CALENDARIO_DOTACION,
      headers: [
        "Clave", "Chunk_Index", "Payload_JSON", "Actualizado_En", "Actualizado_Por"
      ]
    }
  ];

  definiciones.forEach(def => {
    let sheet = ss.getSheetByName(def.name);
    if (!sheet) {
      sheet = ss.insertSheet(def.name);
    }
    if (sheet.getLastRow() === 0) {
      sheet.appendRow(def.headers);
      const headerRange = sheet.getRange(1, 1, 1, def.headers.length);
      headerRange.setBackground(def.name.indexOf("CENCO_") === 0 ? "#0f172a" : "#1e3a8a");
      headerRange.setFontColor("#ffffff");
      headerRange.setFontWeight("bold");
      sheet.setFrozenRows(1);
    } else if (sheet.getLastColumn() < def.headers.length) {
      const startCol = sheet.getLastColumn() + 1;
      const missingHeaders = def.headers.slice(startCol - 1);
      const addRange = sheet.getRange(1, startCol, 1, missingHeaders.length);
      addRange.setValues([missingHeaders]);
      addRange.setBackground(def.name.indexOf("CENCO_") === 0 ? "#0f172a" : "#1e3a8a");
      addRange.setFontColor("#ffffff");
      addRange.setFontWeight("bold");
    }
  });

  // Sembrar o migrar catálogo oficial de 22 cámaras reales de Peñaflor (KMZ)
  const shCam = ss.getSheetByName(SHEETS.CENCO_CAMARAS);
  if (shCam) {
    const defaultCams = [
      ["CAM-101", "Av. Troncal - Ulkantún", "253A", "Malloco", "PTZ 360°", "OPERATIVA", "-33.604367, -70.864410", ""],
      ["CAM-102", "21 de mayo - María Ester Garay", "252A", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.608441, -70.899745", ""],
      ["CAM-103", "Bilbao - Vicuña Mackena", "252C", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.611011, -70.880928", ""],
      ["CAM-104", "AV. Peñaflor - Calle 2", "252C", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.612676, -70.905891", ""],
      ["CAM-105", "Vicuña Mackena - C. Eduardo Yañez", "253A", "Malloco", "PTZ 360°", "OPERATIVA", "-33.610024, -70.860956", ""],
      ["CAM-106", "Malloquito - Progreso", "252B", "Peñaflor", "PTZ 360°", "CON OBSERVACIONES", "-33.603285, -70.884017", "Con problemas eléctricos no disponible, funciona a veces"],
      ["CAM-107", "Catorce de Julio - 12 de Septiembre", "252B", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.600836, -70.880500", ""],
      ["CAM-108", "Av. Bernardo O. - Av. La Paz", "253A", "Malloco", "PTZ 360°", "OPERATIVA", "-33.604786, -70.852579", ""],
      ["CAM-109", "Balmaceda - Eliana Del Pin", "253A", "Malloco", "PTZ 360°", "CON OBSERVACIONES", "-33.607362, -70.855136", "Cámara necesita cambio"],
      ["CAM-110", "Av. Peñaflor - Camino Mallarauco - Vicuña Mackena - San Martín", "252C", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.610697, -70.904997", ""],
      ["CAM-111", "Vicuña Mackena - Concepción - Plaza 22", "253B", "Malloco", "PTZ 360°", "CON OBSERVACIONES", "-33.610482, -70.871418", "Problema eléctrico, cámara necesita cambio de ubicación"],
      ["CAM-112", "Vicuña Mackena - Los Guindos", "252C", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.610687, -70.875501", ""],
      ["CAM-113", "21 de Mayo - Francisco Bilbao", "252B", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.605944, -70.878208", ""],
      ["CAM-114", "21 de Mayo - Concepción", "253A", "Malloco", "PTZ 360°", "OPERATIVA", "-33.608604, -70.870417", ""],
      ["CAM-115", "Av. Miraflores - Av. Balmaceda", "253A", "Malloco", "PTZ 360°", "OPERATIVA", "-33.602943, -70.850953", ""],
      ["CAM-116", "Plaza de Peñaflor - Alcalde Luis Araya Cereceda - Dr. Prado Tagle", "252A", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.608006, -70.900423", ""],
      ["CAM-117", "Vicuña Mackena - 21 de Mayo", "252A", "Peñaflor", "PTZ 360°", "CON OBSERVACIONES", "-33.611106, -70.901979", "Problemas de focalización, cámara necesita reubicación"],
      ["CAM-118", "Basterrica - 21 de Mayo", "252A", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.609379, -70.900961", ""],
      ["CAM-119", "Torre Interior Municipalidad", "252A", "Peñaflor", "PTZ 360°", "OPERATIVA", "-33.607930, -70.900869", ""],
      ["CAM-120", "Plaza de Malloco - Manuel González", "253A", "Malloco", "PTZ 360°", "OPERATIVA", "-33.604736, -70.852585", ""],
      ["CAM-121", "Ulkantún Fija", "253A", "Malloco", "Fija HD", "OPERATIVA", "-33.604376, -70.864491", ""],
      ["CAM-122", "21 de Mayo Fija", "252A", "Peñaflor", "Fija HD", "OPERATIVA", "-33.608376, -70.899820", ""]
    ];

    let shouldSeedRealCams = shCam.getLastRow() <= 1;
    if (!shouldSeedRealCams && shCam.getLastRow() > 1) {
      const existingIds = shCam.getRange(2, 1, shCam.getLastRow() - 1, 1).getValues().map(r => String(r[0] || "").trim().toUpperCase());
      const hasLegacyDummy = existingIds.indexOf("CAM-01") >= 0 && existingIds.indexOf("CAM-101") === -1;
      if (hasLegacyDummy) {
        shCam.getRange(2, 1, shCam.getLastRow() - 1, 8).clearContent();
        shouldSeedRealCams = true;
      }
    }
    if (shouldSeedRealCams) {
      shCam.getRange(2, 1, defaultCams.length, 8).setValues(defaultCams);
    }
  }

  // Sembrar nómina oficial de 78 funcionarios si la hoja Staff_Funcionarios está vacía
  const shStaff = ss.getSheetByName(SHEETS.STAFF_FUNCIONARIOS);
  if (shStaff && shStaff.getLastRow() <= 1) {
    const defaultStaff = [
      ["STF-001", "725", "ERWIN ORLANDO RODRIGUEZ ERICES", "14244841-6", "INSPECTOR", "ACTIVO"],
      ["STF-002", "726", "PLUTARCO ABURTO CERNA", "09274315-2", "PORTERO", "ACTIVO"],
      ["STF-003", "727", "HECTOR ANDRES ALEGRIA CERECEDA", "16561498-4", "INSPECTOR", "ACTIVO"],
      ["STF-004", "755", "FELIPE GABRIEL GALLARDO CHACON", "17852292-2", "INSPECTOR", "ACTIVO"],
      ["STF-005", "762", "LUIS ALEJANDRO YAÑEZ MAULEN", "16609509-3", "INSPECTOR", "ACTIVO"],
      ["STF-006", "788", "RODRIGO ALEXIS DEL RIO URRA", "11708551-1", "INSPECTOR", "ACTIVO"],
      ["STF-007", "827", "LUIS RICARDO TORO CONTRERAS", "19071479-9", "INSPECTOR", "ACTIVO"],
      ["STF-008", "899", "HECTOR FELIPE GOMEZ ROMERO", "14383154-K", "INSPECTOR", "ACTIVO"],
      ["STF-009", "900", "HECTOR ANTONIO VALENZUELA ZUÑIGA", "14343442-7", "INSPECTOR", "ACTIVO"],
      ["STF-010", "902", "MICHAEL ANDRES COPELLI LECAROS", "18157270-1", "INSPECTOR", "ACTIVO"],
      ["STF-011", "911", "VANESSA VIRGINIA MERINO RAMIREZ", "16644249-4", "INSPECTOR", "ACTIVO"],
      ["STF-012", "913", "MANUEL ESTEBAN AGUSTO CABRERA", "10025056-K", "INSPECTOR", "ACTIVO"],
      ["STF-013", "914", "LUIS ALBERTO GONZALEZ ESPINOSA", "09757919-9", "INSPECTOR", "ACTIVO"],
      ["STF-014", "915", "MANUEL ALEJANDRO CARREÑO RODRIGUEZ", "18623363-8", "INSPECTOR", "ACTIVO"],
      ["STF-015", "916", "JUAN DEL TRANSITO HERNANDEZ CISTERNA", "10564788-3", "INSPECTOR", "ACTIVO"],
      ["STF-016", "919", "JUAN MANUEL URBINA RIVAS", "11332496-1", "INSPECTOR", "ACTIVO"],
      ["STF-017", "922", "PATRICIO EDUARDO URRA TORRES", "11645831-4", "INSPECTOR", "ACTIVO"],
      ["STF-018", "925", "JOSE ARSENIO CASTILLO HIDALGO", "17661284-3", "INSPECTOR", "ACTIVO"],
      ["STF-019", "926", "CARLOS MAURICIO ATENAS NAVARRO", "15649947-1", "INSPECTOR", "ACTIVO"],
      ["STF-020", "927", "ALEJANDRO JESUS MARAMBIO HERNANDEZ", "21726114-7", "INSPECTOR", "ACTIVO"],
      ["STF-021", "929", "PATRICIO RAUL FUENTEALBA BARRIA", "12995904-5", "INSPECTOR", "ACTIVO"],
      ["STF-022", "930", "JERSON ANDRES ARANEDA ZAPATA", "13756174-3", "INSPECTOR", "ACTIVO"],
      ["STF-023", "932", "ADRIAN ANTONIO CIFUENTES MUÑOZ", "14568998-8", "INSPECTOR", "ACTIVO"],
      ["STF-024", "933", "IVAN JONATHAN MICHEL VILLARROEL MADRID", "18959871-8", "INSPECTOR", "ACTIVO"],
      ["STF-025", "944", "LUIS ALEJANDRO BENITEZ BENITEZ", "16352853-3", "INSPECTOR", "ACTIVO"],
      ["STF-026", "958", "CESAR ANTONIO CASTILLO MIRANDA", "17802628-3", "INSPECTOR", "ACTIVO"],
      ["STF-027", "959", "EDUARDO ANDRES VILLAGAS SALAZAR", "16713389-4", "INSPECTOR", "ACTIVO"],
      ["STF-028", "961", "FRANCISCO JAVIER SOLIS GALAZ", "20580191-K", "INSPECTOR", "ACTIVO"],
      ["STF-029", "962", "HECTOR EDUARDO VIDAL ORELLANA", "10062276-9", "INSPECTOR", "ACTIVO"],
      ["STF-030", "963", "IGNACIO ALEJANDRO ARRIAGADA LOBOS", "20136357-8", "INSPECTOR", "ACTIVO"],
      ["STF-031", "964", "JAYSON ELIAS ALISTE URTUBIA", "19063906-1", "INSPECTOR", "ACTIVO"],
      ["STF-032", "965", "JOSE LUIS ROJAS CALDERON", "12223257-3", "INSPECTOR", "ACTIVO"],
      ["STF-033", "966", "LUIS ALBERTO CONTRERAS RICHARD", "10029751-5", "INSPECTOR", "ACTIVO"],
      ["STF-034", "967", "LUIS FELIPE LEIVA PAREJA", "18555957-2", "INSPECTOR", "ACTIVO"],
      ["STF-035", "968", "MAURICIO ANTONIO AYALA TORO", "14500745-3", "INSPECTOR", "ACTIVO"],
      ["STF-036", "969", "MAURICIO ALVARO PAILLAQUEO CARILAO", "11488504-5", "INSPECTOR", "ACTIVO"],
      ["STF-037", "970", "RODRIGO HERNAN GONZALEZ REBOLLEDO", "19650331-5", "INSPECTOR", "ACTIVO"],
      ["STF-038", "971", "VICTOR ALONSO GARCIA DIAZ", "18186814-7", "INSPECTOR", "ACTIVO"],
      ["STF-039", "972", "YENNIFER CAROLINA RIOS LARA", "16872698-8", "INSPECTOR", "ACTIVO"],
      ["STF-040", "973", "CLAUDIO HERNAN SALINAS ESPINOZA", "13557190-3", "INSPECTOR", "ACTIVO"],
      ["STF-041", "742", "YONATHAN SEBASTIAN CATRICHEO ABURTO", "18589636-6", "INSPECTOR", "ACTIVO"],
      ["STF-042", "H", "MANUEL VERA DUARTE", "20.537.044-7", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-043", "352", "PAUL BERENGUELA ARAVENA", "6605297-4", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-044", "670", "CARLA JONES MENA", "13026661-4", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-045", "531", "RAUL SOTO QUIROGA", "18326298-K", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-046", "864", "YESSICA ZUÑIGA ACEVEDO", "9752391-6", "INSPECTOR DESPACHADOR", "ACTIVO"],
      ["STF-047", "862", "FELIPE MILLAN FLORES", "15339144-0", "INSPECTOR DESPACHADOR", "ACTIVO"],
      ["STF-048", "865", "LETICIA CABRERA CARREÑO", "9106120-1", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-049", "H", "CLAUDIA GONZALEZ JEREZ", "11.811.919-3", "INSPECTOR CALLCENTER", "ACTIVO"],
      ["STF-050", "H", "MILVA CARCAMO DIAZ", "13.610.243-5", "INSPECTOR CALLCENTER", "ACTIVO"],
      ["STF-051", "H", "DANIEL MONTECINO EDWARD", "17.933.483-6", "INSPECTOR DESPACHADOR", "ACTIVO"],
      ["STF-052", "H", "BALDRA GALAZ PÉREZ", "12.314.014-1", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-053", "H", "JORGE SOTO BRANTE", "11.656.428-9", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-054", "H", "JOSHUA IBARRA DIAZ", "21.729.845-8", "INSPECTOR CALLCENTER", "ACTIVO"],
      ["STF-055", "H", "YASNA AGUILA ROBLES", "13673508-K", "INSPECTOR DESPACHADOR", "ACTIVO"],
      ["STF-056", "H", "MARCELA MASSONE GABLER", "14.525.223-7", "INSPECTOR DESPACHADOR", "ACTIVO"],
      ["STF-057", "H", "ROSA MADRID GONZALEZ", "14.307.743-8", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-058", "H", "SOFIA CABRERA BERMÚDEZ", "22.266.795-K", "INSPECTOR CCTV", "ACTIVO"],
      ["STF-059", "416", "NICOLAS ANDRES VALENZUELA BERRIOS", "", "INSPECTOR", "ACTIVO"],
      ["STF-060", "533", "DIEGO ANDRES GONZALEZ ATENAS", "", "INSPECTOR", "ACTIVO"],
      ["STF-061", "417", "JORGE DEL CARMEN GUZMAN OYARZUN", "", "INSPECTOR", "ACTIVO"],
      ["STF-062", "363", "LUIS FRANCISCO RIOS PALMA", "", "INSPECTOR", "ACTIVO"],
      ["STF-063", "540", "LUIS FELIPE PUEBLA CARCAMO", "", "INSPECTOR", "ACTIVO"],
      ["STF-064", "662", "ALDO GIORGIO SOTO LLORENTE", "", "INSPECTOR", "ACTIVO"],
      ["STF-065", "270", "HERIBERTO ANTONIO CANCINO VASQUEZ", "", "INSPECTOR", "ACTIVO"],
      ["STF-066", "632", "LUIS MALLEA CONTRERAS", "", "INSPECTOR", "ACTIVO"],
      ["STF-067", "671", "ORLANDO POBLETE VERGARA", "", "INSPECTOR", "ACTIVO"],
      ["STF-068", "431", "VICTOR FABIAN FERNANDEZ ARAVENA", "", "INSPECTOR", "ACTIVO"],
      ["STF-069", "600", "LUIS EDUARDO MORALES OSORIO", "", "INSPECTOR", "ACTIVO"],
      ["STF-070", "379", "JUAN MARCELO HERNANDEZ MELLADO", "", "INSPECTOR", "ACTIVO"],
      ["STF-071", "660", "AARON NATANAEL CACERES MORALES", "", "INSPECTOR", "ACTIVO"],
      ["STF-072", "484", "VICTOR RETAMALES MADARIAGA", "", "PORTERO", "ACTIVO"],
      ["STF-073", "659", "SERGIO FARIAS FLORES", "", "PORTERO", "ACTIVO"],
      ["STF-074", "467", "MARIO MUÑOZ ESCOBAR", "", "PORTERO", "ACTIVO"],
      ["STF-075", "628", "FERNANDO AMIGO ALLENDE", "", "PORTERO", "ACTIVO"],
      ["STF-076", "204", "LUIS OMAR FUENTES DIAZ", "", "PORTERO", "ACTIVO"],
      ["STF-077", "464", "JOSE VIELMA DIAZ", "", "PORTERO", "ACTIVO"],
      ["STF-078", "510", "JUAN IGNACIO CESPEDES AZOCAR", "", "PORTERO", "ACTIVO"]
    ];
    shStaff.getRange(2, 1, defaultStaff.length, 6).setValues(defaultStaff);
  }

  // Sembrar Inventario Oficial (20 Body Axon 4 + 21 Radios Kenwood NX-100 + 21 Pilas) si está vacía
  const shInv = ss.getSheetByName(SHEETS.INVENTARIO_EQUIPOS);
  if (shInv && shInv.getLastRow() <= 1) {
    const seedTs = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd-MM-yyyy HH:mm:ss");
    const bodycamsSeed = [
      ["001", "D01B0863G"], ["002", "D01B0215F"], ["003", "D01B0594G"], ["004", "D01B0165G"], ["005", "D01B0242G"],
      ["006", "D01B0253G"], ["007", "D01B0851G"], ["008", "D01B0510F"], ["009", "D01B0586G"], ["010", "D01B0948G"],
      ["011", "D01B0760G"], ["012", "D01B0635F"], ["013", "D01B0621G"], ["014", "D01B0026G"], ["015", "D01B0083F"],
      ["016", "D01B11814"], ["017", "D01B859Q"],  ["018", "D01B0539W"], ["019", "D01B0316W"], ["020", "D01B0827Y"]
    ];
    const radioCodesSeed = [
      "P01","P02","P03","P04","P05","P06","P07","P08","P09","P10","P11","P12","P13","P14","P15",
      "M01","M02","M03","M04","M05","M06"
    ];
    const invRows = [];
    bodycamsSeed.forEach(b => {
      invRows.push(["INV-BC-" + b[0], "BODYCAM", b[0], "Body Axon 4 — " + b[1], "OPERATIVO", "", "Sistema", seedTs]);
    });
    radioCodesSeed.forEach(rc => {
      invRows.push(["INV-RD-" + rc, "RADIO", rc, "Kenwood NX-100", "OPERATIVO", "", "Sistema", seedTs]);
    });
    radioCodesSeed.forEach(rc => {
      invRows.push(["INV-PL-" + rc, "PILA", rc, "Pila Radio Kenwood NX-100 (" + rc + ")", "OPERATIVO", "", "Sistema", seedTs]);
    });
    const rngInv = shInv.getRange(2, 1, invRows.length, 8);
    rngInv.setNumberFormat("@");
    rngInv.setValues(invRows);
  }

  obtenerCarpetaEvidencias();
  Logger.log("¡Todas las hojas de Inspectores y CENCO CAD (14 pestañas) y Drive están listas!");
}

/**
 * Alias de seguridad por si Apps Script ejecuta myFunction() por defecto.
 */
function myFunction() {
  inicializarHojas();
}

function obtenerSpreadsheet() {
  if (CONFIG.SPREADSHEET_ID && CONFIG.SPREADSHEET_ID.trim() !== "") {
    return SpreadsheetApp.openById(CONFIG.SPREADSHEET_ID.trim());
  }
  return SpreadsheetApp.getActiveSpreadsheet();
}

/**
 * Sirve la aplicación web completa cuando se abre el enlace /exec en el navegador,
 * o responde datos JSON si se consulta con ?action=bootstrap.
 */
function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? e.parameter.action : "";

    if (!action) {
      const candidateFiles = ["Index", "index", "pe_a_seguro_inspectores"];
      for (let i = 0; i < candidateFiles.length; i++) {
        try {
          return HtmlService.createHtmlOutputFromFile(candidateFiles[i])
            .setTitle("Peña Seguro 1410 - Inspectores y Administración")
            .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
            .addMetaTag("viewport", "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no");
        } catch (ignore) {}
      }

      // Si no se creó el archivo Index.html dentro de Apps Script, devolver HtmlService (evita el bloqueo multi-cuenta de ContentService)
      const statusHtml = `
        <!DOCTYPE html>
        <html lang="es">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Peña Seguro 1410 - API Conectada</title>
          <style>
            body { font-family: Arial, sans-serif; background: #0f172a; color: #fff; display: flex; align-items: center; justify-content: center; min-height: 95vh; margin: 0; padding: 16px; }
            .card { background: #1e3a8a; border: 1px solid #3b82f6; border-radius: 16px; max-width: 480px; padding: 28px; text-align: center; box-shadow: 0 15px 30px rgba(0,0,0,0.4); }
            .badge { background: #10b981; color: #fff; padding: 6px 14px; border-radius: 999px; font-size: 12px; font-weight: bold; display: inline-block; margin-bottom: 12px; }
            h1 { margin: 0 0 8px 0; font-size: 22px; }
            p { color: #bfdbfe; font-size: 14px; line-height: 1.5; }
            a { display: inline-block; margin-top: 14px; background: #facc15; color: #1e3a8a; font-weight: bold; text-decoration: none; padding: 12px 20px; border-radius: 10px; }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="badge">✓ BACKEND GOOGLE APPS SCRIPT ACTIVO</div>
            <h1>PEÑA SEGURO 1410</h1>
            <p>Tu conexión con la planilla <strong>BD_Peña_Seguro_1410_Inspectores</strong> está operativa y recibiendo datos desde tu aplicación web.</p>
            <a href="https://docs.google.com/spreadsheets/d/${CONFIG.SPREADSHEET_ID}/edit" target="_blank">Abrir Planilla Excel en Drive</a>
          </div>
        </body>
        </html>`;
      return HtmlService.createHtmlOutput(statusHtml)
        .setTitle("Peña Seguro 1410 - API Activa")
        .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }

    if (action === "bootstrap" || action === "getCompletedTasks") {
      const forceFresh = Boolean(e && e.parameter && (e.parameter.fresh === "1" || e.parameter.nocache === "1"));
      return respuestaJSON(apiGetBootstrapData(forceFresh));
    }

    if (action === "gpsLive") {
      return respuestaJSON(apiGetGpsLive());
    }

    if (action === "mantenimientoBootstrap") {
      const freshM = Boolean(e && e.parameter && e.parameter.fresh === "1");
      return respuestaJSON(apiGetMantenimientoBootstrap(freshM));
    }

    if (action === "cadHistory") {
      return respuestaJSON(apiGetCadHistory());
    }

    if (action === "fiscalizacionesHistory") {
      return respuestaJSON(apiGetFiscalizacionesHistory());
    }

    if (action === "lprWatchlist") {
      const freshL = Boolean(e && e.parameter && e.parameter.fresh === "1");
      return respuestaJSON(apiGetLprWatchlist(freshL));
    }

    if (action === "comercioLogin") {
      const telParam = (e && e.parameter && e.parameter.telefono) ? String(e.parameter.telefono) : "";
      const camaraParam = (e && e.parameter && e.parameter.camara) ? String(e.parameter.camara) : "";
      return respuestaJSON(apiGetComercioLogin(telParam, camaraParam));
    }

    if (action === "comercioPanicPoll") {
      return respuestaJSON(apiGetComercioPanicFast());
    }

    if (action === "comercioAlertStatus") {
      const folioParam = (e && e.parameter && e.parameter.folioId) ? String(e.parameter.folioId).trim() : "";
      const localParam = (e && e.parameter && e.parameter.localId) ? String(e.parameter.localId).trim() : "";
      return respuestaJSON(apiGetComercioAlertStatus(folioParam, localParam));
    }

    if (action === "iaEventos") {
      return respuestaJSON(apiGetIaEventos(e && e.parameter ? e.parameter : {}));
    }

    if (action === "academiaCertificados") {
      return respuestaJSON(apiGetAcademiaCertificados());
    }

    if (action === "porteriaHistory") {
      return respuestaJSON(apiGetPorteriaHistory());
    }

    if (action === "geocode") {
      const qParam = (e && e.parameter && e.parameter.q) ? String(e.parameter.q) : "";
      return respuestaJSON(apiGeocodePenaflor(qParam));
    }

    if (action === "reverseGeocode") {
      const latParam = (e && e.parameter && e.parameter.lat) ? Number(e.parameter.lat) : NaN;
      const lngParam = (e && e.parameter && e.parameter.lng) ? Number(e.parameter.lng) : NaN;
      return respuestaJSON(apiReverseGeocodePenaflor(latParam, lngParam));
    }

    return respuestaJSON({ ok: true, service: "Peña Seguro 1410 API" });
  } catch (err) {
    return respuestaJSON({ ok: false, error: err.toString() });
  }
}

/**
 * Recibe envíos POST desde GitHub Pages o dispositivos móviles.
 */
function doPost(e) {
  try {
    let payload = {};
    if (e.postData && e.postData.contents) {
      payload = JSON.parse(e.postData.contents);
    } else if (e.parameter && e.parameter.payload) {
      payload = JSON.parse(e.parameter.payload);
    }
    const result = apiHandleAction(payload);
    return respuestaJSON(result);
  } catch (err) {
    return respuestaJSON({ ok: false, error: err.toString() });
  }
}

/**
 * Geocodificación precisa en Peñaflor usando Google Maps (Maps.newGeocoder) + caché 6h.
 * Rechaza coincidencias genéricas a nivel de comuna para evitar pines en el centro de Peñaflor.
 */
function apiGeocodePenaflor(rawQuery) {
  try {
    const clean = String(rawQuery || "")
      .replace(/\(-?\d+\.\d+\s*,\s*-?\d+\.\d+\)/g, "")
      .replace(/,?\s*peñaflor\s*,?\s*(regi[oó]n metropolitana)?\s*,?\s*(chile)?/gi, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!clean || clean.length < 3) return { ok: false, error: "Dirección vacía" };

    const cacheKey = "GEO_V2_" + Utilities.base64EncodeWebSafe(clean.toUpperCase()).slice(0, 180);
    const cache = CacheService.getScriptCache();
    const cached = cache.get(cacheKey);
    if (cached) {
      try { return JSON.parse(cached); } catch (eC) {}
    }

    const geocoder = Maps.newGeocoder()
      .setRegion("cl")
      .setLanguage("es")
      .setBounds(-33.665, -70.965, -33.545, -70.815);

    const queryStr = clean + ", Peñaflor, Región Metropolitana, Chile";
    const resp = geocoder.geocode(queryStr);
    if (!resp || resp.status !== "OK" || !Array.isArray(resp.results) || resp.results.length === 0) {
      return { ok: false, status: resp ? resp.status : "NO_RESPONSE" };
    }

    const specificTypes = {
      street_address: true, route: true, intersection: true, premise: true,
      subpremise: true, point_of_interest: true, establishment: true,
      neighborhood: true, sublocality: true, sublocality_level_1: true, park: true
    };
    const picked = resp.results.find(r => {
      if (!r || !r.geometry || !r.geometry.location) return false;
      const la = Number(r.geometry.location.lat);
      const lo = Number(r.geometry.location.lng);
      if (isNaN(la) || isNaN(lo)) return false;
      if (la < -33.67 || la > -33.54 || lo < -70.97 || lo > -70.81) return false;
      const types = Array.isArray(r.types) ? r.types : [];
      return types.some(t => specificTypes[t]);
    });

    if (!picked) {
      return { ok: false, status: "NOT_SPECIFIC_IN_PENAFLOR" };
    }

    const out = {
      ok: true,
      lat: Number(picked.geometry.location.lat),
      lon: Number(picked.geometry.location.lng),
      displayName: String(picked.formatted_address || clean),
      locationType: String((picked.geometry && picked.geometry.location_type) || ""),
      provider: "GOOGLE_MAPS"
    };
    try { cache.put(cacheKey, JSON.stringify(out), 21600); } catch (ePut) {}
    return out;
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

/**
 * Geocodificación inversa (lat, lng -> calle y numeración real) usando Google Maps + caché 6h.
 */
function apiReverseGeocodePenaflor(lat, lng) {
  try {
    if (isNaN(lat) || isNaN(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return { ok: false, error: "Coordenadas inválidas" };
    }
    const cacheKey = "RGEO_V2_" + lat.toFixed(4) + "_" + lng.toFixed(4);
    const cache = CacheService.getScriptCache();
    const cached = cache.get(cacheKey);
    if (cached) {
      try { return JSON.parse(cached); } catch (eC) {}
    }

    const geocoder = Maps.newGeocoder().setRegion("cl").setLanguage("es");
    const resp = geocoder.reverseGeocode(lat, lng);
    if (!resp || resp.status !== "OK" || !Array.isArray(resp.results) || resp.results.length === 0) {
      return { ok: false, status: resp ? resp.status : "NO_RESPONSE" };
    }

    const best = resp.results.find(r => Array.isArray(r.types) && (r.types.indexOf("street_address") >= 0 || r.types.indexOf("route") >= 0 || r.types.indexOf("premise") >= 0)) || resp.results[0];
    let route = "";
    let streetNum = "";
    let comuna = "";
    if (Array.isArray(best.address_components)) {
      best.address_components.forEach(c => {
        const ts = Array.isArray(c.types) ? c.types : [];
        if (ts.indexOf("route") >= 0 && !route) route = c.long_name || c.short_name || "";
        if (ts.indexOf("street_number") >= 0 && !streetNum) streetNum = c.long_name || c.short_name || "";
        if ((ts.indexOf("locality") >= 0 || ts.indexOf("administrative_area_level_3") >= 0) && !comuna) comuna = c.long_name || "";
      });
    }
    let shortAddr = "";
    if (route) {
      shortAddr = streetNum ? (route + " " + streetNum) : route;
      if (comuna) shortAddr += ", " + comuna;
    } else {
      shortAddr = String(best.formatted_address || "").replace(/,?\s*Regi[oó]n Metropolitana.*$/i, "").replace(/,?\s*Chile$/i, "").trim();
    }

    const out = {
      ok: true,
      address: shortAddr || String(best.formatted_address || ""),
      formatted: String(best.formatted_address || ""),
      provider: "GOOGLE_MAPS"
    };
    try { cache.put(cacheKey, JSON.stringify(out), 21600); } catch (ePut) {}
    return out;
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

/**
 * Optimización para alta concurrencia (hasta 100 usuarios simultáneos):
 * Evita re-verificar las 19 pestañas y Drive en cada lectura/escritura.
 */
function ensureSheetsInitializedFast() {
  try {
    const cache = CacheService.getScriptCache();
    if (cache.get("SHEETS_INIT_OK_V131") === "1") return;
    inicializarHojas();
    cache.put("SHEETS_INIT_OK_V131", "1", 21600); // 6 horas
  } catch (e) {
    inicializarHojas();
  }
}

function getChunkedCache(prefix) {
  try {
    const cache = CacheService.getScriptCache();
    const metaRaw = cache.get(prefix + "_META");
    if (!metaRaw) return null;
    const meta = JSON.parse(metaRaw);
    if (!meta || !meta.chunks) return null;
    const keys = [];
    for (let i = 0; i < meta.chunks; i++) keys.push(prefix + "_C_" + i);
    const map = cache.getAll(keys);
    let fullStr = "";
    for (let i = 0; i < meta.chunks; i++) {
      const part = map[prefix + "_C_" + i];
      if (part === undefined || part === null) return null;
      fullStr += part;
    }
    return JSON.parse(fullStr);
  } catch (e) {
    return null;
  }
}

function putChunkedCache(prefix, obj, ttlSec) {
  try {
    const cache = CacheService.getScriptCache();
    const fullStr = JSON.stringify(obj);
    const CHUNK_SIZE = 90000;
    const count = Math.ceil(fullStr.length / CHUNK_SIZE);
    if (count > 15) return false;
    const batch = {};
    batch[prefix + "_META"] = JSON.stringify({ chunks: count, ts: Date.now() });
    for (let i = 0; i < count; i++) {
      batch[prefix + "_C_" + i] = fullStr.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    }
    cache.putAll(batch, ttlSec || 25);
    return true;
  } catch (e) {
    return false;
  }
}

function getCachedBootstrapData() {
  return getChunkedCache("BOOT_CACHE_V47");
}

function setCachedBootstrapData(obj) {
  putChunkedCache("BOOT_CACHE_V47", obj, 25);
}

function invalidateBootstrapCache() {
  try {
    const cache = CacheService.getScriptCache();
    cache.removeAll([
      "BOOT_CACHE_META_V46",
      "BOOT_CACHE_V47_META",
      "MAINT_BOOT_CACHE_V1",
      "MAINT_BOOT_V2_META",
      "LPR_WATCHLIST_V1"
    ]);
  } catch (e) {}
}

/**
 * Endpoint ultra-rápido para LPR local (engine.py) y analitica-ia.html (~10 KB, caché 30s).
 */
function apiGetLprWatchlist(forceRefresh) {
  const cache = CacheService.getScriptCache();
  if (!forceRefresh) {
    try {
      const raw = cache.get("LPR_WATCHLIST_V1");
      if (raw) return JSON.parse(raw);
    } catch (e) {}
  }
  const ss = obtenerSpreadsheet();
  const shRob = ss.getSheetByName(SHEETS.INTEL_ROBADOS);
  const intelRobados = [];
  if (shRob && shRob.getLastRow() > 1) {
    const rows = shRob.getRange(2, 1, shRob.getLastRow() - 1, 11).getDisplayValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        intelRobados.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          patente: String(r[2]).trim().toUpperCase().replace(/[^A-Z0-9]/g, ""),
          marcaModelo: String(r[3]).trim(),
          color: String(r[4]).trim(),
          tipoEncargo: String(r[5]).trim() || "ROBO VEHÍCULO",
          cuadrante: String(r[6]).trim(),
          estado: String(r[7]).trim().toUpperCase() || "ENCARGO VIGENTE",
          observaciones: String(r[8]).trim(),
          foto: String(r[9]).trim(),
          registradoPor: String(r[10]).trim()
        });
      }
    });
  }
  const out = { ok: true, lite: "lprWatchlist", intelRobados: intelRobados };
  try { cache.put("LPR_WATCHLIST_V1", JSON.stringify(out), 30); } catch (e) {}
  return out;
}


/**
 * Endpoint bajo demanda para Histórico Completo CAD (todos los procedimientos y turnos desde el día 1).
 * Se invoca SOLO al abrir Bitácora Unificada, Reportes o Historial de Turnos para no inflar el bootstrap en vivo.
 */
function apiGetCadHistory() {
  const ss = obtenerSpreadsheet();
  const shCencoBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
  const cencoIncidents = [];
  if (shCencoBit && shCencoBit.getLastRow() > 1) {
    const numCols = Math.min(24, Math.max(20, shCencoBit.getLastColumn()));
    const rows = shCencoBit.getRange(2, 1, shCencoBit.getLastRow() - 1, numCols).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        let historial = [];
        try { historial = r[23] ? JSON.parse(String(r[23])) : []; } catch (ignore) { historial = []; }
        const rawImgs = String(r[20] || "").trim();
        cencoIncidents.push({
          folioId: String(r[0]).trim(), fechaIngreso: String(r[1]).trim(),
          origen: String(r[2]).trim() || "LLAMADO 1410",
          estado: String(r[3]).trim().toUpperCase() || "PENDIENTE_DESPACHO",
          prioridad: String(r[4]).trim().toUpperCase() || "MEDIA",
          categoria: String(r[5]).trim(), subcategoria: String(r[6]).trim(),
          cuadrante: String(r[7]).trim(), direccion: String(r[8]).trim(),
          referenciaCamara: String(r[9]).trim(), denunciante: String(r[10]).trim(),
          telefono: String(r[11]).trim(), detalle: String(r[12]).trim(),
          ingresadoPor: String(r[13]).trim(), despachador: String(r[14]).trim(),
          movilesAsignados: String(r[15]).trim(), horaDespacho: String(r[16]).trim(),
          horaArribo: String(r[17]).trim(), horaCierre: String(r[18]).trim(),
          resolucion: String(r[19]).trim(),
          imagenes: rawImgs && rawImgs !== "Sin foto" ? rawImgs.split(/\s*\|\s*/).filter(Boolean) : [],
          turnoCencoId: String(r[21] || "").trim(), procInspectorId: String(r[22] || "").trim(),
          historial: Array.isArray(historial) ? historial : []
        });
      }
    });
  }

  const shCencoTurnos = ss.getSheetByName(SHEETS.CENCO_TURNOS);
  const cencoShifts = [];
  if (shCencoTurnos && shCencoTurnos.getLastRow() > 1) {
    const numColsT = Math.min(16, Math.max(15, shCencoTurnos.getLastColumn()));
    const rows = shCencoTurnos.getRange(2, 1, shCencoTurnos.getLastRow() - 1, numColsT).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        let conformacionObj = null;
        try { conformacionObj = r[15] ? JSON.parse(String(r[15])) : null; } catch (ignore) { conformacionObj = null; }
        cencoShifts.push({
          turnoCencoId: String(r[0]).trim(), fechaInicio: String(r[1]).trim(),
          rut: String(r[2]).trim(), operador: String(r[3]).trim(),
          rolCenco: String(r[4]).trim(), puesto: String(r[5]).trim(),
          rangoHorario: String(r[6]).trim(), novedadesInicio: String(r[7]).trim(),
          estado: String(r[8]).trim().toUpperCase() || "ACTIVO",
          fechaCierre: String(r[9]).trim(), totalIngresados: Number(r[10] || 0),
          totalDespachados: Number(r[11] || 0), totalFinalizados: Number(r[12] || 0),
          resumenCierre: String(r[13]).trim(), pdfUrl: String(r[14]).trim(),
          conformacion: conformacionObj
        });
      }
    });
  }

  const shTurnos = ss.getSheetByName(SHEETS.TURNOS);
  const recentShifts = [];
  if (shTurnos && shTurnos.getLastRow() > 1) {
    shTurnos.getRange(2, 1, shTurnos.getLastRow() - 1, 17).getDisplayValues().reverse().forEach(r => {
      if (String(r[0]).trim()) {
        recentShifts.push({
          turnoId: String(r[0]).trim(), fechaInicio: String(r[1]).trim(),
          rut: String(r[2]).trim(), rangoHorario: String(r[3]).trim(),
          movil: String(r[4]).trim(), cuadrante: String(r[5]).trim(),
          kmInicial: Number(String(r[6] || "0").replace(/[^\d.-]/g, "")) || 0,
          estadoChecklist: String(r[7]).trim(), itemsMalos: String(r[8]).trim(),
          observaciones: String(r[9]).trim(), estadoTurno: String(r[13]).trim().toUpperCase() || "FINALIZADO",
          fechaTermino: String(r[14]).trim(),
          kmTermino: Number(String(r[15] || "0").replace(/[^\d.-]/g, "")) || 0,
          kmRecorridos: Number(String(r[16] || "0").replace(/[^\d.-]/g, "")) || 0
        });
      }
    });
  }

  return { ok: true, fullHistory: true, cencoIncidents: cencoIncidents, cencoShifts: cencoShifts, recentShifts: recentShifts };
}

/**
 * Endpoint ultra-rápido exclusivo para mantenimiento.html (solo lee 5 hojas livianas en lugar de las 20+ hojas del CAD).
 */
function apiGetMantenimientoBootstrap(forceRefresh) {
  if (!forceRefresh) {
    const cached = getChunkedCache("MAINT_BOOT_V2");
    if (cached && cached.ok) return cached;
  }
  ensureSheetsInitializedFast();
  const ss = obtenerSpreadsheet();

  // 1. Usuarios (solo activos)
  const shUsers = ss.getSheetByName(SHEETS.USUARIOS);
  const users = [];
  if (shUsers && shUsers.getLastRow() > 1) {
    const uRows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, 6).getDisplayValues();
    uRows.forEach(r => {
      if (String(r[0]).trim()) {
        users.push({
          rut: String(r[0]).trim(),
          nombre: String(r[1]).trim(),
          cargo: String(r[2]).trim(),
          password: String(r[3]).trim(),
          rol: String(r[4]).trim().toUpperCase() || "INSPECTOR",
          estado: String(r[5]).trim().toUpperCase() || "ACTIVO"
        });
      }
    });
  }

  // 2. Flota (Config_Flota, hasta 17 cols: incluye bloqueo/mantención)
  const shFlota = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
  const fleet = [];
  if (shFlota && shFlota.getLastRow() > 1) {
    const numCols = Math.min(17, Math.max(6, shFlota.getLastColumn()));
    const fRows = shFlota.getRange(2, 1, shFlota.getLastRow() - 1, numCols).getValues();
    const fmtIsoDocDate = (v) => {
      if (!v) return "";
      if (v instanceof Date && !isNaN(v.getTime())) {
        return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
      return String(v).trim().slice(0, 10);
    };
    fRows.forEach(r => {
      if (String(r[0]).trim()) {
        const rawUlt = r.length > 7 ? r[7] : "";
        const rawUrea = r.length > 13 ? r[13] : "";
        fleet.push({
          id: String(r[0]).trim(),
          nombre: String(r[1]).trim(),
          tipo: String(r[2]).trim(),
          patente: String(r[3]).trim(),
          estado: String(r[4]).trim().toUpperCase() || "OPERATIVO",
          cuadranteBase: String(r[5]).trim(),
          kmActual: Number(r[6] || 0),
          kmUltimaMantencion: (rawUlt !== "" && rawUlt !== null && !isNaN(Number(rawUlt))) ? Number(rawUlt) : "",
          fechaUltimaMantencion: r.length > 8 ? String(r[8] || "").trim() : "",
          docPermisoVenc: r.length > 9 ? fmtIsoDocDate(r[9]) : "",
          docHomologacionVenc: r.length > 10 ? fmtIsoDocDate(r[10]) : "",
          docSoapVenc: r.length > 11 ? fmtIsoDocDate(r[11]) : "",
          docRevTecnicaVenc: r.length > 12 ? fmtIsoDocDate(r[12]) : "",
          kmCambioUrea: (rawUrea !== "" && rawUrea !== null && !isNaN(Number(rawUrea))) ? Number(rawUrea) : "",
          motivoBloqueo: r.length > 14 ? String(r[14] || "").trim() : "",
          bloqueadoPor: r.length > 15 ? String(r[15] || "").trim() : "",
          fechaBloqueo: r.length > 16 ? String(r[16] || "").trim() : ""
        });
      }
    });
  }

  // 3. Alertas de Flota (getDisplayValues para evitar conversión de "1/4" en fecha)
  const shAlertas = ss.getSheetByName(SHEETS.ALERTAS_FLOTA);
  const fleetAlerts = [];
  if (shAlertas && shAlertas.getLastRow() > 1) {
    const count = Math.min(300, shAlertas.getLastRow() - 1);
    const startRow = shAlertas.getLastRow() - count + 1;
    const aRows = shAlertas.getRange(startRow, 1, count, 16).getDisplayValues();
    aRows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        fleetAlerts.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          movil: String(r[2]).trim(),
          cuadrante: String(r[3]).trim(),
          inspector: String(r[4]).trim(),
          categoria: String(r[5]).trim(),
          prioridad: String(r[6]).trim().toUpperCase() || "MEDIA",
          itemLabel: String(r[7]).trim(),
          estadoReportado: String(r[8]).trim(),
          accionRecomendada: String(r[9]).trim(),
          observaciones: String(r[10]).trim(),
          foto: String(r[11]).trim(),
          estadoGestion: String(r[12]).trim().toUpperCase() || "PENDIENTE",
          fechaResolucion: String(r[13]).trim(),
          resueltoPor: String(r[14]).trim(),
          notaResolucion: String(r[15]).trim()
        });
      }
    });
  }

  // 4. Últimos 80 checklists de flota (Turnos_y_Checklist)
  const shTurnos = ss.getSheetByName(SHEETS.TURNOS);
  const recentShifts = [];
  if (shTurnos && shTurnos.getLastRow() > 1) {
    const tCount = Math.min(80, shTurnos.getLastRow() - 1);
    const tStart = shTurnos.getLastRow() - tCount + 1;
    const tRows = shTurnos.getRange(tStart, 1, tCount, 17).getDisplayValues();
    tRows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        recentShifts.push({
          turnoId: String(r[0]).trim(),
          fechaInicio: String(r[1]).trim(),
          rut: String(r[2]).trim(),
          rangoHorario: String(r[3]).trim(),
          movil: String(r[4]).trim(),
          cuadrante: String(r[5]).trim(),
          kmInicial: Number(String(r[6] || "0").replace(/[^\d.-]/g, "")) || 0,
          estadoChecklist: String(r[7]).trim(),
          itemsMalos: String(r[8]).trim(),
          observaciones: String(r[9]).trim(),
          fotoGeneral: String(r[10]).trim(),
          fotoDesperfecto: String(r[11]).trim(),
          estadoTurno: String(r[13]).trim().toUpperCase() || "FINALIZADO",
          fechaTermino: String(r[14]).trim(),
          kmTermino: Number(String(r[15] || "0").replace(/[^\d.-]/g, "")) || 0,
          kmRecorridos: Number(String(r[16] || "0").replace(/[^\d.-]/g, "")) || 0
        });
      }
    });
  }

  // 5. Directorio de correos
  const shEmails = ss.getSheetByName(SHEETS.CORREOS_DESTINATARIOS);
  const emailDirectory = [];
  if (shEmails && shEmails.getLastRow() > 1) {
    const eRows = shEmails.getRange(2, 1, shEmails.getLastRow() - 1, 5).getDisplayValues();
    eRows.forEach(r => {
      if (String(r[2]).trim()) {
        emailDirectory.push({
          id: String(r[0]).trim(),
          nombre: String(r[1]).trim(),
          correo: String(r[2]).trim(),
          cargo: String(r[3]).trim(),
          area: String(r[4]).trim()
        });
      }
    });
  }

  const out = {
    ok: true,
    lite: "mantenimiento",
    users: users,
    fleet: fleet,
    fleetAlerts: fleetAlerts,
    recentShifts: recentShifts,
    emailDirectory: emailDirectory
  };
  putChunkedCache("MAINT_BOOT_V2", out, 25);
  return out;
}

/**
 * Carga todos los datos maestros desde el Excel en Drive (con caché RAM compartida 20s para 100 usuarios).
 */
function apiGetBootstrapData(forceRefresh) {
  if (!forceRefresh) {
    const cached = getCachedBootstrapData();
    if (cached && cached.ok) return cached;
  }
  ensureSheetsInitializedFast();
  const ss = obtenerSpreadsheet();
  const todayStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");

  // 1. Usuarios
  const shUsers = ss.getSheetByName(SHEETS.USUARIOS);
  const users = [];
  if (shUsers && shUsers.getLastRow() > 1) {
    const rows = shUsers.getRange(2, 1, shUsers.getLastRow() - 1, 7).getValues();
    rows.forEach(r => {
      if (String(r[0]).trim()) {
        users.push({
          rut: String(r[0]).trim(),
          nombre: String(r[1]).trim(),
          cargo: String(r[2]).trim(),
          password: String(r[3]).trim(),
          rol: String(r[4]).trim().toUpperCase() || "INSPECTOR",
          estado: String(r[5]).trim().toUpperCase() || "ACTIVO",
          fechaCreacion: String(r[6]).trim()
        });
      }
    });
  }

  // 2. Catálogo de Tareas
  const shCat = ss.getSheetByName(SHEETS.CATALOGO_TAREAS);
  const tasksCatalog = [];
  if (shCat && shCat.getLastRow() > 1) {
    const rows = shCat.getRange(2, 1, shCat.getLastRow() - 1, 5).getValues();
    rows.forEach(r => {
      if (String(r[0]).trim()) {
        tasksCatalog.push({
          id: String(r[0]).trim(),
          rango: String(r[1]).trim().toUpperCase(),
          cuadrante: String(r[2]).trim().toUpperCase(),
          desc: String(r[3]).trim(),
          estado: String(r[4]).trim().toUpperCase() || "ACTIVA"
        });
      }
    });
  }

  // 3. Flota (incluyendo kilometraje actual y control de mantenciones)
  const shFlota = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
  const fleet = [];
  const maxKmByVehicle = {};

  // Escanear últimos kilometrajes conocidos en Turnos y Cierres para mantener kmActual sincronizado
  const shTurnosKm = ss.getSheetByName(SHEETS.TURNOS);
  if (shTurnosKm && shTurnosKm.getLastRow() > 1) {
    const tRows = shTurnosKm.getRange(2, 1, shTurnosKm.getLastRow() - 1, 16).getValues();
    tRows.forEach(r => {
      const key = String(r[4] || "").trim().toUpperCase();
      if (!key) return;
      const kmIni = Number(r[6] || 0);
      const kmFin = Number(r[15] || 0);
      const best = Math.max(isNaN(kmIni) ? 0 : kmIni, isNaN(kmFin) ? 0 : kmFin);
      if (best > (maxKmByVehicle[key] || 0)) {
        maxKmByVehicle[key] = best;
      }
    });
  }
  const shCierresKm = ss.getSheetByName(SHEETS.CIERRES);
  if (shCierresKm && shCierresKm.getLastRow() > 1) {
    const cRows = shCierresKm.getRange(2, 1, shCierresKm.getLastRow() - 1, 9).getValues();
    cRows.forEach(r => {
      const key = String(r[5] || "").trim().toUpperCase();
      if (!key) return;
      const kmFin = Number(r[8] || 0);
      if (!isNaN(kmFin) && kmFin > (maxKmByVehicle[key] || 0)) {
        maxKmByVehicle[key] = kmFin;
      }
    });
  }

  if (shFlota && shFlota.getLastRow() > 1) {
    const numCols = Math.min(17, Math.max(6, shFlota.getLastColumn()));
    const rows = shFlota.getRange(2, 1, shFlota.getLastRow() - 1, numCols).getValues();
    const fmtIsoDocDate = (v) => {
      if (!v) return "";
      if (v instanceof Date && !isNaN(v.getTime())) {
        return Utilities.formatDate(v, Session.getScriptTimeZone(), "yyyy-MM-dd");
      }
      return String(v).trim().slice(0, 10);
    };
    rows.forEach(r => {
      if (String(r[0]).trim()) {
        const nombre = String(r[1]).trim();
        const hasExplicitKm = r[6] !== "" && r[6] !== null && r[6] !== undefined && !isNaN(Number(r[6]));
        const storedKm = hasExplicitKm ? Number(r[6]) : 0;
        const inferredKm = maxKmByVehicle[nombre.toUpperCase()] || 0;
        // Config_Flota es la fuente oficial única (respeta incluso kmActual = 0 si fue guardado explícitamente)
        const kmActual = hasExplicitKm ? storedKm : inferredKm;
        const rawUltima = r.length > 7 ? r[7] : "";
        const kmUltimaMantencion = (rawUltima !== "" && rawUltima !== null && rawUltima !== undefined && !isNaN(Number(rawUltima)))
          ? Number(rawUltima)
          : "";
        const rawUrea = r.length > 13 ? r[13] : "";
        const kmCambioUrea = (rawUrea !== "" && rawUrea !== null && rawUrea !== undefined && !isNaN(Number(rawUrea)))
          ? Number(rawUrea)
          : "";
        fleet.push({
          id: String(r[0]).trim(),
          nombre: nombre,
          tipo: String(r[2]).trim(),
          patente: String(r[3]).trim(),
          estado: String(r[4]).trim().toUpperCase() || "OPERATIVO",
          cuadranteBase: String(r[5]).trim(),
          kmActual: kmActual,
          kmUltimaMantencion: kmUltimaMantencion,
          fechaUltimaMantencion: r.length > 8 ? String(r[8] || "").trim() : "",
          docPermisoVenc: r.length > 9 ? fmtIsoDocDate(r[9]) : "",
          docHomologacionVenc: r.length > 10 ? fmtIsoDocDate(r[10]) : "",
          docSoapVenc: r.length > 11 ? fmtIsoDocDate(r[11]) : "",
          docRevTecnicaVenc: r.length > 12 ? fmtIsoDocDate(r[12]) : "",
          kmCambioUrea: kmCambioUrea,
          motivoBloqueo: r.length > 14 ? String(r[14] || "").trim() : "",
          bloqueadoPor: r.length > 15 ? String(r[15] || "").trim() : "",
          fechaBloqueo: r.length > 16 ? String(r[16] || "").trim() : ""
        });
      }
    });
  }

  // 4. Tareas completadas hoy
  const shTareas = ss.getSheetByName(SHEETS.TAREAS);
  const completedTaskIds = [];
  if (shTareas && shTareas.getLastRow() > 1) {
    const rows = shTareas.getRange(2, 1, shTareas.getLastRow() - 1, 4).getValues();
    rows.forEach(r => {
      const rowDate = (r[2] instanceof Date)
        ? Utilities.formatDate(r[2], Session.getScriptTimeZone(), "yyyy-MM-dd")
        : String(r[2] || "").trim().slice(0, 10);
      const taskId = String(r[3] || "").trim();
      if (rowDate === todayStr && taskId && completedTaskIds.indexOf(taskId) === -1) {
        completedTaskIds.push(taskId);
      }
    });
  }

  // 5. Últimos turnos y procedimientos para el Monitor Admin y CENCO CAD
  // Cruzar con Cierres_Turno para garantizar que ningún turno cerrado aparezca como ACTIVO
  const closedTurnoIds = {};
  const shCierresCheck = ss.getSheetByName(SHEETS.CIERRES);
  if (shCierresCheck && shCierresCheck.getLastRow() > 1) {
    const cCount = Math.min(200, shCierresCheck.getLastRow() - 1);
    const cStart = shCierresCheck.getLastRow() - cCount + 1;
    const cIds = shCierresCheck.getRange(cStart, 3, cCount, 1).getValues();
    cIds.forEach(cr => {
      const tid = String(cr[0] || "").trim();
      if (tid) closedTurnoIds[tid] = true;
    });
  }

  const shTurnos = ss.getSheetByName(SHEETS.TURNOS);
  const recentShifts = [];
  const nowMs = Date.now();
  const MAX_SHIFT_AGE_MS = 10 * 60 * 60 * 1000; // 10 horas máximo de vigencia de turno activo (turnos son de 8h)
  const sheetTz = ss.getSpreadsheetTimeZone() || Session.getScriptTimeZone();
  const chileTz = "America/Santiago";
  const chileOffsetStr = Utilities.formatDate(new Date(), chileTz, "XXX"); // ej. "-03:00" o "-04:00"
  function extractWallClockParts(val) {
    if (!val) return null;
    let str = "";
    if (val instanceof Date && !isNaN(val.getTime())) {
      str = Utilities.formatDate(val, sheetTz, "dd-MM-yyyy HH:mm:ss");
    } else {
      str = String(val).replace(/\u00a0/g, " ").trim();
    }
    const m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:[,\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*([ap])\.?\s*m\.?)?)?/i);
    if (!m) return null;
    let hr = Number(m[4] || 0);
    const ampm = (m[7] || "").toLowerCase();
    if (ampm === "p" && hr < 12) hr += 12;
    if (ampm === "a" && hr === 12) hr = 0;
    const pad2 = (n) => (n < 10 ? "0" + n : String(n));
    const y = Number(m[3]), mo = Number(m[2]), d = Number(m[1]), mi = Number(m[5] || 0), se = Number(m[6] || 0);
    return {
      display: pad2(d) + "-" + pad2(mo) + "-" + y + " " + pad2(hr) + ":" + pad2(mi) + ":" + pad2(se),
      isoChile: y + "-" + pad2(mo) + "-" + pad2(d) + "T" + pad2(hr) + ":" + pad2(mi) + ":" + pad2(se) + chileOffsetStr
    };
  }
  function parseFechaTurnoMs(val) {
    if (!val) return NaN;
    const parts = extractWallClockParts(val);
    if (parts) {
      const t = Date.parse(parts.isoChile);
      if (!isNaN(t)) return t;
    }
    const parsed = Date.parse(String(val).trim());
    return isNaN(parsed) ? NaN : parsed;
  }
  if (shTurnos && shTurnos.getLastRow() > 1) {
    const count = Math.min(80, shTurnos.getLastRow() - 1);
    const startRow = shTurnos.getLastRow() - count + 1;
    const rows = shTurnos.getRange(startRow, 1, count, 17).getValues();
    const displayFechas = shTurnos.getRange(startRow, 2, count, 1).getDisplayValues();
    rows.forEach((r, idx) => { r._displayFecha = String((displayFechas[idx] && displayFechas[idx][0]) || "").trim(); });
    rows.reverse().forEach(r => {
      const tid = String(r[0] || "").trim();
      const rawEstado = String(r[13] || "").trim().toUpperCase();
      const fechaFin = String(r[14] || "").trim();
      const kmFinVal = Number(r[15] || 0);
      const rawFechaSrc = r._displayFecha || r[1];
      const wallParts = extractWallClockParts(rawFechaSrc);
      const startMs = parseFechaTurnoMs(rawFechaSrc);
      const isExpired = !isNaN(startMs) && (nowMs - startMs > MAX_SHIFT_AGE_MS);
      const isClosed = rawEstado === "FINALIZADO" || rawEstado === "CERRADO" || Boolean(fechaFin) || kmFinVal > 0 || Boolean(tid && closedTurnoIds[tid]) || isExpired;
      const estadoChecklistStr = String(r[7] || "").trim();
      const detailChecklistStr = String(r[12] || "").trim();
      const isManualRow = tid.toUpperCase().indexOf("MAN-") === 0 || estadoChecklistStr.toLowerCase().indexOf("manual") !== -1;
      recentShifts.push({
        turnoId: tid,
        fechaInicio: wallParts ? wallParts.display : String(r[1]),
        fechaInicioIso: wallParts ? wallParts.isoChile : (!isNaN(startMs) ? new Date(startMs).toISOString() : ""),
        rut: String(r[2]),
        rangoHorario: String(r[3]),
        movil: String(r[4]),
        cuadrante: String(r[5]),
        kmInicial: r[6],
        estadoChecklist: estadoChecklistStr,
        hasChecklist: Boolean(estadoChecklistStr || detailChecklistStr),
        respuestasChecklist: detailChecklistStr,
        itemsMalos: String(r[8]),
        observaciones: String(r[9]),
        fotoGeneral: String(r[10]),
        fotoDesperfecto: String(r[11]),
        estadoTurno: isClosed ? "FINALIZADO" : (rawEstado || "ACTIVO"),
        fechaTermino: fechaFin,
        kmTermino: r[15],
        kmRecorridos: r[16],
        origen: isManualRow ? "MANUAL_CENCO" : "AUTO_CHECKLIST"
      });
    });
  }

  const shProc = ss.getSheetByName(SHEETS.PROCEDIMIENTOS);
  const recentProcedures = [];
  if (shProc && shProc.getLastRow() > 1) {
    const count = Math.min(25, shProc.getLastRow() - 1);
    const startRow = shProc.getLastRow() - count + 1;
    const rows = shProc.getRange(startRow, 1, count, 13).getValues();
    rows.reverse().forEach(r => {
      recentProcedures.push({
        procId: String(r[0]),
        fecha: String(r[1]),
        rut: String(r[3]),
        rango: String(r[4]),
        movil: String(r[5]),
        cuadrante: String(r[6]),
        tipo: String(r[7]),
        direccion: String(r[8]),
        detalle: String(r[9]),
        foto: String(r[10])
      });
    });
  }

  // 6. Alertas de Flota desde Checklist (Alertas_Flota)
  const shAlertas = ss.getSheetByName(SHEETS.ALERTAS_FLOTA);
  const fleetAlerts = [];
  if (shAlertas && shAlertas.getLastRow() > 1) {
    const count = Math.min(300, shAlertas.getLastRow() - 1);
    const startRow = shAlertas.getLastRow() - count + 1;
    const rows = shAlertas.getRange(startRow, 1, count, 16).getDisplayValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        fleetAlerts.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          movil: String(r[2]).trim(),
          cuadrante: String(r[3]).trim(),
          inspector: String(r[4]).trim(),
          categoria: String(r[5]).trim(),
          prioridad: String(r[6]).trim().toUpperCase() || "MEDIA",
          itemLabel: String(r[7]).trim(),
          estadoReportado: String(r[8]).trim(),
          accionRecomendada: String(r[9]).trim(),
          observaciones: String(r[10]).trim(),
          foto: String(r[11]).trim(),
          estadoGestion: String(r[12]).trim().toUpperCase() || "PENDIENTE",
          fechaResolucion: String(r[13]).trim(),
          resueltoPor: String(r[14]).trim(),
          notaResolucion: String(r[15]).trim()
        });
      }
    });
  }

  // 7. Datos CENCO CAD (Bitácora, Turnos, Alertas CCTV, Cámaras, Despachos)
  const shCencoBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
  const cencoIncidents = [];
  if (shCencoBit && shCencoBit.getLastRow() > 1) {
    const count = Math.min(250, shCencoBit.getLastRow() - 1);
    const startRow = shCencoBit.getLastRow() - count + 1;
    const numCols = Math.min(24, Math.max(20, shCencoBit.getLastColumn()));
    const rows = shCencoBit.getRange(startRow, 1, count, numCols).getValues();
    const seenCencoFolios = {};
    const closedStatesMap = { FINALIZADO: true, CANCELADO: true, DESCARTADA: true };
    rows.reverse().forEach(r => {
      const fId = String(r[0] || "").trim();
      if (fId) {
        const estRow = String(r[3] || "").trim().toUpperCase() || "PENDIENTE_DESPACHO";
        if (seenCencoFolios[fId] !== undefined) {
          // Si una fila duplicada más antigua estaba cerrada y la más reciente no, priorizar estado cerrado
          const prevIdx = seenCencoFolios[fId];
          if (closedStatesMap[estRow] && !closedStatesMap[cencoIncidents[prevIdx].estado]) {
            cencoIncidents[prevIdx].estado = estRow;
            cencoIncidents[prevIdx].horaCierre = cencoIncidents[prevIdx].horaCierre || String(r[18] || "").trim();
            cencoIncidents[prevIdx].resolucion = cencoIncidents[prevIdx].resolucion || String(r[19] || "").trim();
          }
          return;
        }
        let historial = [];
        try {
          historial = r[23] ? JSON.parse(String(r[23])) : [];
        } catch (ignore) { historial = []; }
        const rawImgs = String(r[20] || "").trim();
        const imagenes = rawImgs && rawImgs !== "Sin foto"
          ? rawImgs.split(/\s*\|\s*/).filter(Boolean)
          : [];
        seenCencoFolios[fId] = cencoIncidents.length;
        cencoIncidents.push({
          folioId: fId,
          fechaIngreso: String(r[1]).trim(),
          origen: String(r[2]).trim() || "LLAMADO 1410",
          estado: estRow,
          prioridad: String(r[4]).trim().toUpperCase() || "MEDIA",
          categoria: String(r[5]).trim(),
          subcategoria: String(r[6]).trim(),
          cuadrante: String(r[7]).trim(),
          direccion: String(r[8]).trim(),
          referenciaCamara: String(r[9]).trim(),
          denunciante: String(r[10]).trim(),
          telefono: String(r[11]).trim(),
          detalle: String(r[12]).trim(),
          ingresadoPor: String(r[13]).trim(),
          despachador: String(r[14]).trim(),
          movilesAsignados: String(r[15]).trim(),
          horaDespacho: String(r[16]).trim(),
          horaArribo: String(r[17]).trim(),
          horaCierre: String(r[18]).trim(),
          resolucion: String(r[19]).trim(),
          imagenes: imagenes,
          turnoCencoId: String(r[21] || "").trim(),
          procInspectorId: String(r[22] || "").trim(),
          historial: Array.isArray(historial) ? historial : []
        });
      }
    });
  }

  const shCencoTurnos = ss.getSheetByName(SHEETS.CENCO_TURNOS);
  const cencoShifts = [];
  if (shCencoTurnos && shCencoTurnos.getLastRow() > 1) {
    const count = Math.min(40, shCencoTurnos.getLastRow() - 1);
    const startRow = shCencoTurnos.getLastRow() - count + 1;
    const numColsT = Math.min(16, Math.max(15, shCencoTurnos.getLastColumn()));
    const rows = shCencoTurnos.getRange(startRow, 1, count, numColsT).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        let conformacionObj = null;
        try { conformacionObj = r[15] ? JSON.parse(String(r[15])) : null; } catch (ignore) { conformacionObj = null; }
        cencoShifts.push({
          turnoCencoId: String(r[0]).trim(),
          fechaInicio: String(r[1]).trim(),
          rut: String(r[2]).trim(),
          operador: String(r[3]).trim(),
          rolCenco: String(r[4]).trim(),
          puesto: String(r[5]).trim(),
          rangoHorario: String(r[6]).trim(),
          novedadesInicio: String(r[7]).trim(),
          estado: String(r[8]).trim().toUpperCase() || "ACTIVO",
          fechaCierre: String(r[9]).trim(),
          totalIngresados: Number(r[10] || 0),
          totalDespachados: Number(r[11] || 0),
          totalFinalizados: Number(r[12] || 0),
          resumenCierre: String(r[13]).trim(),
          pdfUrl: String(r[14]).trim(),
          conformacion: conformacionObj
        });
      }
    });
  }

  // Auto-saneamiento: solo puede existir 1 turno CENCO ACTIVO vigente (<10.5h) a la vez y los checklists activos deben corresponder a su rangoHorario y ventana
  try {
    const MAX_CENCO_SHIFT_AGE_MS = 10.5 * 60 * 60 * 1000;
    const nowHealStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd-MM-yyyy HH:mm:ss");
    const rawActiveCenco = cencoShifts.filter(s => s && String(s.estado || "").toUpperCase() === "ACTIVO" && String(s.turnoCencoId || "").indexOf("OP-FIN-") !== 0);
    const staleCencoIds = {};
    const validActiveCenco = [];
    rawActiveCenco.forEach(s => {
      const cStartMs = parseFechaTurnoMs(s.fechaInicio);
      const isExpiredCenco = !isNaN(cStartMs) && (nowMs - cStartMs > MAX_CENCO_SHIFT_AGE_MS);
      if (isExpiredCenco) {
        staleCencoIds[s.turnoCencoId] = true;
        s.estado = "FINALIZADO";
        s.fechaCierre = s.fechaCierre || nowHealStr;
      } else {
        validActiveCenco.push(s);
      }
    });
    if (validActiveCenco.length > 1) {
      for (let ai = 1; ai < validActiveCenco.length; ai++) {
        staleCencoIds[validActiveCenco[ai].turnoCencoId] = true;
        validActiveCenco[ai].estado = "FINALIZADO";
        validActiveCenco[ai].fechaCierre = validActiveCenco[ai].fechaCierre || nowHealStr;
      }
    }
    const keepId = validActiveCenco.length > 0 ? validActiveCenco[0].turnoCencoId : "";
    if (Object.keys(staleCencoIds).length > 0 && shCencoTurnos && shCencoTurnos.getLastRow() > 1) {
      const allCencoRows = shCencoTurnos.getRange(2, 1, shCencoTurnos.getLastRow() - 1, 9).getValues();
      for (let ri = 0; ri < allCencoRows.length; ri++) {
        const cid = String(allCencoRows[ri][0] || "").trim();
        const cest = String(allCencoRows[ri][8] || "").trim().toUpperCase();
        if (cid && cid !== keepId && (staleCencoIds[cid] || cest === "ACTIVO")) {
          shCencoTurnos.getRange(ri + 2, 9, 1, 2).setValues([["FINALIZADO", nowHealStr]]);
        }
      }
    }
    const curActiveCenco = validActiveCenco.length > 0 ? validActiveCenco[0] : null;
    const curActiveRango = curActiveCenco ? String(curActiveCenco.rangoHorario || "").trim().toUpperCase() : "";
    if (curActiveRango) {
      const staleShiftIds = {};
      recentShifts.forEach(rs => {
        if (!rs || String(rs.estadoTurno || "").toUpperCase() !== "ACTIVO") return;
        const rRango = String(rs.rangoHorario || "").trim().toUpperCase();
        if (rRango && rRango !== curActiveRango) {
          staleShiftIds[rs.turnoId] = true;
          rs.estadoTurno = "FINALIZADO";
          rs.fechaTermino = rs.fechaTermino || nowHealStr;
        }
      });
      const staleKeys = Object.keys(staleShiftIds);
      if (staleKeys.length > 0 && shTurnos && shTurnos.getLastRow() > 1) {
        const allTRows = shTurnos.getRange(2, 1, shTurnos.getLastRow() - 1, 15).getValues();
        for (let ti = 0; ti < allTRows.length; ti++) {
          const tid = String(allTRows[ti][0] || "").trim();
          const test = String(allTRows[ti][13] || "").trim().toUpperCase();
          const tRango = String(allTRows[ti][3] || "").trim().toUpperCase();
          if (test === "ACTIVO" && (staleShiftIds[tid] || (tRango && tRango !== curActiveRango))) {
            shTurnos.getRange(ti + 2, 14, 1, 2).setValues([["FINALIZADO", nowHealStr]]);
          }
        }
      }
    }
    // Auto-sanear también conformacion.moviles/motoristas del turno CENCO activo si contiene unidades de turnos ya cerrados/otro rango
    if (curActiveCenco && curActiveCenco.conformacion && curActiveRango) {
      const normK = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
      const normN = (v) => String(v || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
      const cencoStartMs = parseFechaTurnoMs(curActiveCenco.fechaInicio);
      const minSameShiftMs = !isNaN(cencoStartMs) ? (cencoStartMs - 90 * 60 * 1000) : (nowMs - 10 * 60 * 60 * 1000);
      const closedTidsSrv = {};
      const activeTidsSrv = {};
      const closedCurrentShiftPairsSrv = {};
      const activeCurrentShiftPairsSrv = {};
      const activeChecklistMovsSrv = {};
      recentShifts.forEach(rs => {
        if (!rs) return;
        const rEst = String(rs.estadoTurno || "").trim().toUpperCase();
        const rRan = String(rs.rangoHorario || "").trim().toUpperCase();
        const rTid = String(rs.turnoId || "").trim();
        const mk = normK(rs.movil);
        const nk = normN(rs.rut);
        const rStartMs = parseFechaTurnoMs(rs.fechaInicioIso || rs.fechaInicio);
        const isSameShiftWindow = !isNaN(rStartMs) && rStartMs >= minSameShiftMs && (!rRan || rRan === curActiveRango);
        if (rEst === "ACTIVO" && (!rRan || rRan === curActiveRango)) {
          if (rTid) activeTidsSrv[rTid] = true;
          if (mk && nk) activeCurrentShiftPairsSrv[mk + "::" + nk] = true;
          if (mk && !activeChecklistMovsSrv[mk]) activeChecklistMovsSrv[mk] = nk;
        } else {
          if (rTid) closedTidsSrv[rTid] = true;
          // Solo registrar pareja cerrada si el cierre corresponde al MISMO turno vigente (nunca por turnos de ayer o días previos)
          if (mk && nk && isSameShiftWindow) closedCurrentShiftPairsSrv[mk + "::" + nk] = true;
        }
      });
      const filterConfArr = (arr) => {
        if (!Array.isArray(arr)) return [];
        return arr.filter(u => {
          if (!u || !u.movil) return false;
          const mk = normK(u.movil);
          const nk = normN(u.nombre);
          const uTid = String(u.turnoId || "").trim();
          if (uTid && closedTidsSrv[uTid] && !activeTidsSrv[uTid]) return false;
          if (mk && nk && closedCurrentShiftPairsSrv[mk + "::" + nk] && !activeCurrentShiftPairsSrv[mk + "::" + nk] && !(uTid && activeTidsSrv[uTid])) return false;
          if (mk && activeChecklistMovsSrv[mk] && nk && activeChecklistMovsSrv[mk] !== nk) return false;
          return true;
        });
      };
      const origMovLen = Array.isArray(curActiveCenco.conformacion.moviles) ? curActiveCenco.conformacion.moviles.length : 0;
      const origMotoLen = Array.isArray(curActiveCenco.conformacion.motoristas) ? curActiveCenco.conformacion.motoristas.length : 0;
      const cleanMovs = filterConfArr(curActiveCenco.conformacion.moviles);
      const cleanMotos = filterConfArr(curActiveCenco.conformacion.motoristas);
      if (cleanMovs.length !== origMovLen || cleanMotos.length !== origMotoLen) {
        curActiveCenco.conformacion.moviles = cleanMovs;
        curActiveCenco.conformacion.motoristas = cleanMotos;
        if (shCencoTurnos && shCencoTurnos.getLastRow() > 1) {
          const cIds = shCencoTurnos.getRange(2, 1, shCencoTurnos.getLastRow() - 1, 1).getValues();
          for (let ci = cIds.length - 1; ci >= 0; ci--) {
            if (String(cIds[ci][0] || "").trim() === String(curActiveCenco.turnoCencoId)) {
              shCencoTurnos.getRange(ci + 2, 16).setValue(JSON.stringify(curActiveCenco.conformacion));
              break;
            }
          }
        }
      }
    }
  } catch (ignoreHeal) {}

  const shCctv = ss.getSheetByName(SHEETS.CENCO_CCTV_ALERTAS);
  const cencoCctvAlerts = [];
  if (shCctv && shCctv.getLastRow() > 1) {
    const count = Math.min(100, shCctv.getLastRow() - 1);
    const startRow = shCctv.getLastRow() - count + 1;
    const rows = shCctv.getRange(startRow, 1, count, 14).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        const rawImgs = String(r[9] || "").trim();
        const imagenes = rawImgs && rawImgs !== "Sin foto"
          ? rawImgs.split(/\s*\|\s*/).filter(Boolean)
          : [];
        cencoCctvAlerts.push({
          alertaId: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          camaraId: String(r[2]).trim(),
          camaraNombre: String(r[3]).trim(),
          cuadrante: String(r[4]).trim(),
          categoria: String(r[5]).trim(),
          prioridad: String(r[6]).trim().toUpperCase() || "ALTA",
          descripcion: String(r[7]).trim(),
          operadorCctv: String(r[8]).trim(),
          imagenes: imagenes,
          estado: String(r[10]).trim().toUpperCase() || "ENVIADA_A_DESPACHADOR",
          movilSugerido: String(r[11]).trim(),
          folioVinculado: String(r[12]).trim(),
          atendidoPor: String(r[13]).trim()
        });
      }
    });
  }

  const shCam = ss.getSheetByName(SHEETS.CENCO_CAMARAS);
  const cencoCameras = [];
  if (shCam && shCam.getLastRow() > 1) {
    const rows = shCam.getRange(2, 1, shCam.getLastRow() - 1, 8).getValues();
    rows.forEach(r => {
      if (String(r[0]).trim()) {
        cencoCameras.push({
          id: String(r[0]).trim(),
          nombre: String(r[1]).trim(),
          cuadrante: String(r[2]).trim(),
          sector: String(r[3]).trim(),
          tipo: String(r[4]).trim(),
          estado: String(r[5]).trim().toUpperCase() || "OPERATIVA",
          gps: String(r[6]).trim(),
          observaciones: String(r[7]).trim()
        });
      }
    });
  }

  const shDesp = ss.getSheetByName(SHEETS.CENCO_DESPACHOS);
  const cencoDispatches = [];
  if (shDesp && shDesp.getLastRow() > 1) {
    const count = Math.min(120, shDesp.getLastRow() - 1);
    const startRow = shDesp.getLastRow() - count + 1;
    const rows = shDesp.getRange(startRow, 1, count, 10).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        cencoDispatches.push({
          despachoId: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          folioId: String(r[2]).trim(),
          movil: String(r[3]).trim(),
          cuadrante: String(r[4]).trim(),
          despachador: String(r[5]).trim(),
          estadoUnidad: String(r[6]).trim().toUpperCase() || "DESPACHADO",
          horaArribo: String(r[7]).trim(),
          horaLiberacion: String(r[8]).trim(),
          observacion: String(r[9]).trim()
        });
      }
    });
  }

  // 8. Datos de Inteligencia Operativa y Mapa de Calor (v24)
  const shMech = ss.getSheetByName(SHEETS.INTEL_MECHEROS);
  const intelMecheros = [];
  if (shMech && shMech.getLastRow() > 1) {
    const rows = shMech.getRange(2, 1, shMech.getLastRow() - 1, 11).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        intelMecheros.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          alias: String(r[2]).trim(),
          cuadrante: String(r[3]).trim(),
          sector: String(r[4]).trim(),
          senas: String(r[5]).trim(),
          riesgo: String(r[6]).trim().toUpperCase() || "ALTO",
          estado: String(r[7]).trim().toUpperCase() || "ACTIVO",
          observaciones: String(r[8]).trim(),
          foto: String(r[9]).trim(),
          registradoPor: String(r[10]).trim()
        });
      }
    });
  }

  const shRob = ss.getSheetByName(SHEETS.INTEL_ROBADOS);
  const intelRobados = [];
  if (shRob && shRob.getLastRow() > 1) {
    const rows = shRob.getRange(2, 1, shRob.getLastRow() - 1, 11).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        intelRobados.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          patente: String(r[2]).trim().toUpperCase().replace(/[^A-Z0-9]/g, ""),
          marcaModelo: String(r[3]).trim(),
          color: String(r[4]).trim(),
          tipoEncargo: String(r[5]).trim() || "ROBO VEHÍCULO",
          cuadrante: String(r[6]).trim(),
          estado: String(r[7]).trim().toUpperCase() || "ENCARGO VIGENTE",
          observaciones: String(r[8]).trim(),
          foto: String(r[9]).trim(),
          registradoPor: String(r[10]).trim()
        });
      }
    });
  }

  const shCalle = ss.getSheetByName(SHEETS.INTEL_CALLE);
  const intelCalle = [];
  if (shCalle && shCalle.getLastRow() > 1) {
    const rows = shCalle.getRange(2, 1, shCalle.getLastRow() - 1, 12).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        intelCalle.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          nombre: String(r[2]).trim(),
          rutEdad: String(r[3]).trim(),
          cuadrante: String(r[4]).trim(),
          ubicacion: String(r[5]).trim(),
          gps: String(r[6]).trim(),
          perfil: String(r[7]).trim(),
          estado: String(r[8]).trim() || "EN SEGUIMIENTO",
          observaciones: String(r[9]).trim(),
          foto: String(r[10]).trim(),
          registradoPor: String(r[11]).trim()
        });
      }
    });
  }

  const shCalor = ss.getSheetByName(SHEETS.INTEL_CALOR);
  const intelPuntosCalor = [];
  if (shCalor && shCalor.getLastRow() > 1) {
    const rows = shCalor.getRange(2, 1, shCalor.getLastRow() - 1, 10).getValues();
    rows.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        intelPuntosCalor.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          tipo: String(r[2]).trim().toUpperCase() || "INCIVILIDAD",
          cuadrante: String(r[3]).trim(),
          direccion: String(r[4]).trim(),
          gps: String(r[5]).trim(),
          estado: String(r[6]).trim().toUpperCase() || "ACTIVO",
          descripcion: String(r[7]).trim(),
          foto: String(r[8]).trim(),
          registradoPor: String(r[9]).trim()
        });
      }
    });
  }

  const shStaffDir = ss.getSheetByName(SHEETS.STAFF_FUNCIONARIOS);
  const staffDirectory = [];
  if (shStaffDir && shStaffDir.getLastRow() > 1) {
    const rows = shStaffDir.getRange(2, 1, shStaffDir.getLastRow() - 1, 6).getValues();
    rows.forEach(r => {
      if (String(r[0]).trim() && String(r[2]).trim()) {
        staffDirectory.push({
          id: String(r[0]).trim(),
          numero: String(r[1]).trim(),
          nombre: String(r[2]).trim(),
          rut: String(r[3]).trim(),
          cargo: String(r[4]).trim().toUpperCase() || "INSPECTOR",
          estado: String(r[5]).trim().toUpperCase() || "ACTIVO"
        });
      }
    });
  }

  const shEmailsDir = ss.getSheetByName(SHEETS.CORREOS_DESTINATARIOS);
  const emailDirectory = [];
  if (shEmailsDir && shEmailsDir.getLastRow() > 1) {
    const rows = shEmailsDir.getRange(2, 1, shEmailsDir.getLastRow() - 1, 5).getValues();
    rows.forEach(r => {
      if (String(r[0]).trim() && String(r[3]).trim()) {
        emailDirectory.push({
          id: String(r[0]).trim(),
          nombre: String(r[1]).trim(),
          cargo: String(r[2]).trim(),
          email: String(r[3]).trim().toLowerCase(),
          estado: String(r[4]).trim().toUpperCase() || "ACTIVO"
        });
      }
    });
  }

  const shCallSrv = ss.getSheetByName(SHEETS.CALLCENTER_SERVICIOS);
  const scheduledServices = [];
  if (shCallSrv && shCallSrv.getLastRow() > 1) {
    const countCS = Math.min(300, shCallSrv.getLastRow() - 1);
    const startCS = shCallSrv.getLastRow() - countCS + 1;
    const rowsCS = shCallSrv.getRange(startCS, 1, countCS, 13).getDisplayValues();
    rowsCS.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        scheduledServices.push({
          id: String(r[0]).trim(),
          fechaCreacion: String(r[1]).trim(),
          fechaProgramada: String(r[2]).trim(),
          horaProgramada: String(r[3]).trim(),
          tipoRequerimiento: String(r[4]).trim(),
          direccion: String(r[5]).trim(),
          cuadrante: String(r[6]).trim(),
          funcionario: String(r[7]).trim(),
          telefono: String(r[8]).trim(),
          descripcion: String(r[9]).trim(),
          estado: String(r[10]).trim().toUpperCase() || "AGENDADO",
          agendadoPor: String(r[11]).trim(),
          folioDespacho: String(r[12]).trim()
        });
      }
    });
  }

  const shComLoc = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
  const comercioLocales = [];
  if (shComLoc && shComLoc.getLastRow() > 1) {
    const numColsCL = Math.min(17, Math.max(16, shComLoc.getLastColumn()));
    const rowsCL = shComLoc.getRange(2, 1, shComLoc.getLastRow() - 1, numColsCL).getDisplayValues();
    rowsCL.forEach(r => {
      if (String(r[0]).trim()) {
        let perms = { robo: true, ambulancia: true, sospechoso: true };
        try {
          if (r[13]) {
            const parsedP = JSON.parse(String(r[13]));
            if (parsedP && typeof parsedP === "object") {
              perms = {
                robo: parsedP.robo !== false,
                ambulancia: parsedP.ambulancia !== false,
                sospechoso: parsedP.sospechoso !== false
              };
            }
          }
        } catch (ignoreP) {}
        const camRaw = (r.length > 16 ? String(r[16] || "") : "").trim().toUpperCase();
        comercioLocales.push({
          id: String(r[0]).trim(),
          fechaRegistro: String(r[1]).trim(),
          nombreLocal: String(r[2]).trim(),
          dueno: String(r[3]).trim(),
          rut: String(r[4]).trim(),
          telefono: String(r[5]).trim(),
          direccion: String(r[6]).trim(),
          cuadrante: String(r[7]).trim() || "252A",
          lat: String(r[8]).trim(),
          lng: String(r[9]).trim(),
          wazeUrl: String(r[10]).trim(),
          fotoLocal: String(r[11]).trim(),
          estado: String(r[12]).trim().toUpperCase() || "PENDIENTE",
          permisos: perms,
          observaciones: String(r[14]).trim(),
          autorizadoPor: String(r[15]).trim(),
          camara: camRaw === "MALLOCO" ? "MALLOCO" : "PENAFLOR"
        });
      }
    });
  }

  const shComAl = ss.getSheetByName(SHEETS.COMERCIO_ALERTAS);
  const comercioAlertas = [];
  if (shComAl && shComAl.getLastRow() > 1) {
    const countCA = Math.min(200, shComAl.getLastRow() - 1);
    const startCA = shComAl.getLastRow() - countCA + 1;
    const rowsCA = shComAl.getRange(startCA, 1, countCA, 13).getDisplayValues();
    rowsCA.reverse().forEach(r => {
      if (String(r[0]).trim()) {
        comercioAlertas.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          localId: String(r[2]).trim(),
          nombreLocal: String(r[3]).trim(),
          dueno: String(r[4]).trim(),
          rut: String(r[5]).trim(),
          telefono: String(r[6]).trim(),
          tipoEmergencia: String(r[7]).trim(),
          cuadrante: String(r[8]).trim(),
          direccion: String(r[9]).trim(),
          gps: String(r[10]).trim(),
          wazeUrl: String(r[11]).trim(),
          folioCad: String(r[12]).trim()
        });
      }
    });
  }

  // Inventario de Equipos (Body Axon 4, Radios Kenwood NX-100, Pilas) + Entregas Bodycam Malloquito (v126)
  const shInv = ss.getSheetByName(SHEETS.INVENTARIO_EQUIPOS);
  const inventarioEquipos = [];
  if (shInv && shInv.getLastRow() > 1) {
    const rows = shInv.getRange(2, 1, shInv.getLastRow() - 1, 8).getDisplayValues();
    rows.forEach(r => {
      if (String(r[0] || "").trim()) {
        inventarioEquipos.push({
          id: String(r[0]).trim(),
          tipo: String(r[1] || "BODYCAM").trim().toUpperCase(),
          codigo: String(r[2] || "").trim(),
          serie: String(r[3] || "").trim(),
          estado: String(r[4] || "OPERATIVO").trim().toUpperCase(),
          observaciones: String(r[5] || "").trim(),
          actualizadoPor: String(r[6] || "").trim(),
          fechaActualizacion: String(r[7] || "").trim()
        });
      }
    });
  }

  const shBcEnt = ss.getSheetByName(SHEETS.BODYCAM_ENTREGAS);
  const bodycamEntregas = [];
  if (shBcEnt && shBcEnt.getLastRow() > 1) {
    const totalBcRows = shBcEnt.getLastRow() - 1;
    const allBcRows = shBcEnt.getRange(2, 1, totalBcRows, 12).getDisplayValues();
    const recentCutoff = Math.max(0, totalBcRows - 250);
    for (let i = allBcRows.length - 1; i >= 0; i--) {
      const r = allBcRows[i];
      if (!String(r[0] || "").trim()) continue;
      const estBc = String(r[8] || "EN_TERRENO").trim().toUpperCase();
      if (i < recentCutoff && estBc !== "EN_TERRENO") continue;
      bodycamEntregas.push({
        id: String(r[0]).trim(),
        fechaEntrega: String(r[1] || "").trim(),
        camId: String(r[2] || "").trim(),
        codigo: String(r[3] || "").trim(),
        serie: String(r[4] || "").trim(),
        funcionario: String(r[5] || "").trim(),
        turno: String(r[6] || "MANANA").trim().toUpperCase(),
        entregadoPor: String(r[7] || "").trim(),
        estado: estBc,
        fechaDevolucion: String(r[9] || "").trim(),
        observaciones: String(r[10] || "").trim(),
        turnoCencoId: String(r[11] || "").trim()
      });
    }
  }

  const shFisc = ss.getSheetByName(SHEETS.CENCO_FISCALIZACIONES);
  const cencoFiscalizaciones = [];
  let cencoFiscalizacionesTotal = 0;
  if (shFisc && shFisc.getLastRow() > 1) {
    cencoFiscalizacionesTotal = shFisc.getLastRow() - 1;
    const countF = Math.min(80, cencoFiscalizacionesTotal);
    const startRowF = shFisc.getLastRow() - countF + 1;
    const numColsF = Math.min(17, Math.max(15, shFisc.getLastColumn()));
    const rowsF = shFisc.getRange(startRowF, 1, countF, numColsF).getValues();
    rowsF.reverse().forEach(r => {
      const id = String(r[0] || "").trim();
      if (!id) return;
      let datosObj = {};
      let histArr = [];
      try { datosObj = r[14] ? JSON.parse(String(r[14])) : {}; } catch (ignore) { datosObj = {}; }
      try { histArr = r[15] ? JSON.parse(String(r[15])) : []; } catch (ignore) { histArr = []; }
      cencoFiscalizaciones.push(Object.assign({}, datosObj, {
        id: id,
        folio: String(datosObj.folio || r[1] || "").trim(),
        modulo: String(datosObj.modulo || r[2] || "Vehicular").trim(),
        estado: String(datosObj.estado || r[3] || "Borrador").trim(),
        fechaInfraccion: String(datosObj.fechaInfraccion || (r[4] instanceof Date ? Utilities.formatDate(r[4], "America/Santiago", "yyyy-MM-dd") : (r[4] || ""))).trim(),
        horaInfraccion: String(datosObj.horaInfraccion || (r[5] instanceof Date ? Utilities.formatDate(r[5], "America/Santiago", "HH:mm") : (r[5] || ""))).trim(),
        inspector: String(datosObj.inspector || r[6] || "").trim(),
        cuadrante: String(datosObj.cuadrante || r[7] || "").trim(),
        direccion: String(datosObj.direccion || r[8] || "").trim(),
        patenteOLocal: String(r[9] || datosObj.patenteOLocal || "").trim(),
        tipoOGiro: String(r[10] || datosObj.tipoOGiro || "").trim(),
        infractorResumen: String(r[11] || datosObj.infractorResumen || "").trim(),
        tipificacion: String(datosObj.tipificacion || r[12] || "").trim(),
        fechaCitacion: String(datosObj.fechaCitacion || (r[13] instanceof Date ? Utilities.formatDate(r[13], "America/Santiago", "yyyy-MM-dd") : (r[13] || ""))).trim(),
        historial: Array.isArray(histArr) ? histArr : [],
        actualizadoEn: String(datosObj.actualizadoEn || (r[16] instanceof Date ? Utilities.formatDate(r[16], "America/Santiago", "dd-MM-yyyy HH:mm") : (r[16] || ""))).trim()
      }));
    });
  }

  const bootstrapPayload = {
    ok: true,
    date: todayStr,
    spreadsheetUrl: "https://docs.google.com/spreadsheets/d/" + CONFIG.SPREADSHEET_ID + "/edit",
    gpsConfigured: Boolean(PropertiesService.getScriptProperties().getProperty("WIALON_TOKEN")),
    telegramConfigured: Boolean(PropertiesService.getScriptProperties().getProperty("TELEGRAM_BOT_TOKEN") && PropertiesService.getScriptProperties().getProperty("TELEGRAM_CHAT_ID")),
    telegramPanicoPenaflorConfigured: Boolean(PropertiesService.getScriptProperties().getProperty("TELEGRAM_PANICO_PENAFLOR_TOKEN") && PropertiesService.getScriptProperties().getProperty("TELEGRAM_PANICO_PENAFLOR_CHAT_ID")),
    telegramPanicoMallocoConfigured: Boolean(PropertiesService.getScriptProperties().getProperty("TELEGRAM_PANICO_MALLOCO_TOKEN") && PropertiesService.getScriptProperties().getProperty("TELEGRAM_PANICO_MALLOCO_CHAT_ID")),
    mailBridgeConfigured: Boolean(PropertiesService.getScriptProperties().getProperty("MAIL_BRIDGE_URL")),
    users: users,
    staffDirectory: staffDirectory,
    emailDirectory: emailDirectory,
    scheduledServices: scheduledServices,
    comercioLocales: comercioLocales,
    comercioAlertas: comercioAlertas,
    inventarioEquipos: inventarioEquipos,
    bodycamEntregas: bodycamEntregas,
    tasksCatalog: tasksCatalog,
    fleet: fleet,
    completedTaskIds: completedTaskIds,
    recentShifts: recentShifts,
    recentProcedures: recentProcedures,
    fleetAlerts: fleetAlerts,
    cencoIncidents: cencoIncidents,
    cencoShifts: cencoShifts,
    cencoCctvAlerts: cencoCctvAlerts,
    cencoCameras: cencoCameras,
    cencoDispatches: cencoDispatches,
    cencoFiscalizaciones: cencoFiscalizaciones,
    cencoFiscalizacionesTotal: cencoFiscalizacionesTotal,
    cencoGeofenceAuths: getCloudGeofenceAuths(),
    customCategories: getCloudCustomCategories(),
    calendarioDotacion: getCloudCalendarioDotacion(ss),
    intelMecheros: intelMecheros,
    intelRobados: intelRobados,
    intelCalle: intelCalle,
    intelPuntosCalor: intelPuntosCalor,
    unconformedChecklistAttempts: getUnconformedChecklistAttempts()
  };
  setCachedBootstrapData(bootstrapPayload);
  return bootstrapPayload;
}

/**
 * Procesa todas las acciones tanto de Inspectores como de Administradores.
 */
function apiHandleAction(payload) {
  const preAction = payload && payload.action ? String(payload.action) : "";
  // Vía rápida sin bloqueo global para IA_SAVE_EVENT y MALLOQUITO_DEVOLVER_BODYCAM (hojas independientes, evita "Servidor ocupado")
  if (preAction === "IA_SAVE_EVENT") {
    try {
      const ssFast = obtenerSpreadsheet();
      return apiSaveIaEvent(ssFast, payload);
    } catch (iaErr) {
      return { ok: false, error: iaErr.toString() };
    }
  }
  if (preAction === "IA_CLEANUP_STORAGE") {
    const dias = Number(payload && payload.diasFotos ? payload.diasFotos : 7);
    const maxFilas = Number(payload && payload.maxFilasHoja ? payload.maxFilasHoja : 25000);
    return limpiarEvidenciasAntiguasIA(dias, maxFilas);
  }
  if (preAction === "MALLOQUITO_DEVOLVER_BODYCAM") {
    const fastLock = LockService.getScriptLock();
    const gotFastLock = fastLock.tryLock(5000);
    try {
      const ssFast = obtenerSpreadsheet();
      const shBc = ssFast.getSheetByName(SHEETS.BODYCAM_ENTREGAS);
      const id = String(payload.id || "").trim();
      const targetCode = String(payload.codigo || "").trim().toUpperCase();
      if ((!id && !targetCode) || !shBc || shBc.getLastRow() <= 1) return { ok: false, error: "Entrega no encontrada" };
      const nowFast = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd-MM-yyyy HH:mm:ss");
      const rowsBc = shBc.getRange(2, 1, shBc.getLastRow() - 1, 11).getDisplayValues();
      const fechaDev = String(payload.fechaDevolucion || nowFast);
      const obsDev = payload.observaciones ? String(payload.observaciones).trim() : "";
      let updatedCount = 0;
      let resolvedCode = targetCode;
      for (let i = rowsBc.length - 1; i >= 0; i--) {
        const rowId = String(rowsBc[i][0] || "").trim();
        const rowCode = String(rowsBc[i][3] || "").trim().toUpperCase();
        if (id && rowId === id) {
          if (!resolvedCode && rowCode) resolvedCode = rowCode;
          const rowIdx = i + 2;
          const rng = shBc.getRange(rowIdx, 9, 1, 2);
          rng.setNumberFormat("@");
          rng.setValues([["DEVUELTA", fechaDev]]);
          if (obsDev) shBc.getRange(rowIdx, 11).setValue(obsDev);
          updatedCount++;
        }
      }
      if (resolvedCode) {
        for (let i = rowsBc.length - 1; i >= 0; i--) {
          const rowId = String(rowsBc[i][0] || "").trim();
          const rowCode = String(rowsBc[i][3] || "").trim().toUpperCase();
          const rowEst = String(rowsBc[i][8] || "").trim().toUpperCase();
          if (rowCode === resolvedCode && rowEst === "EN_TERRENO" && (!id || rowId !== id)) {
            const rowIdx = i + 2;
            const rng = shBc.getRange(rowIdx, 9, 1, 2);
            rng.setNumberFormat("@");
            rng.setValues([["DEVUELTA", fechaDev]]);
            if (obsDev) shBc.getRange(rowIdx, 11).setValue(obsDev);
            updatedCount++;
          }
        }
      }
      if (updatedCount > 0) {
        SpreadsheetApp.flush();
        invalidateBootstrapCache();
        return { ok: true, action: preAction, id: id, codigo: resolvedCode, updatedCount: updatedCount };
      }
      return { ok: false, error: "Entrega no encontrada" };
    } catch (bcErr) {
      return { ok: false, error: bcErr.toString() };
    } finally {
      if (gotFastLock) { try { fastLock.releaseLock(); } catch (ignoreL) {} }
    }
  }

  const lock = LockService.getScriptLock();
  const isRowUpdateAction = (
    preAction === "CENCO_ACTUALIZAR_INCIDENTE" ||
    preAction === "CENCO_ATENDER_ALERTA_CCTV" ||
    preAction === "MALLOQUITO_ENTREGAR_BODYCAM" ||
    preAction === "ADMIN_SAVE_INVENTARIO" ||
    preAction === "ADMIN_DELETE_INVENTARIO" ||
    preAction === "ADMIN_SAVE_VEHICLE" ||
    preAction === "ADMIN_LOG_MAINTENANCE"
  );
  const gotMainLock = lock.tryLock(isRowUpdateAction ? 8000 : 25000);
  if (!gotMainLock && !isRowUpdateAction) {
    return { ok: false, error: "Servidor ocupado procesando otros registros. Reintente en unos segundos." };
  }

  // Tareas externas lentas (ej. Telegram con fotos) que se ejecutan DESPUÉS de liberar el LockService
  // para que ningún otro usuario quede bloqueado esperando red externa.
  const postLockTasks = [];

  try {
    ensureSheetsInitializedFast();
    invalidateBootstrapCache();
    const action = payload.action;
    const ss = obtenerSpreadsheet();
    const nowFormatted = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd-MM-yyyy HH:mm:ss");
    const todayISO = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd");
    const serverHourChk = Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "H"));
    const autoRangoChk = (serverHourChk >= 7 && serverHourChk < 15) ? "MANANA" : ((serverHourChk >= 15 && serverHourChk < 23) ? "TARDE" : "NOCHE");
    const finalRangoChk = String(payload.rangoHorario || autoRangoChk).trim().toUpperCase();

    if (action === "IA_SAVE_EVENT") {
      return apiSaveIaEvent(ss, payload);
    }

    if (action === "CENCO_ALERTA_TURNO_NO_CONFORMADO") {
      recordUnconformedChecklistAttempt(payload, finalRangoChk, nowFormatted);
      return { ok: true, action: action };
    }

    if (action === "ACADEMIA_GUARDAR_CERTIFICADO") {
      const shAc = ensureAcademiaCertSheet(ss);
      const folio = String(payload.folio || ("CERT-CAD5H-" + Date.now())).trim();
      const row = [
        folio,
        String(payload.fechaEmision || nowFormatted),
        String(payload.fechaVigencia || ""),
        String(payload.nombre || ""),
        String(payload.rut || ""),
        String(payload.unidad || ""),
        String(payload.roleId || ""),
        String(payload.roleName || ""),
        Number(payload.correctCount || 0),
        Number(payload.totalCount || 30),
        Number(payload.percent || 0),
        payload.passed ? "APROBADO" : "REPROBADO",
        Number(payload.attemptNumber || 1),
        String(payload.elapsedFormatted || ""),
        String(payload.durationLabel || "5 Horas (300 min / 6.5 Hrs Ped.)"),
        String(payload.token || ""),
        String(payload.emailStatus || "ENVIADO")
      ];
      const lastR = shAc.getLastRow();
      let updated = false;
      if (lastR > 1) {
        const folios = shAc.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = 0; i < folios.length; i++) {
          if (String(folios[i][0]).trim() === folio) {
            shAc.getRange(i + 2, 1, 1, row.length).setValues([row]);
            updated = true;
            break;
          }
        }
      }
      if (!updated) shAc.appendRow(row);
      return { ok: true, action: action, folio: folio };
    }

    if (action === "PORTERIA_REGISTRAR") {
      const shP = ensurePorteriaControlSheet(ss);
      const regId = String(payload.idRegistro || ("PORT-" + Date.now())).trim();
      const fotosArr = Array.isArray(payload.fotosBase64) ? payload.fotosBase64 : (payload.fotoBase64 ? [payload.fotoBase64] : []);
      const urls = [];
      fotosArr.slice(0, 3).forEach((b64, idx) => {
        try {
          if (typeof guardarFotoEnDrive === "function" && b64 && String(b64).indexOf("data:image/") === 0) {
            const u = guardarFotoEnDrive(b64, regId + "_F" + (idx + 1));
            if (u) urls.push(u);
          }
        } catch (ignoreF) {}
      });
      shP.appendRow([
        regId,
        String(payload.fecha || nowFormatted),
        "",
        String(payload.instalacion || payload.cuadrante || ""),
        String(payload.rangoHorario || ""),
        String(payload.portero || payload.rut || ""),
        String(payload.tipoRegistro || payload.tipo || "RONDA"),
        String(payload.nombrePersona || ""),
        String(payload.rutPersona || ""),
        String(payload.patente || ""),
        String(payload.destinoSector || ""),
        String(payload.estado || "NORMAL"),
        String(payload.observaciones || payload.detalle || ""),
        urls.join(" | ")
      ]);
      return { ok: true, action: action, idRegistro: regId, fotosUrls: urls };
    }

    if (action === "PORTERIA_MARCAR_SALIDA") {
      const shP = ensurePorteriaControlSheet(ss);
      const regId = String(payload.idRegistro || "").trim();
      const horaSalida = String(payload.horaSalida || nowFormatted).trim();
      const lastR = shP.getLastRow();
      if (regId && lastR > 1) {
        const ids = shP.getRange(2, 1, lastR - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === regId) {
            shP.getRange(i + 2, 3).setValue(horaSalida);
            return { ok: true, action: action, idRegistro: regId, horaSalida: horaSalida };
          }
        }
      }
      return { ok: false, error: "Registro de portería no encontrado." };
    }

    if (action === "ADMIN_SAVE_USER") {
      const sheet = ss.getSheetByName(SHEETS.USUARIOS);
      const rut = String(payload.rut || "").trim();
      if (!rut) return { ok: false, error: "RUT requerido" };

      const lastRow = sheet.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const ruts = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ruts.length; i++) {
          if (String(ruts[i][0]).trim().toLowerCase() === rut.toLowerCase()) {
            foundRow = i + 2;
            break;
          }
        }
      }

      const rowValues = [
        rut,
        payload.nombre || "",
        payload.cargo || "Inspector Municipal",
        payload.password || "1234",
        (payload.rol || "INSPECTOR").toUpperCase(),
        (payload.estado || "ACTIVO").toUpperCase(),
        payload.fechaCreacion || nowFormatted.slice(0, 10)
      ];

      if (foundRow > 0) {
        sheet.getRange(foundRow, 1, 1, 7).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      return { ok: true, action: action, rut: rut };
    }

    if (action === "ADMIN_DELETE_USER") {
      const sheet = ss.getSheetByName(SHEETS.USUARIOS);
      const rut = String(payload.rut || "").trim().toLowerCase();
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const ruts = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ruts.length - 1; i >= 0; i--) {
          if (String(ruts[i][0]).trim().toLowerCase() === rut) {
            sheet.deleteRow(i + 2);
            return { ok: true, action: action };
          }
        }
      }
      return { ok: false, error: "Usuario no encontrado" };
    }

    if (action === "ADMIN_SAVE_STAFF") {
      const sheet = ss.getSheetByName(SHEETS.STAFF_FUNCIONARIOS);
      const id = String(payload.id || ("STF-" + Date.now())).trim();
      const nombre = String(payload.nombre || "").trim().toUpperCase();
      if (!nombre) return { ok: false, error: "Nombre completo requerido" };
      const rowValues = [
        id,
        String(payload.numero || "").trim(),
        nombre,
        String(payload.rut || "").trim(),
        String(payload.cargo || "INSPECTOR").trim().toUpperCase(),
        String(payload.estado || "ACTIVO").trim().toUpperCase()
      ];
      const lastRow = sheet.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim() === id) {
            foundRow = i + 2;
            break;
          }
        }
      }
      if (foundRow > 0) {
        sheet.getRange(foundRow, 1, 1, 6).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      return { ok: true, action: action, id: id };
    }

    if (action === "ADMIN_DELETE_STAFF") {
      const sheet = ss.getSheetByName(SHEETS.STAFF_FUNCIONARIOS);
      const id = String(payload.id || "").trim();
      if (!id) return { ok: false, error: "ID de funcionario requerido" };
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === id) {
            sheet.deleteRow(i + 2);
            return { ok: true, action: action, id: id };
          }
        }
      }
      return { ok: false, error: "Funcionario no encontrado" };
    }

    if (action === "ADMIN_SAVE_EMAIL") {
      const sheet = ss.getSheetByName(SHEETS.CORREOS_DESTINATARIOS);
      const id = String(payload.id || ("MAIL-" + Date.now())).trim();
      const email = String(payload.email || "").trim().toLowerCase();
      if (!email || email.indexOf("@") < 1) return { ok: false, error: "Correo electrónico inválido" };
      const rowValues = [
        id,
        String(payload.nombre || email).trim(),
        String(payload.cargo || "Destinatario Institucional").trim(),
        email,
        String(payload.estado || "ACTIVO").trim().toUpperCase()
      ];
      const lastRow = sheet.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim() === id) { foundRow = i + 2; break; }
        }
      }
      if (foundRow > 0) sheet.getRange(foundRow, 1, 1, 5).setValues([rowValues]);
      else sheet.appendRow(rowValues);
      return { ok: true, action: action, id: id };
    }

    if (action === "ADMIN_DELETE_EMAIL") {
      const sheet = ss.getSheetByName(SHEETS.CORREOS_DESTINATARIOS);
      const id = String(payload.id || "").trim();
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === id) {
            sheet.deleteRow(i + 2);
            return { ok: true, action: action, id: id };
          }
        }
      }
      return { ok: false, error: "Correo no encontrado" };
    }

    if (action === "ADMIN_SAVE_MAIL_BRIDGE") {
      const props = PropertiesService.getScriptProperties();
      const url = String(payload.bridgeUrl || "").trim();
      const secret = String(payload.bridgeSecret || "PENA1410-MAIL-BRIDGE").trim();
      if (url) props.setProperty("MAIL_BRIDGE_URL", url);
      else props.deleteProperty("MAIL_BRIDGE_URL");
      props.setProperty("MAIL_BRIDGE_SECRET", secret);
      return { ok: true, action: action, configured: Boolean(url) };
    }

    if (action === "CENCO_ENVIAR_CORREO_PROCEDIMIENTO") {
      const recipients = Array.isArray(payload.recipients)
        ? payload.recipients.map(e => String(e || "").trim().toLowerCase()).filter(e => e.indexOf("@") > 0)
        : [];
      if (recipients.length === 0) return { ok: false, error: "Debe seleccionar al menos un correo destinatario." };

      const inc = payload.incident || {};
      const folioId = String(inc.folioId || payload.folioId || "SIN-FOLIO").trim();
      const notaExtra = String(payload.notaAdicional || "").trim();
      const enviadoPor = String(payload.enviadoPor || "Central CENCO 1410").trim();
      const esc = (s) => String(s || "-").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

      const rawImgs = [].concat(
        Array.isArray(payload.imagenesBase64) ? payload.imagenesBase64 : [],
        Array.isArray(inc.imagenesBase64) ? inc.imagenesBase64 : [],
        Array.isArray(inc.imagenes) ? inc.imagenes : []
      );
      const driveLinks = [];
      const imagesBase64ToSend = [];
      const seenImgKeys = {};

      rawImgs.forEach((entry, idx) => {
        const s = String(entry || "").trim();
        if (!s || s === "Sin foto") return;
        if (s.indexOf("data:image/") === 0) {
          const sig = s.slice(0, 64) + "_" + s.length;
          if (!seenImgKeys[sig] && imagesBase64ToSend.length < 4) {
            seenImgKeys[sig] = true;
            imagesBase64ToSend.push({ name: folioId + "_Evidencia_" + (imagesBase64ToSend.length + 1) + ".jpg", dataUrl: s });
          }
        } else if (s.indexOf("http") === 0) {
          if (driveLinks.indexOf(s) === -1) driveLinks.push(s);
          // Intentar leer el archivo real desde Drive para incrustarlo y adjuntarlo en el correo
          if (imagesBase64ToSend.length < 4) {
            try {
              const idMatch = s.match(/\/d\/([a-zA-Z0-9_-]{15,})/) || s.match(/[?&]id=([a-zA-Z0-9_-]{15,})/);
              if (idMatch && idMatch[1] && !seenImgKeys[idMatch[1]]) {
                seenImgKeys[idMatch[1]] = true;
                const fBlob = DriveApp.getFileById(idMatch[1]).getBlob();
                const mime = fBlob.getContentType() || "image/jpeg";
                if (mime.indexOf("image/") === 0 && fBlob.getBytes().length <= 4 * 1024 * 1024) {
                  const dataUrl = "data:" + mime + ";base64," + Utilities.base64Encode(fBlob.getBytes());
                  imagesBase64ToSend.push({ name: fBlob.getName() || (folioId + "_Evidencia_" + (imagesBase64ToSend.length + 1) + ".jpg"), dataUrl: dataUrl });
                }
              }
            } catch (ignoreDriveBlob) {}
          }
        }
      });

      let imgsHtml = "";
      if (imagesBase64ToSend.length > 0 || driveLinks.length > 0) {
        imgsHtml = "<div style=\"margin-top:14px;\"><strong style=\"color:#0a2463;\">Evidencia Fotográfica (" + Math.max(imagesBase64ToSend.length, driveLinks.length) + "):</strong>";
        if (imagesBase64ToSend.length > 0) {
          imgsHtml += "<div style=\"margin-top:8px;\">" +
            imagesBase64ToSend.map((im, i) => "<div style=\"margin-bottom:10px;\"><img src=\"cid:evidencia_" + i + "\" alt=\"Evidencia " + (i + 1) + "\" style=\"max-width:100%;max-height:360px;border-radius:8px;border:1px solid #cbd5e1;display:block;\"></div>").join("") +
            "</div>";
        }
        if (driveLinks.length > 0) {
          imgsHtml += "<p style=\"font-size:12px;margin-top:6px;\">" + driveLinks.map((u, idx) => "<a href=\"" + u + "\" target=\"_blank\">Abrir Fotografía #" + (idx + 1) + " en Google Drive</a>").join(" &nbsp;|&nbsp; ") + "</p>";
        }
        imgsHtml += "</div>";
      }
      const hist = Array.isArray(inc.historial) ? inc.historial : [];
      const histHtml = hist.length > 0
        ? "<h3 style=\"color:#0a2463;margin:16px 0 6px;font-size:13px;\">Bitácora / Historial del Procedimiento</h3><ul style=\"padding-left:18px;font-size:12px;color:#334155;\">" +
          hist.map(h => "<li style=\"margin-bottom:4px;\"><strong>[" + esc(h.fecha) + "] " + esc(h.usuario) + ":</strong> " + esc(h.accion) + "</li>").join("") +
          "</ul>"
        : "";

      const subject = "[Peña Seguro 1410] Copia Procedimiento " + folioId + " — " + (inc.categoria || "General") + " (" + (inc.cuadrante || "Comuna") + ")";
      const htmlBody =
        "<div style=\"font-family:Arial,sans-serif;max-width:680px;margin:0 auto;border:1px solid #cbd5e1;border-radius:10px;overflow:hidden;\">" +
        "<div style=\"background:#0a2463;color:#ffffff;padding:16px 20px;\">" +
        "<div style=\"font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#93c5fd;\">Dirección de Seguridad Pública • I. Municipalidad de Peñaflor</div>" +
        "<div style=\"font-size:18px;font-weight:bold;margin-top:4px;\">COPIA OFICIAL DE PROCEDIMIENTO — " + esc(folioId) + "</div>" +
        "</div>" +
        "<div style=\"padding:18px 20px;color:#0f172a;font-size:13px;line-height:1.5;\">" +
        (notaExtra ? "<div style=\"background:#eff6ff;border-left:4px solid #2563eb;padding:10px 12px;margin-bottom:14px;border-radius:4px;\"><strong>Nota de Central 1410:</strong> " + esc(notaExtra) + "</div>" : "") +
        "<table style=\"width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;\">" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;width:34%;\"><strong>Fecha / Hora Ingreso:</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\">" + esc(inc.fechaIngreso) + "</td></tr>" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;\"><strong>Estado / Prioridad:</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\"><strong>" + esc(inc.estado) + "</strong> • Prioridad: " + esc(inc.prioridad) + "</td></tr>" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;\"><strong>Categoría / Tipo:</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\">" + esc(inc.categoria) + (inc.subcategoria ? " — " + esc(inc.subcategoria) : "") + "</td></tr>" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;\"><strong>Cuadrante / Dirección:</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\">[" + esc(inc.cuadrante) + "] " + esc(inc.direccion) + "</td></tr>" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;\"><strong>Origen / Canal:</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\">" + esc(inc.origen) + "</td></tr>" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;\"><strong>Móvil(es) Asignado(s):</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\">" + esc(inc.movilesAsignados || "Sin móvil asignado") + "</td></tr>" +
        "<tr><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;color:#475569;\"><strong>Despachador / Ingresado por:</strong></td><td style=\"padding:6px;border-bottom:1px solid #e2e8f0;\">" + esc(inc.despachador || inc.ingresadoPor) + "</td></tr>" +
        "</table>" +
        "<div style=\"background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;padding:12px;margin-bottom:12px;\"><strong>Relato / Detalle:</strong><br>" + esc(inc.detalle) + "</div>" +
        (inc.resolucion ? "<div style=\"background:#ecfdf5;border:1px solid #a7f3d0;border-radius:6px;padding:12px;margin-bottom:12px;\"><strong>Resolución / Resultado:</strong><br>" + esc(inc.resolucion) + "</div>" : "") +
        imgsHtml + histHtml +
        "<hr style=\"border:none;border-top:1px solid #e2e8f0;margin:16px 0;\">" +
        "<div style=\"font-size:11px;color:#64748b;\">Enviado por <strong>" + esc(enviadoPor) + "</strong> el " + esc(nowFormatted) + " desde Central 1410 Peña Seguro (central1410@penaflor.cl).</div>" +
        "</div></div>";

      const textBody = "PEÑA SEGURO 1410 — COPIA PROCEDIMIENTO " + folioId + "\nFecha: " + (inc.fechaIngreso || "-") +
        "\nCategoría: " + (inc.categoria || "-") + "\nCuadrante/Dirección: [" + (inc.cuadrante || "-") + "] " + (inc.direccion || "-") +
        "\nMóvil: " + (inc.movilesAsignados || "-") + "\nDetalle: " + (inc.detalle || "-") +
        (inc.resolucion ? ("\nResolución: " + inc.resolucion) : "") +
        (notaExtra ? ("\nNota Central 1410: " + notaExtra) : "");

      const props = PropertiesService.getScriptProperties();
      const bridgeUrl = String(props.getProperty("MAIL_BRIDGE_URL") || "").trim();
      const bridgeSecret = String(props.getProperty("MAIL_BRIDGE_SECRET") || "PENA1410-MAIL-BRIDGE").trim();
      let sentFrom = "central1410@penaflor.cl";
      let usedBridge = false;

      if (bridgeUrl) {
        const resp = UrlFetchApp.fetch(bridgeUrl, {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify({
            secret: bridgeSecret,
            to: recipients.join(","),
            subject: subject,
            htmlBody: htmlBody,
            textBody: textBody,
            senderName: "Central 1410 — Peña Seguro",
            replyTo: "central1410@penaflor.cl",
            imagesBase64: imagesBase64ToSend
          }),
          muteHttpExceptions: true
        });
        const json = JSON.parse(resp.getContentText() || "{}");
        if (!json.ok) {
          return { ok: false, error: "Error en puente central1410@penaflor.cl: " + (json.error || resp.getResponseCode()) };
        }
        sentFrom = json.sentFrom || "central1410@penaflor.cl";
        usedBridge = true;
      } else {
        // Respaldo automático si aún no se configura la URL del puente central1410@penaflor.cl
        const fallbackAttachments = [];
        const fallbackInline = {};
        imagesBase64ToSend.forEach((im, idx) => {
          try {
            const parts = im.dataUrl.split(",");
            const mimeMatch = parts[0].match(/data:(.*?);/);
            const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
            const blob = Utilities.newBlob(Utilities.base64Decode(parts[1]), mime, im.name || ("Evidencia_" + (idx + 1) + ".jpg"));
            fallbackAttachments.push(blob);
            fallbackInline["evidencia_" + idx] = blob;
          } catch (ignoreFbImg) {}
        });
        const mailOpts = {
          to: recipients.join(","),
          subject: subject,
          body: textBody,
          htmlBody: htmlBody,
          name: "Central 1410 — Peña Seguro",
          replyTo: "central1410@penaflor.cl"
        };
        if (fallbackAttachments.length > 0) {
          mailOpts.attachments = fallbackAttachments;
          mailOpts.inlineImages = fallbackInline;
        }
        MailApp.sendEmail(mailOpts);
        sentFrom = Session.getActiveUser().getEmail() || "Respaldo Apps Script (reply-to central1410@penaflor.cl)";
      }

      // Registrar en el historial del folio en CENCO_Bitacora_CAD
      const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      if (shBit && folioId && shBit.getLastRow() > 1) {
        const ids = shBit.getRange(2, 1, shBit.getLastRow() - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === folioId) {
            let hArr = [];
            try { hArr = JSON.parse(String(shBit.getRange(i + 2, 24).getValue() || "[]")); if (!Array.isArray(hArr)) hArr = []; } catch (ignore) { hArr = []; }
            hArr.push({
              fecha: nowFormatted,
              rol: "CORREO_OFICIAL",
              usuario: enviadoPor,
              accion: "📧 Copia enviada por correo a: " + recipients.join(", ") + (notaExtra ? (" | Nota: " + notaExtra) : "")
            });
            shBit.getRange(i + 2, 24).setValue(JSON.stringify(hArr));
            break;
          }
        }
      }

      return { ok: true, action: action, folioId: folioId, recipients: recipients, sentFrom: sentFrom, usedBridge: usedBridge };
    }

    if (action === "ADMIN_SAVE_TASK") {
      const sheet = ss.getSheetByName(SHEETS.CATALOGO_TAREAS);
      const id = String(payload.id || `t_${Date.now()}`).trim();
      const lastRow = sheet.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim() === id) {
            foundRow = i + 2;
            break;
          }
        }
      }

      const rowValues = [
        id,
        (payload.rango || "MANANA").toUpperCase(),
        (payload.cuadrante || "SRA1").toUpperCase(),
        payload.desc || "",
        (payload.estado || "ACTIVA").toUpperCase()
      ];

      if (foundRow > 0) {
        sheet.getRange(foundRow, 1, 1, 5).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      return { ok: true, action: action, id: id };
    }

    if (action === "ADMIN_DELETE_TASK") {
      const sheet = ss.getSheetByName(SHEETS.CATALOGO_TAREAS);
      const id = String(payload.id || "").trim();
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === id) {
            sheet.deleteRow(i + 2);
            return { ok: true, action: action };
          }
        }
      }
      return { ok: false, error: "Tarea no encontrada" };
    }

    if (action === "ADMIN_SAVE_VEHICLE") {
      const sheet = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
      const id = String(payload.id || `UND-${Date.now()}`).trim();
      const lastRow = sheet.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim() === id) {
            foundRow = i + 2;
            break;
          }
        }
      }

      const kmActualVal = (payload.kmActual !== undefined && payload.kmActual !== "" && !isNaN(Number(payload.kmActual)))
        ? Number(payload.kmActual)
        : 0;
      const kmUltimaVal = (payload.kmUltimaMantencion !== undefined && payload.kmUltimaMantencion !== "" && !isNaN(Number(payload.kmUltimaMantencion)))
        ? Number(payload.kmUltimaMantencion)
        : "";
      const fechaUltimaVal = String(payload.fechaUltimaMantencion || "").trim();
      const docPermisoVal = String(payload.docPermisoVenc || "").trim().slice(0, 10);
      const docHomologVal = String(payload.docHomologacionVenc || "").trim().slice(0, 10);
      const docSoapVal = String(payload.docSoapVenc || "").trim().slice(0, 10);
      const docRevTechVal = String(payload.docRevTecnicaVenc || "").trim().slice(0, 10);
      const kmUreaVal = (payload.kmCambioUrea !== undefined && payload.kmCambioUrea !== "" && !isNaN(Number(payload.kmCambioUrea)))
        ? Number(payload.kmCambioUrea)
        : "";

      // Asegurar encabezados de documentos y urea en Config_Flota (cols 10 a 14) si aún no existen
      try {
        if (sheet.getLastColumn() < 14 || !String(sheet.getRange(1, 10).getValue() || "").trim()) {
          sheet.getRange(1, 10, 1, 5).setValues([[
            "Venc. Permiso Circulación", "Venc. Homologación", "Venc. SOAP",
            "Venc. Revisión Técnica", "Km Cambio Urea (Camioneta)"
          ]]);
        }
      } catch (ignoreHdr) {}

      const rowValues = [
        id,
        payload.nombre || "",
        payload.tipo || "Móvil",
        payload.patente || "",
        (payload.estado || "OPERATIVO").toUpperCase(),
        payload.cuadranteBase || "SRA1",
        kmActualVal,
        kmUltimaVal,
        fechaUltimaVal,
        docPermisoVal,
        docHomologVal,
        docSoapVal,
        docRevTechVal,
        kmUreaVal
      ];

      if (foundRow > 0) {
        sheet.getRange(foundRow, 1, 1, 14).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }

      // Propagar el kilometraje oficial corregido por el Administrador a cualquier turno ACTIVO
      // de este mismo vehículo en Turnos_y_Checklist, para que Inspectores en terreno y CENCO
      // reciban inmediatamente el kilometraje actualizado al cerrar turno.
      if (kmActualVal > 0 && payload.nombre) {
        try {
          const shTurnos = ss.getSheetByName(SHEETS.TURNOS);
          if (shTurnos && shTurnos.getLastRow() > 1) {
            const normTarget = String(payload.nombre).normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
            const tLast = shTurnos.getLastRow();
            const tData = shTurnos.getRange(2, 1, tLast - 1, 14).getValues();
            for (let ti = tData.length - 1; ti >= 0; ti--) {
              const est = String(tData[ti][13] || "").trim().toUpperCase();
              const mov = String(tData[ti][4] || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
              if (est === "ACTIVO" && mov === normTarget) {
                shTurnos.getRange(ti + 2, 7).setValue(kmActualVal);
              }
            }
          }
        } catch (ignoreKmSync) {}
      }

      try { SpreadsheetApp.flush(); } catch (ignoreFlush) {}
      invalidateBootstrapCache();
      return { ok: true, action: action, id: id, kmActual: kmActualVal };
    }

    if (action === "ADMIN_SET_FLEET_BLOCK") {
      const sheetFlota = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
      const id = String(payload.id || "").trim();
      const nombre = String(payload.nombre || "").trim();
      const bloquear = Boolean(payload.bloquear);
      const motivo = String(payload.motivo || "").trim();
      const usuario = String(payload.usuario || "Encargado Flota").trim();
      const normUser = (u) => String(u || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();

      if (!sheetFlota || sheetFlota.getLastRow() <= 1) {
        return { ok: false, error: "Hoja Config_Flota sin unidades" };
      }
      if (bloquear && !motivo) {
        return { ok: false, error: "Debe indicar el motivo de desactivación" };
      }
      // Asegurar encabezados cols 15-17
      try {
        if (!String(sheetFlota.getRange(1, 15).getValue() || "").trim()) {
          sheetFlota.getRange(1, 15, 1, 3).setValues([["Motivo Bloqueo", "Bloqueado Por", "Fecha Bloqueo"]]);
        }
      } catch (ignoreH) {}

      const lastRow = sheetFlota.getLastRow();
      const scanCols = Math.max(17, sheetFlota.getLastColumn());
      const rows = sheetFlota.getRange(2, 1, lastRow - 1, Math.min(17, scanCols)).getValues();
      let foundRow = -1;
      let existingRow = null;
      for (let i = 0; i < rows.length; i++) {
        if ((id && String(rows[i][0] || "").trim() === id) || (nombre && String(rows[i][1] || "").trim().toUpperCase() === nombre.toUpperCase())) {
          foundRow = i + 2;
          existingRow = rows[i];
          break;
        }
      }
      if (foundRow < 0) {
        return { ok: false, error: "Unidad vehicular no encontrada en Config_Flota" };
      }

      const prevBloqueadoPor = existingRow.length > 15 ? String(existingRow[15] || "").trim() : "";
      if (!bloquear && prevBloqueadoPor && normUser(usuario) !== normUser(prevBloqueadoPor)) {
        return {
          ok: false,
          error: "Solo " + prevBloqueadoPor + " (quien deshabilitó esta unidad) puede volver a habilitarla."
        };
      }

      const nuevoEstado = bloquear ? "FUERA DE SERVICIO" : "OPERATIVO";
      const nuevoMotivo = bloquear ? motivo : "";
      const nuevoBloqueadoPor = bloquear ? usuario : "";
      const nuevaFechaBloqueo = bloquear ? nowFormatted : "";

      sheetFlota.getRange(foundRow, 5).setValue(nuevoEstado);
      sheetFlota.getRange(foundRow, 15, 1, 3).setValues([[nuevoMotivo, nuevoBloqueadoPor, nuevaFechaBloqueo]]);
      try { SpreadsheetApp.flush(); } catch (ignoreF) {}
      invalidateBootstrapCache();
      try {
        const c = CacheService.getScriptCache();
        c.remove("MAINT_BOOT_V2_META");
      } catch (ignoreC) {}

      return {
        ok: true,
        action: action,
        id: String(existingRow[0] || id).trim(),
        nombre: String(existingRow[1] || nombre).trim(),
        estado: nuevoEstado,
        motivoBloqueo: nuevoMotivo,
        bloqueadoPor: nuevoBloqueadoPor,
        fechaBloqueo: nuevaFechaBloqueo
      };
    }

    if (action === "ADMIN_LOG_MAINTENANCE") {
      const sheetFlota = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
      const sheetMant = ss.getSheetByName(SHEETS.MANTENCIONES);
      const id = String(payload.id || "").trim();
      const nombre = String(payload.nombre || "").trim();
      const tipo = String(payload.tipo || "Móvil").trim();
      const patente = String(payload.patente || "").trim();
      const kmMant = Number(payload.kmMantencion || payload.kmActual || 0);
      const isMoto = tipo.toLowerCase().indexOf("moto") >= 0 || nombre.toLowerCase().indexOf("tango") >= 0;
      const intervalo = isMoto ? 3000 : 10000;
      const kmProxima = (Math.floor((kmMant + 500) / intervalo) + 1) * intervalo;
      const fechaMant = String(payload.fechaMantencion || nowFormatted).trim();
      const obs = String(payload.observaciones || (isMoto ? "Cambio de aceite realizado (3.000 km)" : "Mantención preventiva realizada (10.000 km)")).trim();
      const registradoPor = String(payload.registradoPor || "Administrador").trim();

      const lastRow = sheetFlota.getLastRow();
      let foundRow = -1;
      if (lastRow > 1) {
        const rows = sheetFlota.getRange(2, 1, lastRow - 1, 2).getValues();
        for (let i = 0; i < rows.length; i++) {
          if ((id && String(rows[i][0]).trim() === id) || (nombre && String(rows[i][1]).trim().toLowerCase() === nombre.toLowerCase())) {
            foundRow = i + 2;
            break;
          }
        }
      }

      if (foundRow > 0) {
        sheetFlota.getRange(foundRow, 5).setValue((payload.estado || "OPERATIVO").toUpperCase());
        sheetFlota.getRange(foundRow, 7, 1, 3).setValues([[kmMant, kmMant, fechaMant]]);
      } else if (nombre) {
        sheetFlota.appendRow([
          id || `UND-${Date.now()}`,
          nombre,
          tipo,
          patente,
          "OPERATIVO",
          payload.cuadranteBase || "252A",
          kmMant,
          kmMant,
          fechaMant
        ]);
      }

      if (sheetMant) {
        sheetMant.appendRow([
          `MNT-${Date.now()}`,
          fechaMant,
          id,
          nombre,
          tipo,
          patente,
          kmMant,
          kmProxima,
          obs,
          registradoPor
        ]);
      }

      return { ok: true, action: action, id: id, kmMantencion: kmMant, kmProxima: kmProxima };
    }

    if (action === "ADMIN_RESOLVE_ALERT") {
      const shAlertas = ss.getSheetByName(SHEETS.ALERTAS_FLOTA);
      const alertId = String(payload.id || "").trim();
      const fechaRes = String(payload.fechaResolucion || nowFormatted).trim();
      const resueltoPor = String(payload.resueltoPor || "Administrador").trim();
      const nota = String(payload.notaResolucion || "Atendido / Resuelto").trim();

      if (shAlertas && alertId && shAlertas.getLastRow() > 1) {
        const ids = shAlertas.getRange(2, 1, shAlertas.getLastRow() - 1, 1).getDisplayValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === alertId) {
            shAlertas.getRange(i + 2, 13, 1, 4).setValues([["RESUELTO", fechaRes, resueltoPor, nota]]);
            try { SpreadsheetApp.flush(); } catch (ignoreFl) {}
            invalidateBootstrapCache();
            return { ok: true, action: action, id: alertId, resolvedInSheet: true };
          }
        }
      }
      invalidateBootstrapCache();
      return { ok: true, action: action, id: alertId, note: "Resuelto localmente" };
    }

    if (action === "ADMIN_SAVE_CATEGORIES") {
      saveCloudCustomCategories(payload.customCategories || { cenco: {}, inspector: {}, malloquito: {} });
      return { ok: true, action: action };
    }

    if (action === "CALENDARIO_DOTACION_SAVE") {
      const saved = saveCloudCalendarioDotacion(
        ss,
        payload.state || null,
        String(payload.updatedBy || "Administrador").trim(),
        nowFormatted
      );
      return { ok: true, action: action, updatedAt: saved.updatedAt };
    }

    if (action === "ADMIN_SAVE_INVENTARIO") {
      let shInv = ss.getSheetByName(SHEETS.INVENTARIO_EQUIPOS);
      if (!shInv) { inicializarHojas(); shInv = ss.getSheetByName(SHEETS.INVENTARIO_EQUIPOS); }
      const tipo = String(payload.tipo || "BODYCAM").trim().toUpperCase();
      const codigo = String(payload.codigo || "").trim().toUpperCase();
      if (!codigo) return { ok: false, error: "Código / Número requerido" };
      const id = String(payload.id || ("INV-" + tipo.slice(0, 2) + "-" + codigo + "-" + String(Date.now()).slice(-4))).trim();
      const rowVals = [
        id,
        tipo,
        codigo,
        String(payload.serie || "").trim(),
        String(payload.estado || "OPERATIVO").trim().toUpperCase(),
        String(payload.observaciones || "").trim(),
        String(payload.actualizadoPor || "Administrador").trim(),
        nowFormatted
      ];
      let foundRow = -1;
      if (shInv.getLastRow() > 1) {
        const ids = shInv.getRange(2, 1, shInv.getLastRow() - 1, 1).getDisplayValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0] || "").trim() === id) { foundRow = i + 2; break; }
        }
      }
      if (foundRow > 0) {
        const rng = shInv.getRange(foundRow, 1, 1, 8);
        rng.setNumberFormat("@");
        rng.setValues([rowVals]);
      } else {
        const nextRow = shInv.getLastRow() + 1;
        const rng = shInv.getRange(nextRow, 1, 1, 8);
        rng.setNumberFormat("@");
        rng.setValues([rowVals]);
      }
      return { ok: true, action: action, id: id };
    }

    if (action === "ADMIN_DELETE_INVENTARIO") {
      const shInv = ss.getSheetByName(SHEETS.INVENTARIO_EQUIPOS);
      const id = String(payload.id || "").trim();
      if (!id || !shInv || shInv.getLastRow() <= 1) return { ok: false, error: "Ítem no encontrado" };
      const ids = shInv.getRange(2, 1, shInv.getLastRow() - 1, 1).getDisplayValues();
      for (let i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0] || "").trim() === id) {
          shInv.deleteRow(i + 2);
          return { ok: true, action: action, id: id };
        }
      }
      return { ok: false, error: "Ítem no encontrado" };
    }

    if (action === "MALLOQUITO_ENTREGAR_BODYCAM") {
      let shBc = ss.getSheetByName(SHEETS.BODYCAM_ENTREGAS);
      if (!shBc) { inicializarHojas(); shBc = ss.getSheetByName(SHEETS.BODYCAM_ENTREGAS); }
      const id = String(payload.id || ("BC-ENT-" + Date.now().toString().slice(-6))).trim();
      // Idempotencia: evitar filas duplicadas si la cola offline reintenta la misma entrega
      if (shBc.getLastRow() > 1) {
        const existIds = shBc.getRange(2, 1, shBc.getLastRow() - 1, 1).getDisplayValues();
        for (let ei = existIds.length - 1; ei >= 0; ei--) {
          if (String(existIds[ei][0] || "").trim() === id) {
            return { ok: true, action: action, id: id, duplicate: true };
          }
        }
      }
      const rowVals = [
        id,
        payload.fechaEntrega || nowFormatted,
        String(payload.camId || "").trim(),
        String(payload.codigo || "").trim(),
        String(payload.serie || "").trim(),
        String(payload.funcionario || "").trim(),
        String(payload.turno || "MANANA").trim().toUpperCase(),
        String(payload.entregadoPor || "Operador Malloquito").trim(),
        "EN_TERRENO",
        "",
        String(payload.observaciones || "").trim(),
        String(payload.turnoCencoId || obtenerTurnoCencoActivoId(ss) || "").trim()
      ];
      const nextRow = shBc.getLastRow() + 1;
      const rng = shBc.getRange(nextRow, 1, 1, 12);
      rng.setNumberFormat("@");
      rng.setValues([rowVals]);
      return { ok: true, action: action, id: id };
    }

    if (action === "MALLOQUITO_DEVOLVER_BODYCAM") {
      const shBc = ss.getSheetByName(SHEETS.BODYCAM_ENTREGAS);
      const id = String(payload.id || "").trim();
      const targetCode = String(payload.codigo || "").trim().toUpperCase();
      if ((!id && !targetCode) || !shBc || shBc.getLastRow() <= 1) return { ok: false, error: "Entrega no encontrada" };
      const rowsBc = shBc.getRange(2, 1, shBc.getLastRow() - 1, 11).getDisplayValues();
      const fechaDev = String(payload.fechaDevolucion || nowFormatted);
      const obsDev = payload.observaciones ? String(payload.observaciones).trim() : "";
      let updatedCount = 0;
      let resolvedCode = targetCode;
      // 1. Buscar primero coincidencia exacta por ID y detectar el código del equipo
      for (let i = rowsBc.length - 1; i >= 0; i--) {
        const rowId = String(rowsBc[i][0] || "").trim();
        const rowCode = String(rowsBc[i][3] || "").trim().toUpperCase();
        if (id && rowId === id) {
          if (!resolvedCode && rowCode) resolvedCode = rowCode;
          const rowIdx = i + 2;
          const rng = shBc.getRange(rowIdx, 9, 1, 2);
          rng.setNumberFormat("@");
          rng.setValues([["DEVUELTA", fechaDev]]);
          if (obsDev) shBc.getRange(rowIdx, 11).setValue(obsDev);
          updatedCount++;
        }
      }
      // 2. Cerrar también cualquier fila duplicada que siga EN_TERRENO para el mismo código de equipo
      if (resolvedCode) {
        for (let i = rowsBc.length - 1; i >= 0; i--) {
          const rowId = String(rowsBc[i][0] || "").trim();
          const rowCode = String(rowsBc[i][3] || "").trim().toUpperCase();
          const rowEst = String(rowsBc[i][8] || "").trim().toUpperCase();
          if (rowCode === resolvedCode && rowEst === "EN_TERRENO" && (!id || rowId !== id)) {
            const rowIdx = i + 2;
            const rng = shBc.getRange(rowIdx, 9, 1, 2);
            rng.setNumberFormat("@");
            rng.setValues([["DEVUELTA", fechaDev]]);
            if (obsDev) shBc.getRange(rowIdx, 11).setValue(obsDev);
            updatedCount++;
          }
        }
      }
      if (updatedCount > 0) {
        return { ok: true, action: action, id: id, codigo: resolvedCode, updatedCount: updatedCount };
      }
      return { ok: false, error: "Entrega no encontrada" };
    }

    if (action === "ADMIN_DELETE_VEHICLE") {
      const sheet = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
      const id = String(payload.id || "").trim();
      const lastRow = sheet.getLastRow();
      if (lastRow > 1) {
        const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === id) {
            sheet.deleteRow(i + 2);
            return { ok: true, action: action };
          }
        }
      }
      return { ok: false, error: "Vehículo no encontrado" };
    }

    if (action === "INICIO_TURNO_CHECKLIST") {
      const sheet = ss.getSheetByName(SHEETS.TURNOS);

      // Validar que exista un turno CENCO ACTIVO y vigente conformado para el rango horario actual
      const shCencoVal = ss.getSheetByName(SHEETS.CENCO_TURNOS);
      let hasActiveCencoForRango = false;
      if (shCencoVal && shCencoVal.getLastRow() > 1) {
        const cValRows = shCencoVal.getRange(2, 1, shCencoVal.getLastRow() - 1, 9).getValues();
        for (let ci = cValRows.length - 1; ci >= 0; ci--) {
          const cEst = String(cValRows[ci][8] || "").trim().toUpperCase();
          const cRango = String(cValRows[ci][6] || "").trim().toUpperCase();
          if (cEst === "ACTIVO" && (!cRango || cRango === finalRangoChk)) {
            hasActiveCencoForRango = true;
            break;
          }
        }
      }
      if (!hasActiveCencoForRango) {
        recordUnconformedChecklistAttempt({
          funcionario: payload.rut || "Inspector",
          movil: payload.movil || "Unidad Terreno"
        }, finalRangoChk, nowFormatted);
        return {
          ok: false,
          code: "TURNO_NO_CONFORMADO",
          error: "El turno no está conformado por Central CENCO 1410. No se puede realizar el checklist para iniciar el turno."
        };
      }

      // Cerrar cualquier turno ACTIVO previo del mismo móvil en Turnos_y_Checklist para evitar duplicados entre turnos
      const normMovChk = (v) => String(v || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
      const targetMovKey = normMovChk(payload.movil);
      if (sheet && targetMovKey && sheet.getLastRow() > 1) {
        const prevT = sheet.getRange(2, 1, sheet.getLastRow() - 1, 15).getValues();
        for (let pi = 0; pi < prevT.length; pi++) {
          const pMov = normMovChk(prevT[pi][4]);
          const pEst = String(prevT[pi][13] || "").trim().toUpperCase();
          const pFin = String(prevT[pi][14] || "").trim();
          if (pMov === targetMovKey && pEst === "ACTIVO" && !pFin) {
            sheet.getRange(pi + 2, 14, 1, 2).setValues([["FINALIZADO", nowFormatted]]);
          }
        }
      }

      const urlFotoGeneral = payload.fotoGeneralBase64
        ? guardarFotoEnDrive(payload.fotoGeneralBase64, `Turno_${payload.turnoId}_General.jpg`)
        : "Sin foto";

      const urlFotoDesperfecto = payload.fotoDesperfectoBase64
        ? guardarFotoEnDrive(payload.fotoDesperfectoBase64, `Turno_${payload.turnoId}_Desperfecto.jpg`)
        : "Sin desperfectos";

      sheet.appendRow([
        payload.turnoId || `T-${Date.now()}`,
        payload.fechaInicio || nowFormatted,
        payload.rut || "",
        finalRangoChk,
        payload.movil || "",
        payload.cuadrante || "",
        Number(payload.kmInicial || 0),
        payload.estadoChecklist || "OK",
        payload.itemsMalos || "Ninguno",
        payload.observaciones || "",
        urlFotoGeneral,
        urlFotoDesperfecto,
        JSON.stringify(payload.respuestasChecklist || {}),
        "ACTIVO",
        "",
        "",
        ""
      ]);

      actualizarKmFlota(ss, payload.movil, Number(payload.kmInicial || 0));

      // Sincronizar automáticamente el checklist REAL recién ingresado (Móvil o Moto/Tango) en la conformación del turno CENCO ACTIVO
      try {
        const movUpperSync = String(payload.movil || "").trim().toUpperCase();
        const isPortSync = movUpperSync.indexOf("INSTALACI") === 0 || movUpperSync.indexOf("PORTER") === 0 || String(payload.rangoHorario || "").toUpperCase().indexOf("PORTER") !== -1;
        const shCencoAct = ss.getSheetByName(SHEETS.CENCO_TURNOS);
        if (!isPortSync && movUpperSync && shCencoAct && shCencoAct.getLastRow() > 1) {
          const cRows = shCencoAct.getRange(2, 1, shCencoAct.getLastRow() - 1, 16).getValues();
          for (let ci = cRows.length - 1; ci >= 0; ci--) {
            const cEst = String(cRows[ci][8] || "").trim().toUpperCase();
            const cRango = String(cRows[ci][6] || "").trim().toUpperCase();
            if (cEst === "ACTIVO" && (!cRango || cRango === finalRangoChk)) {
              let confObj = null;
              try { confObj = cRows[ci][15] ? JSON.parse(String(cRows[ci][15])) : {}; } catch (eJ) { confObj = {}; }
              if (!confObj || typeof confObj !== "object") confObj = {};
              if (!Array.isArray(confObj.moviles)) confObj.moviles = [];
              if (!Array.isArray(confObj.motoristas)) confObj.motoristas = [];
              const isMotoSync = /MOTO|TANGO/i.test(movUpperSync);
              const listKey = isMotoSync ? "motoristas" : "moviles";
              const prevMatch = confObj[listKey].find(u => u && normMovChk(u.movil || u.unidad) === targetMovKey);
              const newUnitObj = {
                movil: String(payload.movil || "").trim(),
                cuadrante: String(payload.cuadrante || (prevMatch && prevMatch.cuadrante) || "VOLANTE / TODA LA COMUNA"),
                nombre: String(payload.rut || "").trim(),
                kmInicio: String(payload.kmInicial || ""),
                radio: (prevMatch && prevMatch.radio) ? prevMatch.radio : "",
                pila: (prevMatch && prevMatch.pila) ? prevMatch.pila : "",
                camaraCorporal: (prevMatch && prevMatch.camaraCorporal) ? prevMatch.camaraCorporal : "NO",
                origen: "AUTO_CHECKLIST",
                turnoId: String(payload.turnoId || `T-${Date.now()}`).trim()
              };
              const idxExist = confObj[listKey].findIndex(u => u && normMovChk(u.movil || u.unidad) === targetMovKey);
              if (idxExist >= 0) confObj[listKey][idxExist] = newUnitObj;
              else confObj[listKey].push(newUnitObj);
              shCencoAct.getRange(ci + 2, 16).setValue(JSON.stringify(confObj));
              break;
            }
          }
        }
      } catch (ignoreSyncConf) {}

      // Guardar alertas clasificadas del checklist en Alertas_Flota (con foto y detalle exacto por ítem)
      const shAlertas = ss.getSheetByName(SHEETS.ALERTAS_FLOTA);
      if (shAlertas && Array.isArray(payload.alertasChecklist) && payload.alertasChecklist.length > 0) {
        payload.alertasChecklist.forEach((al, alIdx) => {
          const alId = al.id || `ALR-${Date.now()}-${alIdx}-${Math.floor(Math.random() * 1000)}`;
          let urlFotoAlerta = urlFotoDesperfecto !== "Sin desperfectos" ? urlFotoDesperfecto : urlFotoGeneral;
          if (al.fotoBase64 && String(al.fotoBase64).indexOf("data:image/") === 0) {
            urlFotoAlerta = guardarFotoEnDrive(al.fotoBase64, `${alId}_${al.itemId || "Falla"}.jpg`);
          }
          const obsAlerta = String(al.observaciones || payload.observaciones || "").trim();
          shAlertas.appendRow([
            alId,
            payload.fechaInicio || nowFormatted,
            payload.movil || "",
            payload.cuadrante || "",
            payload.rut || "",
            al.categoria || "OTROS",
            (al.prioridad || "MEDIA").toUpperCase(),
            al.itemLabel || al.itemId || "",
            al.estadoReportado || "",
            al.accionRecomendada || "Revisar / Gestionar",
            obsAlerta,
            urlFotoAlerta,
            "PENDIENTE",
            "",
            "",
            ""
          ]);
        });
      }

      return {
        ok: true,
        action: action,
        turnoId: payload.turnoId,
        urlFotoGeneral: urlFotoGeneral,
        urlFotoDesperfecto: urlFotoDesperfecto
      };
    }

    if (action === "REGISTRAR_PROCEDIMIENTO") {
      const sheet = ss.getSheetByName(SHEETS.PROCEDIMIENTOS);
      const procId = String(payload.procId || `PROC-${Date.now()}`).trim();

      // Anti-duplicados en servidor: bloquear doble envío por procId o misma firma de contenido (< 3 min)
      const procCache = CacheService.getScriptCache();
      const procSig = "PROC_DUP_" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
        [payload.rut || "", payload.movil || "", payload.tipo || "", payload.direccion || "", payload.detalle || ""].join("|").toUpperCase()
      )).slice(0, 28);
      if (procCache.get("PROC_ID_" + procId) || procCache.get(procSig)) {
        return { ok: true, action: action, procId: procId, duplicate: true, deduplicated: true };
      }

      // Idempotencia: si la cola offline reintenta el mismo procId, no duplicar fila ni fotos
      if (sheet && sheet.getLastRow() > 1 && payload.procId) {
        const lastRowP = sheet.getLastRow();
        const checkCountP = Math.min(250, lastRowP - 1);
        const startRowP = lastRowP - checkCountP + 1;
        const existProcIds = sheet.getRange(startRowP, 1, checkCountP, 1).getDisplayValues();
        for (let pi = existProcIds.length - 1; pi >= 0; pi--) {
          if (String(existProcIds[pi][0] || "").trim() === procId) {
            return { ok: true, action: action, procId: procId, duplicate: true, deduplicated: true };
          }
        }
      }
      procCache.put("PROC_ID_" + procId, "1", 600);
      procCache.put(procSig, "1", 180);

      const savedUrls = [];
      if (Array.isArray(payload.fotosBase64) && payload.fotosBase64.length > 0) {
        payload.fotosBase64.forEach((b64, idx) => {
          if (b64 && String(b64).indexOf("data:") === 0) {
            savedUrls.push(guardarFotoEnDrive(b64, `${procId}_${payload.tipo || "Proc"}_${idx + 1}.jpg`));
          }
        });
      } else if (payload.fotoBase64) {
        savedUrls.push(guardarFotoEnDrive(payload.fotoBase64, `${procId}_${payload.tipo || "Proc"}.jpg`));
      }
      const urlFoto = savedUrls.length > 0 ? savedUrls.join(" | ") : "Sin foto";

      sheet.appendRow([
        procId,
        payload.fechaRegistro || nowFormatted,
        payload.turnoId || "",
        payload.rut || "",
        finalRangoChk,
        payload.movil || "",
        payload.cuadrante || "",
        payload.tipo || "",
        payload.direccion || "",
        payload.detalle || "",
        urlFoto,
        payload.notificarCentral ? "SÍ" : "NO",
        payload.notificarJefatura ? "SÍ" : "NO"
      ]);

      // --- INTEGRACIÓN AUTOMÁTICA INSPECTORES -> BITÁCORA CENCO CAD ---
      const shCencoBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      let cencoFolioId = "";
      if (shCencoBit) {
        cencoFolioId = "CAD-INSP-" + String(Date.now()).slice(-6);
        const tipoUpper = String(payload.tipo || "PROCEDIMIENTO TERRENO").toUpperCase();
        const prioridadAuto = (tipoUpper.indexOf("INCIVILIDAD") >= 0 || tipoUpper.indexOf("FISCALIZ") >= 0) ? "ALTA" : "MEDIA";
        const historialInit = [{
          fecha: payload.fechaRegistro || nowFormatted,
          rol: "INSPECTOR TERRENO",
          usuario: payload.rut || "Inspector",
          accion: "Procedimiento ingresado directo desde terreno (" + (payload.movil || "Unidad") + ")"
        }];
        shCencoBit.appendRow([
          cencoFolioId,
          payload.fechaRegistro || nowFormatted,
          "INSPECTOR TERRENO",
          "FINALIZADO",
          prioridadAuto,
          tipoUpper,
          payload.subtipo || "Ingreso Directo Terreno",
          payload.cuadrante || "",
          payload.direccion || "",
          "Móvil en terreno: " + (payload.movil || "-"),
          "Inspector Municipal",
          "",
          payload.detalle || "",
          "INSPECTOR: " + (payload.rut || ""),
          "INGRESO DIRECTO",
          payload.movil || "",
          payload.fechaRegistro || nowFormatted,
          payload.fechaRegistro || nowFormatted,
          payload.fechaRegistro || nowFormatted,
          "Registrado y cerrado en terreno por Inspector",
          urlFoto,
          obtenerTurnoCencoActivoId(ss) || payload.turnoId || "",
          procId,
          JSON.stringify(historialInit)
        ]);
      }

      if (CONFIG.ENVIAR_CORREOS_REALES && (payload.notificarCentral || payload.notificarJefatura)) {
        enviarNotificacionCorreo(payload, urlFoto, nowFormatted);
      }

      // Respaldo automático en Telegram post-lock (fecha, hora, lugar e imagen)
      const tgProc = {
        titulo: "PROCEDIMIENTO INSPECTOR",
        folio: cencoFolioId || procId,
        fecha: payload.fechaRegistro || nowFormatted,
        tipo: payload.tipo || "Procedimiento Terreno",
        cuadrante: payload.cuadrante || "-",
        lugar: payload.direccion || "-",
        gps: payload.gps || "",
        movil: payload.movil || "-",
        responsable: payload.rut || "Inspector Municipal",
        detalle: payload.detalle || "Sin observaciones",
        urlFotoDrive: urlFoto,
        imagenesBase64: (Array.isArray(payload.fotosBase64) && payload.fotosBase64.length > 0)
          ? payload.fotosBase64.filter(b => b && String(b).indexOf("data:") === 0).slice(0, 4)
          : (payload.fotoBase64 ? [payload.fotoBase64] : [])
      };
      postLockTasks.push(() => enviarRespaldoTelegram(tgProc));

      return { ok: true, action: action, procId: procId, cencoFolioId: cencoFolioId, urlFoto: urlFoto };
    }

    if (action === "RESOLVER_TAREA") {
      const sheet = ss.getSheetByName(SHEETS.TAREAS);
      const regId = `TAR-${Date.now()}`;

      const savedTaskUrls = [];
      if (Array.isArray(payload.fotosBase64) && payload.fotosBase64.length > 0) {
        payload.fotosBase64.forEach((b64, idx) => {
          if (b64 && String(b64).indexOf("data:") === 0) {
            savedTaskUrls.push(guardarFotoEnDrive(b64, `${regId}_${payload.taskId}_${idx + 1}.jpg`));
          }
        });
      } else if (payload.fotoBase64) {
        savedTaskUrls.push(guardarFotoEnDrive(payload.fotoBase64, `${regId}_${payload.taskId}.jpg`));
      }
      const urlFoto = savedTaskUrls.length > 0 ? savedTaskUrls.join(" | ") : "Sin foto";

      sheet.appendRow([
        regId,
        payload.fechaRegistro || nowFormatted,
        todayISO,
        payload.taskId || "",
        payload.taskDesc || "",
        payload.turnoId || "",
        payload.rut || "",
        finalRangoChk,
        payload.movil || "",
        payload.cuadrante || "",
        payload.direccion || "",
        payload.detalle || "",
        urlFoto
      ]);

      // --- INTEGRACIÓN AUTOMÁTICA TAREAS DIARIAS -> BITÁCORA CENCO CAD ---
      const shCencoBitTar = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      let cencoFolioId = "";
      if (shCencoBitTar) {
        cencoFolioId = "CAD-TAR-" + String(Date.now()).slice(-6);
        const descTarea = String(payload.taskDesc || "Tarea Diaria de Cuadrante").trim();
        const obsTarea = String(payload.detalle || "Visto bueno otorgado en terreno.").trim();
        const detalleCompleto = "TAREA CUMPLIDA: " + descTarea + (obsTarea ? " | Obs: " + obsTarea : "");
        const historialInit = [{
          fecha: payload.fechaRegistro || nowFormatted,
          rol: "INSPECTOR TERRENO",
          usuario: payload.rut || "Inspector",
          accion: "Tarea diaria cumplida y reportada desde terreno (" + (payload.movil || "Unidad") + ")"
        }];
        shCencoBitTar.appendRow([
          cencoFolioId,
          payload.fechaRegistro || nowFormatted,
          "TAREA DIARIA",
          "FINALIZADO",
          "MEDIA",
          "TAREA DIARIA CUMPLIDA",
          descTarea.slice(0, 120),
          payload.cuadrante || "",
          payload.direccion || "",
          "Móvil en terreno: " + (payload.movil || "-"),
          "Inspector Municipal",
          "",
          detalleCompleto,
          "INSPECTOR: " + (payload.rut || ""),
          "INGRESO DIRECTO",
          payload.movil || "",
          payload.fechaRegistro || nowFormatted,
          payload.fechaRegistro || nowFormatted,
          payload.fechaRegistro || nowFormatted,
          "Visto bueno de tarea diaria registrado en terreno",
          urlFoto,
          obtenerTurnoCencoActivoId(ss) || payload.turnoId || "",
          regId,
          JSON.stringify(historialInit)
        ]);
      }

      // Respaldo automático en Telegram post-lock (Tarea Diaria con fecha, hora, lugar e imagen)
      const tgTar = {
        titulo: "TAREA DIARIA CUMPLIDA",
        folio: cencoFolioId || regId,
        fecha: payload.fechaRegistro || nowFormatted,
        tipo: payload.taskDesc || "Tarea Diaria de Cuadrante",
        cuadrante: payload.cuadrante || "-",
        lugar: payload.direccion || "-",
        gps: payload.gps || "",
        movil: payload.movil || "-",
        responsable: payload.rut || "Inspector Municipal",
        detalle: payload.detalle || "Visto bueno otorgado en terreno.",
        urlFotoDrive: urlFoto,
        imagenesBase64: (Array.isArray(payload.fotosBase64) && payload.fotosBase64.length > 0)
          ? payload.fotosBase64.filter(b => b && String(b).indexOf("data:") === 0).slice(0, 4)
          : (payload.fotoBase64 ? [payload.fotoBase64] : [])
      };
      postLockTasks.push(() => enviarRespaldoTelegram(tgTar));

      return { ok: true, action: action, regId: regId, cencoFolioId: cencoFolioId, urlFoto: urlFoto };
    }

    if (action === "CERRAR_TURNO") {
      const sheetCierres = ss.getSheetByName(SHEETS.CIERRES);
      const sheetTurnos = ss.getSheetByName(SHEETS.TURNOS);
      const kmIni = Number(payload.kmInicial || 0);
      const kmFin = Number(payload.kmTermino || 0);
      const kmRecorridos = Math.max(0, kmFin - kmIni);

      sheetCierres.appendRow([
        `CIE-${Date.now()}`,
        payload.fechaTermino || nowFormatted,
        payload.turnoId || "",
        payload.rut || "",
        finalRangoChk,
        payload.movil || "",
        payload.cuadrante || "",
        kmIni,
        kmFin,
        kmRecorridos
      ]);

      if (sheetTurnos.getLastRow() > 1) {
        const lastRowT = sheetTurnos.getLastRow();
        const tData = sheetTurnos.getRange(2, 1, lastRowT - 1, 14).getValues();
        const targetTid = String(payload.turnoId || "").trim();
        const targetMovil = String(payload.movil || "").trim().toUpperCase();
        const targetRut = String(payload.rut || "").trim().toUpperCase();
        const targetRango = String(payload.rangoHorario || "").trim().toUpperCase();
        let closedExact = false;

        // 1) Siempre cerrar primero por turnoId exacto para NUNCA cerrar el turno entrante de otro inspector en el mismo móvil
        if (targetTid) {
          for (let i = tData.length - 1; i >= 0; i--) {
            const rowTid = String(tData[i][0] || "").trim();
            if (rowTid === targetTid) {
              const rowIndex = i + 2;
              sheetTurnos.getRange(rowIndex, 14, 1, 4).setValues([[
                "FINALIZADO",
                payload.fechaTermino || nowFormatted,
                kmFin,
                kmRecorridos
              ]]);
              closedExact = true;
            }
          }
        }

        // 2) Solo si no existía fila con ese turnoId, cerrar la fila ACTIVA del mismo móvil Y mismo inspector/rango horario
        if (!closedExact && targetMovil) {
          for (let i = tData.length - 1; i >= 0; i--) {
            const rowMovil = String(tData[i][4] || "").trim().toUpperCase();
            const rowEstado = String(tData[i][13] || "").trim().toUpperCase();
            const rowRut = String(tData[i][2] || "").trim().toUpperCase();
            const rowRango = String(tData[i][3] || "").trim().toUpperCase();
            if (rowMovil !== targetMovil || rowEstado !== "ACTIVO") continue;
            if (targetRut && rowRut && rowRut !== targetRut) continue;
            if (targetRango && rowRango && rowRango !== targetRango) continue;
            const rowIndex = i + 2;
            sheetTurnos.getRange(rowIndex, 14, 1, 4).setValues([[
              "FINALIZADO",
              payload.fechaTermino || nowFormatted,
              kmFin,
              kmRecorridos
            ]]);
            break;
          }
        }
      }

      actualizarKmFlota(ss, payload.movil, kmFin);
      invalidateBootstrapCache();

      return { ok: true, action: action, kmRecorridos: kmRecorridos };
    }

    // ========================================================================
    // ACCIONES SISTEMA CAD CENCO 1410 (TELEFONISTA -> DESPACHADOR <-> CCTV)
    // ========================================================================
    if (action === "CENCO_INICIO_TURNO" || action === "CENCO_GUARDAR_CONFORMACION") {
      const shTurnos = ss.getSheetByName(SHEETS.CENCO_TURNOS);
      const serverHourCenco = Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "H"));
      const autoRangoCenco = (serverHourCenco >= 7 && serverHourCenco < 15) ? "MANANA" : ((serverHourCenco >= 15 && serverHourCenco < 23) ? "TARDE" : "NOCHE");
      const newRangoUp = autoRangoCenco;
      let turnoCencoId = payload.turnoCencoId || ("CENCO-T-" + Date.now());
      const confJsonObj = payload.conformacion ? Object.assign({}, payload.conformacion, { rangoHorario: newRangoUp }) : null;
      const confJson = confJsonObj ? JSON.stringify(confJsonObj) : "";
      const forceNewShift = Boolean(payload.forceNewShift);
      let updatedRow = -1;
      if (!forceNewShift && shTurnos.getLastRow() > 1) {
        const metaRows = shTurnos.getRange(2, 1, shTurnos.getLastRow() - 1, 9).getValues();
        for (let i = metaRows.length - 1; i >= 0; i--) {
          const rId = String(metaRows[i][0] || "").trim();
          const rRango = String(metaRows[i][6] || "").trim().toUpperCase();
          const rEst = String(metaRows[i][8] || "").trim().toUpperCase();
          if (rId === String(turnoCencoId)) {
            // NUNCA sobrescribir un turno ya FINALIZADO ni un turno de otro rango horario
            if (rEst === "ACTIVO" && rRango === newRangoUp) {
              updatedRow = i + 2;
            } else {
              turnoCencoId = "CENCO-T-" + String(Date.now()).slice(-6);
            }
            break;
          }
        }
      }

      // Limpiar alertas de intentos de checklist bloqueados porque el turno ya quedó conformado
      try { CacheService.getScriptCache().remove("UNCONFORMED_CHECKLIST_ATTEMPTS"); } catch (eClr) {}

      // Siempre cerrar checklists/móviles rezagados de otro rango horario (turno anterior) en Turnos_y_Checklist
      const shInspClean = ss.getSheetByName(SHEETS.TURNOS);
      if (shInspClean && shInspClean.getLastRow() > 1) {
        const inspRows = shInspClean.getRange(2, 1, shInspClean.getLastRow() - 1, 15).getValues();
        for (let ii = 0; ii < inspRows.length; ii++) {
          const iEst = String(inspRows[ii][13] || "").trim().toUpperCase();
          const iFin = String(inspRows[ii][14] || "").trim();
          const iRango = String(inspRows[ii][3] || "").trim().toUpperCase();
          if (iEst === "ACTIVO" && !iFin && iRango && iRango !== newRangoUp) {
            shInspClean.getRange(ii + 2, 14, 1, 2).setValues([["FINALIZADO", nowFormatted]]);
          }
        }
      }

      if (updatedRow > 0) {
        shTurnos.getRange(updatedRow, 7, 1, 2).setValues([[
          newRangoUp,
          payload.novedadesInicio || "Conformación de turno actualizada"
        ]]);
        if (confJson) shTurnos.getRange(updatedRow, 16).setValue(confJson);
      } else {
        // Cerrar cualquier turno CENCO anterior que haya quedado ACTIVO por error antes de abrir el nuevo
        if (shTurnos.getLastRow() > 1) {
          const prevRows = shTurnos.getRange(2, 1, shTurnos.getLastRow() - 1, 9).getValues();
          for (let pi = 0; pi < prevRows.length; pi++) {
            const pId = String(prevRows[pi][0] || "").trim();
            const pEst = String(prevRows[pi][8] || "").trim().toUpperCase();
            if (pEst === "ACTIVO" && pId !== String(turnoCencoId)) {
              shTurnos.getRange(pi + 2, 9, 1, 2).setValues([["FINALIZADO", nowFormatted]]);
            }
          }
        }
        shTurnos.appendRow([
          turnoCencoId,
          payload.fechaInicio || nowFormatted,
          payload.rut || "",
          payload.operador || "",
          (payload.rolCenco || "CENCO_DESPACHADOR").toUpperCase(),
          payload.puesto || "Central Peña Seguro — Despacho Radial",
          newRangoUp,
          payload.novedadesInicio || "Conformación de turno CENCO",
          "ACTIVO",
          "",
          0,
          0,
          0,
          "",
          "",
          confJson
        ]);
      }

      // Registrar o actualizar en Turnos_y_Checklist los móviles y motoristas agregados manualmente por el despachador
      // y cerrar cualquier unidad MANUAL (MAN-...) que haya sido retirada de la conformación
      if (payload.conformacion) {
        const shInspTurnos = ss.getSheetByName(SHEETS.TURNOS);
        const manualUnits = [].concat(
          Array.isArray(payload.conformacion.moviles) ? payload.conformacion.moviles : [],
          Array.isArray(payload.conformacion.motoristas) ? payload.conformacion.motoristas : []
        );
        if (shInspTurnos) {
          const keepManualIds = {};
          const normMovConf = (v) => String(v || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
          const activeRealMovKeys = {};
          const existingIdsMap = {};
          const lastInspRow = shInspTurnos.getLastRow();
          if (lastInspRow > 1) {
            const existingRows = shInspTurnos.getRange(2, 1, lastInspRow - 1, 15).getValues();
            for (let i = 0; i < existingRows.length; i++) {
              const kId = String(existingRows[i][0] || "").trim();
              if (kId) existingIdsMap[kId] = i + 2;
              const rowEst = String(existingRows[i][13] || "").trim().toUpperCase();
              const rowFin = String(existingRows[i][14] || "").trim();
              const rowRango = String(existingRows[i][3] || "").trim().toUpperCase();
              const isManualSheetRow = kId.toUpperCase().indexOf("MAN-") === 0 || String(existingRows[i][7] || "").toLowerCase().indexOf("manual") !== -1;
              if (!isManualSheetRow && rowEst === "ACTIVO" && !rowFin && (!rowRango || rowRango === newRangoUp)) {
                const mkReal = normMovConf(existingRows[i][4]);
                if (mkReal) activeRealMovKeys[mkReal] = true;
              }
            }
            manualUnits.forEach((u, idx) => {
              if (!u || !u.movil || u.origen === "AUTO_CHECKLIST") return;
              const uNombre = String(u.nombre || "").trim();
              if (!uNombre || uNombre.toLowerCase() === "inspector") return;
              if (activeRealMovKeys[normMovConf(u.movil)]) return;
              const mTid = String(u.turnoId || ("MAN-" + Date.now() + "-" + idx)).trim();
              u._resolvedTid = mTid;
              keepManualIds[mTid] = true;
            });
            for (let i = 0; i < existingRows.length; i++) {
              const kId = String(existingRows[i][0] || "").trim();
              const rowEst = String(existingRows[i][13] || "").trim().toUpperCase();
              const rowFin = String(existingRows[i][14] || "").trim();
              const isManualSheetRow = kId.toUpperCase().indexOf("MAN-") === 0 || String(existingRows[i][7] || "").toLowerCase().indexOf("manual") !== -1;
              if (isManualSheetRow && rowEst === "ACTIVO" && !rowFin && !keepManualIds[kId]) {
                shInspTurnos.getRange(i + 2, 14, 1, 2).setValues([["FINALIZADO", nowFormatted]]);
              }
            }
          }
          manualUnits.forEach((u, idx) => {
            if (!u || !u.movil || u.origen === "AUTO_CHECKLIST") return;
            const uNombre = String(u.nombre || "").trim();
            if (!uNombre || uNombre.toLowerCase() === "inspector") return;
            if (activeRealMovKeys[normMovConf(u.movil)]) return;
            const mTid = u._resolvedTid || String(u.turnoId || ("MAN-" + Date.now() + "-" + idx)).trim();
            const obsStr = "Radio: " + (u.radio || "-") + " | Pila: " + (u.pila || "-") + " | Cám. Corporal: " + (u.camaraCorporal || "NO");
            const rowData = [
              mTid,
              nowFormatted,
              u.nombre || "Inspector",
              newRangoUp,
              u.movil,
              u.cuadrante || "252A",
              Number(u.kmInicio || 0),
              "Conformado Manual CENCO",
              "Ninguno",
              obsStr,
              "Conformación CENCO",
              "Sin desperfectos",
              JSON.stringify({ manualCenco: true, radio: u.radio || "", pila: u.pila || "", camaraCorporal: u.camaraCorporal || "NO" }),
              "ACTIVO",
              "",
              "",
              ""
            ];
            if (existingIdsMap[mTid]) {
              shInspTurnos.getRange(existingIdsMap[mTid], 1, 1, 17).setValues([rowData]);
            } else {
              shInspTurnos.appendRow(rowData);
              existingIdsMap[mTid] = shInspTurnos.getLastRow();
            }
            if (Number(u.kmInicio || 0) > 0) actualizarKmFlota(ss, u.movil, Number(u.kmInicio));
          });
        }

        // Enviar Conformación Oficial del Turno completa como respaldo automático a Telegram (post-lock)
        if (payload.conformacionResumen) {
          const tgConf = {
            titulo: "CONFORMACIÓN DE TURNO " + (payload.rangoHorario || ""),
            folio: turnoCencoId,
            fecha: payload.fechaInicio || nowFormatted,
            tipo: "Inicio y Conformación de Turno CENCO 1410",
            cuadrante: "TODA LA COMUNA",
            lugar: "Central CENCO 1410 Peñaflor",
            movil: manualUnits.length + " unidad(es) en terreno",
            responsable: payload.operador || "Despachador CENCO",
            detalle: payload.conformacionResumen,
            imagenesBase64: []
          };
          postLockTasks.push(() => enviarRespaldoTelegram(tgConf));
        }
      }

      return { ok: true, action: action, turnoCencoId: turnoCencoId };
    }

    if (action === "CENCO_CERRAR_TURNO") {
      const shTurnos = ss.getSheetByName(SHEETS.CENCO_TURNOS);
      const turnoCencoId = String(payload.turnoCencoId || "").trim();
      const fechaCierre = payload.fechaCierre || nowFormatted;
      const isIndividualOpClose = turnoCencoId.indexOf("OP-FIN-") === 0;
      const serverHourClose = Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "H"));
      const autoRangoClose = (serverHourClose >= 7 && serverHourClose < 15) ? "MANANA" : ((serverHourClose >= 15 && serverHourClose < 23) ? "TARDE" : "NOCHE");

      // Salida individual de otros operadores (Call Center, CCTV, Malloquito, Supervisor):
      // Solo registra su hora/fecha de término de turno SIN cerrar el turno oficial del Despachador ni los móviles
      if (isIndividualOpClose) {
        if (shTurnos) {
          shTurnos.appendRow([
            turnoCencoId,
            payload.fechaInicio || fechaCierre,
            payload.rut || "",
            payload.operador || "",
            (payload.rolCenco || "CENCO_TELEFONISTA").toUpperCase(),
            payload.puesto || "Operador CENCO",
            autoRangoClose,
            "",
            "FINALIZADO",
            fechaCierre,
            0, 0, 0,
            payload.resumenCierre || ("Término de turno operador registrado el " + fechaCierre),
            ""
          ]);
        }
        return { ok: true, action: action, turnoCencoId: turnoCencoId, individualClose: true };
      }

      // PROTECCIÓN ANTI-CIERRE CRUZADO:
      // Si el turnoCencoId enviado YA estaba FINALIZADO (ej. sesión rezagada del turno anterior) o NO coincide con el turno ACTIVO vigente,
      // abortar sin tocar el turno nuevo ni los móviles en terreno del turno actual.
      let targetCloseRango = String(payload.rangoHorario || autoRangoClose).trim().toUpperCase();
      if (shTurnos && shTurnos.getLastRow() > 1) {
        const checkRows = shTurnos.getRange(2, 1, shTurnos.getLastRow() - 1, 9).getValues();
        let activeRowId = "";
        let activeRowRango = "";
        let requestedRowState = "";
        for (let ci = checkRows.length - 1; ci >= 0; ci--) {
          const cId = String(checkRows[ci][0] || "").trim();
          const cRango = String(checkRows[ci][6] || "").trim().toUpperCase();
          const cEst = String(checkRows[ci][8] || "").trim().toUpperCase();
          if (!activeRowId && cEst === "ACTIVO" && cId.indexOf("OP-FIN-") !== 0) {
            activeRowId = cId;
            activeRowRango = cRango;
          }
          if (turnoCencoId && cId === turnoCencoId && !requestedRowState) {
            requestedRowState = cEst;
          }
        }
        if (turnoCencoId && requestedRowState && requestedRowState !== "ACTIVO") {
          return { ok: true, action: action, turnoCencoId: turnoCencoId, alreadyClosed: true, skippedStaleClose: true };
        }
        if (turnoCencoId && activeRowId && activeRowId !== turnoCencoId) {
          return { ok: false, action: action, error: "El turno " + turnoCencoId + " no corresponde al turno activo vigente (" + activeRowId + "). Cierre bloqueado para proteger el turno en curso." };
        }
        if (activeRowRango) targetCloseRango = activeRowRango;
      }

      let pdfUrl = "";
      if (payload.pdfBase64) {
        const safeName = ("Acta_Turno_CENCO_" + (turnoCencoId || Date.now()) + ".pdf").replace(/[^a-zA-Z0-9._-]/g, "_");
        pdfUrl = guardarPdfCencoEnDrive(payload.pdfBase64, safeName);
      }

      // Cierre oficial del Despachador: cerrar SOLO el turno indicado (o el activo del mismo rango si no vino ID)
      let updated = false;
      if (shTurnos && shTurnos.getLastRow() > 1) {
        const numRows = shTurnos.getLastRow() - 1;
        const rowsMeta = shTurnos.getRange(2, 1, numRows, 9).getValues();
        for (let i = rowsMeta.length - 1; i >= 0; i--) {
          const rowId = String(rowsMeta[i][0] || "").trim();
          const rowRango = String(rowsMeta[i][6] || "").trim().toUpperCase();
          const rowEstado = String(rowsMeta[i][8] || "").trim().toUpperCase();
          const matchesTarget = (turnoCencoId && rowId === turnoCencoId) || (!turnoCencoId && rowEstado === "ACTIVO" && (!rowRango || rowRango === targetCloseRango));
          if (matchesTarget && rowEstado === "ACTIVO") {
            shTurnos.getRange(i + 2, 9, 1, 7).setValues([[
              "FINALIZADO",
              fechaCierre,
              Number(payload.totalIngresados || 0),
              Number(payload.totalDespachados || 0),
              Number(payload.totalFinalizados || 0),
              payload.resumenCierre || "",
              pdfUrl || "Generado localmente"
            ]]);
            updated = true;
          }
        }
      }
      if (!updated && shTurnos) {
        shTurnos.appendRow([
          turnoCencoId || ("CENCO-T-" + Date.now()),
          payload.fechaInicio || fechaCierre,
          payload.rut || "",
          payload.operador || "",
          (payload.rolCenco || "CENCO_SUPERVISOR").toUpperCase(),
          payload.puesto || "Consola CENCO",
          (payload.rangoHorario || "MANANA").toUpperCase(),
          payload.novedadesInicio || "",
          "FINALIZADO",
          fechaCierre,
          Number(payload.totalIngresados || 0),
          Number(payload.totalDespachados || 0),
          Number(payload.totalFinalizados || 0),
          payload.resumenCierre || "",
          pdfUrl || "Generado localmente"
        ]);
      }

      // 1. Cerrar TODOS los vehículos activos en Turnos_y_Checklist con sus Km de Término y registrar en Cierres_Turno
      const vehiculosCierre = Array.isArray(payload.vehiculosCierre) ? payload.vehiculosCierre : [];
      const cierreByTid = {};
      const cierreByMov = {};
      const normVeh = (v) => String(v || "").replace(/[^A-Z0-9]/gi, "").toUpperCase();
      vehiculosCierre.forEach(v => {
        if (!v) return;
        if (v.turnoId) cierreByTid[String(v.turnoId).trim()] = v;
        const nk = normVeh(v.movil);
        if (nk) cierreByMov[nk] = v;
      });

      const shInspTurnos = ss.getSheetByName(SHEETS.TURNOS);
      const shCierres = ss.getSheetByName(SHEETS.CIERRES);
      const closedMovKeys = {};
      const closedSummaryLines = [];
      let closedVehiclesCount = 0;

      if (shInspTurnos && shInspTurnos.getLastRow() > 1) {
        const lastRowT = shInspTurnos.getLastRow();
        const startRowT = 2;
        const scanT = lastRowT - 1;
        const rowsT = shInspTurnos.getRange(startRowT, 1, scanT, 17).getValues();
        for (let i = 0; i < rowsT.length; i++) {
          const r = rowsT[i];
          const tid = String(r[0] || "").trim();
          const est = String(r[13] || "").trim().toUpperCase();
          const fFin = String(r[14] || "").trim();
          const rRangoT = String(r[3] || "").trim().toUpperCase();
          if (est === "FINALIZADO" || est === "CERRADO" || fFin) continue;
          if (targetCloseRango && rRangoT && rRangoT !== targetCloseRango) continue;
          const mov = String(r[4] || "").trim();
          const nk = normVeh(mov);
          const matchExactTid = (tid && cierreByTid[tid]) ? cierreByTid[tid] : null;
          const movCand = (!matchExactTid && nk && cierreByMov[nk]) ? cierreByMov[nk] : null;
          const match = matchExactTid || movCand || null;
          const kmIni = Number(r[6] || (match ? match.kmInicial : 0) || 0);
          const kmTerm = match && Number(match.kmTermino || 0) > 0 ? Number(match.kmTermino) : kmIni;
          const kmRec = kmTerm > kmIni ? (kmTerm - kmIni) : 0;

          shInspTurnos.getRange(startRowT + i, 14, 1, 4).setValues([["FINALIZADO", fechaCierre, kmTerm || "", kmRec]]);
          if (shCierres) {
            shCierres.appendRow([
              "CIE-CENCO-" + Date.now() + "-" + i,
              fechaCierre,
              tid,
              String(r[2] || (match ? match.rut : "") || ""),
              String(r[3] || payload.rangoHorario || "MANANA"),
              mov,
              String(r[5] || (match ? match.cuadrante : "") || ""),
              kmIni,
              kmTerm,
              kmRec
            ]);
          }
          if (kmTerm > 0 && mov) actualizarKmFlota(ss, mov, kmTerm);
          if (nk) closedMovKeys[nk] = true;
          closedVehiclesCount++;
          closedSummaryLines.push("• " + mov + " (" + (r[2] || "-") + "): Km " + kmIni + " → " + kmTerm + " (+" + kmRec + " km)");
        }
      }

      // Registrar también cualquier vehículo en vehiculosCierre que no figurara aún como ACTIVO en Turnos_y_Checklist
      // (ej. unidades ingresadas manualmente en Conformación CENCO) en Turnos_y_Checklist, Cierres_Turno y Config_Flota
      vehiculosCierre.forEach((v, idx) => {
        const nk = normVeh(v && v.movil);
        if (!nk || closedMovKeys[nk]) return;
        const kmIni = Number(v.kmInicial || 0);
        const kmTerm = Number(v.kmTermino || 0) || kmIni;
        const kmRec = kmTerm > kmIni ? (kmTerm - kmIni) : 0;
        const manTid = v.turnoId || ("MAN-" + Date.now() + "-" + idx);
        if (shInspTurnos) {
          shInspTurnos.appendRow([
            manTid,
            payload.fechaInicio || fechaCierre,
            v.rut || "",
            v.rangoHorario || payload.rangoHorario || "MANANA",
            v.movil,
            v.cuadrante || "",
            kmIni,
            "Cierre Manual CENCO",
            0,
            "Cerrado por Despachador CENCO con Km de Término",
            "", "", "{}",
            "FINALIZADO",
            fechaCierre,
            kmTerm || "",
            kmRec
          ]);
        }
        if (shCierres) {
          shCierres.appendRow([
            "CIE-CENCO-M-" + Date.now() + "-" + idx,
            fechaCierre,
            manTid,
            v.rut || "",
            v.rangoHorario || payload.rangoHorario || "MANANA",
            v.movil,
            v.cuadrante || "",
            kmIni,
            kmTerm,
            kmRec
          ]);
        }
        if (kmTerm > 0) actualizarKmFlota(ss, v.movil, kmTerm);
        closedMovKeys[nk] = true;
        closedVehiclesCount++;
        closedSummaryLines.push("• " + v.movil + " (" + (v.rut || "-") + "): Km " + kmIni + " → " + kmTerm + " (+" + kmRec + " km)");
      });

      // Forzar actualización inmediata del Km Actual en Config_Flota para todos los vehículos cerrados (incluso si bajó por corrección)
      try {
        const shFlotaSync = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
        if (shFlotaSync && shFlotaSync.getLastRow() > 1 && vehiculosCierre.length > 0) {
          const flData = shFlotaSync.getRange(2, 1, shFlotaSync.getLastRow() - 1, 7).getValues();
          vehiculosCierre.forEach(v => {
            const kmT = Number(v && v.kmTermino || 0);
            const nk = normVeh(v && v.movil);
            if (!nk || kmT <= 0) return;
            for (let fi = 0; fi < flData.length; fi++) {
              if (normVeh(flData[fi][1]) === nk) {
                shFlotaSync.getRange(fi + 2, 7).setValue(kmT);
                break;
              }
            }
          });
        }
      } catch (ignoreFlotaForce) {}

      // Cerrar también tareas diarias pendientes del turno saliente para que no se arrastren al turno entrante
      try {
        const shBitTasks = ss.getSheetByName(SHEETS.CENCO_BITACORA);
        if (shBitTasks && shBitTasks.getLastRow() > 1) {
          const bLast = shBitTasks.getLastRow();
          const bScan = Math.min(120, bLast - 1);
          const bStart = bLast - bScan + 1;
          const bRows = shBitTasks.getRange(bStart, 1, bScan, 6).getValues();
          for (let bi = 0; bi < bRows.length; bi++) {
            const fid = String(bRows[bi][0] || "").trim().toUpperCase();
            const orig = String(bRows[bi][2] || "").trim().toUpperCase();
            const est = String(bRows[bi][3] || "").trim().toUpperCase();
            if ((fid.indexOf("CAD-TAR-") === 0 || orig.indexOf("TAREA DIARIA") >= 0) && est !== "FINALIZADO" && est !== "DESCARTADA" && est !== "CANCELADO") {
              shBitTasks.getRange(bStart + bi, 4).setValue("FINALIZADO");
            }
          }
        }
      } catch (ignoreCloseTasks) {}

      // 2. Eliminar del registro TODAS las salidas de geocerca GPS al cerrar turno (deja la bitácora limpia y alineada para el turno entrante, manteniendo los procedimientos reales abiertos)
      const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      let closedGeofencesCount = 0;
      if (shBit && shBit.getLastRow() > 1) {
        const lastRowB = shBit.getLastRow();
        const rowsB = shBit.getRange(2, 1, lastRowB - 1, 6).getValues();
        for (let i = rowsB.length - 1; i >= 0; i--) {
          const r = rowsB[i];
          const fId = String(r[0] || "").trim().toUpperCase();
          const orig = String(r[2] || "").trim().toUpperCase();
          const cat = String(r[5] || "").trim().toUpperCase();
          const isGeo = fId.indexOf("CAD-GPS-") === 0 || orig === "ALERTA GPS GEOCERCA" || cat.indexOf("GEOCERCA") >= 0;
          if (!isGeo) continue;
          shBit.deleteRow(i + 2);
          closedGeofencesCount++;
        }
      }

      // 3. Expirar autorizaciones TODO_TURNO en nube para que el turno entrante inicie limpio
      const updatedAuths = getCloudGeofenceAuths().map(a => {
        if (a && !a.revocada && (String(a.modo || "").toUpperCase() === "TODO_TURNO" || (turnoCencoId && a.turnoCencoId === turnoCencoId))) {
          a.revocada = true;
        }
        return a;
      });
      saveCloudGeofenceAuths(updatedAuths);

      // 4. Enviar resumen de Cierre de Turno y kilometrajes finales a Telegram
      const tgLines = [
        "🔒 CIERRE OFICIAL DE TURNO CENCO (" + (payload.rangoHorario || "-") + ")",
        "👤 Cierra: " + (payload.operador || "-") + (payload.recibeTurno ? ("  |  Recibe: " + payload.recibeTurno) : ""),
        "📊 Totales: " + Number(payload.totalIngresados || 0) + " registrados • " + Number(payload.totalFinalizados || 0) + " finalizados • " + closedGeofencesCount + " geocercas cerradas",
        "📝 Novedades: " + (payload.resumenCierre || "Sin novedades")
      ];
      if (closedSummaryLines.length > 0) {
        tgLines.push("🚓 VEHÍCULOS CERRADOS (" + closedVehiclesCount + "):");
        closedSummaryLines.forEach(l => tgLines.push(l));
      }
      const bcTurno = Array.isArray(payload.bodycamEntregasTurno) ? payload.bodycamEntregasTurno : [];
      if (bcTurno.length > 0) {
        tgLines.push("📹 ENTREGA CÁMARAS BODY AXON 4 (" + bcTurno.length + "):");
        bcTurno.forEach(b => {
          tgLines.push("• Body " + (b.codigo || "-") + (b.serie ? (" (" + b.serie + ")") : "") + " → " + (b.funcionario || "-") + " [" + (b.estado || "EN_TERRENO") + "]");
        });
      }
      const tgCierreCenco = {
        titulo: "CIERRE DE TURNO CENCO " + (payload.rangoHorario || ""),
        folio: turnoCencoId || ("CENCO-T-" + Date.now()),
        fecha: fechaCierre,
        tipo: "Cierre Oficial de Turno y Kilometrajes",
        cuadrante: "TODA LA COMUNA",
        lugar: "Central CENCO 1410 Peñaflor",
        movil: closedVehiclesCount + " vehículo(s) cerrado(s)",
        responsable: payload.operador || "Operador CENCO",
        detalle: tgLines.join("\n"),
        urlFotoDrive: pdfUrl || "",
        imagenesBase64: []
      };
      postLockTasks.push(() => enviarRespaldoTelegram(tgCierreCenco));

      return {
        ok: true,
        action: action,
        turnoCencoId: turnoCencoId,
        pdfUrl: pdfUrl,
        closedVehiclesCount: closedVehiclesCount,
        closedGeofencesCount: closedGeofencesCount
      };
    }

    if (action === "CENCO_CREAR_INCIDENTE") {
      const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      const folioId = String(payload.folioId || ("CAD-" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd") + "-" + String(Date.now()).slice(-4))).trim();

      // Anti-duplicados en servidor: bloquear doble envío por folioId o misma firma de relato (< 3 min)
      const incCache = CacheService.getScriptCache();
      const incSig = "INC_DUP_" + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5,
        [payload.origen || "", payload.categoria || "", payload.subcategoria || "", payload.direccion || "", payload.detalle || ""].join("|").toUpperCase()
      )).slice(0, 28);
      if (incCache.get("INC_FOLIO_" + folioId) || incCache.get(incSig)) {
        return { ok: true, action: action, folioId: folioId, duplicate: true, deduplicated: true };
      }

      // Idempotencia: si el folioId ya existe en CENCO_Bitacora_CAD, no duplicar la fila en reintentos de red/cola offline
      if (shBit && shBit.getLastRow() > 1 && payload.folioId) {
        const existFolios = shBit.getRange(2, 1, shBit.getLastRow() - 1, 1).getDisplayValues();
        for (let fi = existFolios.length - 1; fi >= 0; fi--) {
          if (String(existFolios[fi][0] || "").trim() === folioId) {
            return { ok: true, action: action, folioId: folioId, duplicate: true, deduplicated: true };
          }
        }
      }
      incCache.put("INC_FOLIO_" + folioId, "1", 600);
      incCache.put(incSig, "1", 180);
      const movilesStrPre = String(payload.movilesAsignados || "").trim();
      const origenUp = String(payload.origen || "").trim().toUpperCase();
      const isGpsGeoAlert = origenUp === "ALERTA GPS GEOCERCA" || String(folioId).indexOf("CAD-GPS-") === 0;

      // Bloqueo en servidor para alertas GPS: respetar autorizaciones vigentes y evitar duplicados entre múltiples pantallas CENCO
      if (isGpsGeoAlert && movilesStrPre) {
        const nowCheckMs = Date.now();
        if (hasActiveCloudGeofenceAuth(movilesStrPre, nowCheckMs)) {
          return { ok: true, action: action, folioId: folioId, skipped: true, reason: "MOVIL_AUTORIZADO" };
        }
        const normMovKey = movilesStrPre.replace(/[^A-Z0-9]/gi, "").toUpperCase();
        const gpsCache = CacheService.getScriptCache();
        const lockKey = "GPS_GEO_CD_" + normMovKey;
        if (gpsCache.get(lockKey)) {
          return { ok: true, action: action, folioId: folioId, skipped: true, reason: "COOLDOWN_ACTIVO" };
        }
        gpsCache.put(lockKey, folioId, 2700); // 45 minutos anti-saturación en servidor
      }

      const urlsFotos = [];
      if (Array.isArray(payload.imagenesBase64)) {
        payload.imagenesBase64.forEach((b64, idx) => {
          if (b64 && String(b64).indexOf("data:") === 0) {
            urlsFotos.push(guardarFotoEnDrive(b64, `${folioId}_Img${idx + 1}.jpg`));
          } else if (b64 && String(b64).indexOf("http") === 0) {
            urlsFotos.push(String(b64));
          }
        });
      }
      const imgsStr = urlsFotos.length > 0 ? urlsFotos.join(" | ") : "Sin foto";
      const estadoInit = (payload.estado || "PENDIENTE_DESPACHO").toUpperCase();
      const movilesStr = String(payload.movilesAsignados || "").trim();
      const horaDesp = movilesStr ? (payload.horaDespacho || nowFormatted) : "";
      const historial = Array.isArray(payload.historial) && payload.historial.length > 0
        ? payload.historial
        : [{
            fecha: payload.fechaIngreso || nowFormatted,
            rol: payload.origen || "TELEFONISTA",
            usuario: payload.ingresadoPor || "Operador CENCO",
            accion: "Folio CAD ingresado y enviado a cola de despacho"
          }];

      shBit.appendRow([
        folioId,
        payload.fechaIngreso || nowFormatted,
        payload.origen || "LLAMADO 1410",
        estadoInit,
        (payload.prioridad || "MEDIA").toUpperCase(),
        payload.categoria || "GENERAL",
        payload.subcategoria || "",
        payload.cuadrante || "252A",
        payload.direccion || "",
        payload.referenciaCamara || "",
        payload.denunciante || "",
        payload.telefono || "",
        payload.detalle || "",
        payload.ingresadoPor || "",
        payload.despachador || "",
        movilesStr,
        horaDesp,
        "",
        estadoInit === "FINALIZADO" ? nowFormatted : "",
        payload.resolucion || "",
        imgsStr,
        obtenerTurnoCencoActivoId(ss, payload.turnoCencoId) || "",
        payload.procInspectorId || "",
        JSON.stringify(historial)
      ]);

      // Si ya viene con móvil despachado, registrar también en CENCO_Despachos
      if (movilesStr) {
        const shDesp = ss.getSheetByName(SHEETS.CENCO_DESPACHOS);
        if (shDesp) {
          movilesStr.split(",").map(m => m.trim()).filter(Boolean).forEach(mov => {
            shDesp.appendRow([
              "DSP-" + Date.now() + "-" + Math.floor(Math.random() * 100),
              horaDesp,
              folioId,
              mov,
              payload.cuadrante || "",
              payload.despachador || payload.ingresadoPor || "",
              "DESPACHADO",
              "",
              "",
              payload.detalle || "Despacho directo"
            ]);
          });
        }
      }

      // Respaldo automático en Telegram post-lock (Procedimiento CAD / Alerta GPS / Alerta LPR)
      if (estadoInit !== "DESCARTADA") {
        const tgInc = {
          titulo: (payload.origen || "PROCEDIMIENTO CENCO CAD").toUpperCase(),
          folio: folioId,
          fecha: payload.fechaIngreso || nowFormatted,
          tipo: (payload.categoria || "Procedimiento") + (payload.subcategoria ? " — " + payload.subcategoria : ""),
          cuadrante: payload.cuadrante || "-",
          lugar: payload.direccion || "-",
          gps: payload.gps || "",
          movil: movilesStr || "Pendiente despacho",
          responsable: payload.ingresadoPor || "Operador CENCO",
          detalle: payload.detalle || "-",
          urlFotoDrive: urlsFotos[0] || "",
          urlsFotosDrive: urlsFotos,
          imagenesBase64: Array.isArray(payload.imagenesBase64) ? payload.imagenesBase64 : []
        };
        postLockTasks.push(() => enviarRespaldoTelegram(tgInc));
      }

      return { ok: true, action: action, folioId: folioId, imagenes: urlsFotos };
    }

    if (action === "CENCO_AUTORIZAR_CUADRANTE") {
      const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      const movil = String(payload.movil || "").trim();
      const conductor = String(payload.conductor || "Inspector en Turno").trim();
      const cuadAsig = String(payload.cuadranteAsignado || "-").trim();
      const cuadDet = String(payload.cuadranteDetectado || "-").trim();
      const tipoAut = String(payload.tipoAutorizacion || "").trim();
      const despachador = String(payload.despachador || "Despachador CENCO").trim();
      const jefeTurno = String(payload.jefeTurno || "Jefe de Turno").trim();
      const vigenciaTexto = String(payload.vigenciaTexto || "TODO EL TURNO").trim();
      const obs = String(payload.observaciones || "").trim();
      const turnoId = obtenerTurnoCencoActivoId(ss, payload.turnoCencoId);
      const modo = String(payload.modo || (vigenciaTexto.toUpperCase().indexOf("TODO") >= 0 ? "TODO_TURNO" : "RANGO")).toUpperCase();
      const nowMsAuth = Date.now();
      const startMsAuth = Number(payload.startMs || nowMsAuth);
      const endMsAuth = modo === "TODO_TURNO"
        ? Math.max(Number(payload.endMs || 0), nowMsAuth + 12 * 60 * 60 * 1000)
        : Number(payload.endMs || (nowMsAuth + 60 * 60 * 1000));
      const authId = String(payload.authId || ("AUT-" + nowMsAuth)).trim();

      // Persistir autorización en nube (ScriptProperties) para que TODOS los equipos CENCO la respeten y no generen alertas repetidas
      if (movil) {
        const normKey = normalizeMovilKeyGs(movil);
        const existingAuths = getCloudGeofenceAuths().filter(a =>
          !(normalizeMovilKeyGs(a.movil) === normKey && !a.revocada)
        );
        existingAuths.unshift({
          id: authId,
          movil: movil,
          conductor: conductor,
          cuadranteAsignado: cuadAsig,
          cuadranteDetectado: cuadDet,
          tipoAutorizacion: tipoAut,
          despachador: despachador,
          jefeTurno: jefeTurno,
          modo: modo,
          startMs: startMsAuth,
          endMs: endMsAuth,
          vigenciaTexto: vigenciaTexto,
          observaciones: obs,
          turnoCencoId: turnoId,
          createdMs: nowMsAuth,
          revocada: false
        });
        saveCloudGeofenceAuths(existingAuths);
      }

      const detalleLines = [
        "✅ AUTORIZACIÓN / JUSTIFICACIÓN DE SALIDA DE CUADRANTE",
        "🚓 Móvil: " + movil + " (Conductor: " + conductor + ")",
        "📍 Cuadrante Asignado: " + cuadAsig + " → Ubicación Actual: " + cuadDet,
        "📌 Tipo de Autorización: " + tipoAut,
        "🎧 Despachador CENCO: " + despachador,
        "👮 Jefe de Turno: " + jefeTurno,
        "⏱️ Vigencia / Rango Horario: " + vigenciaTexto
      ];
      if (obs) detalleLines.push("📝 Observaciones: " + obs);
      const resumenTexto = detalleLines.join("\n");

      let folioId = String(payload.folioId || "").trim();
      let updatedExisting = false;

      // Buscar TODAS las alertas GPS abiertas de este móvil para justificarlas y cerrarlas como AUTORIZADO
      if (shBit && shBit.getLastRow() > 1 && movil) {
        const lastRow = shBit.getLastRow();
        const scanCount = Math.min(80, lastRow - 1);
        const startRow = lastRow - scanCount + 1;
        const rows = shBit.getRange(startRow, 1, scanCount, 24).getValues();
        const movNorm = normalizeMovilKeyGs(movil);
        for (let i = rows.length - 1; i >= 0; i--) {
          const r = rows[i];
          const rFolio = String(r[0] || "").trim();
          const rEstado = String(r[3] || "").trim().toUpperCase();
          const rMovilNorm = normalizeMovilKeyGs(r[15] || "");
          const isMatch = (folioId && rFolio === folioId) ||
            (rFolio.indexOf("CAD-GPS-") === 0 && movNorm && rMovilNorm.indexOf(movNorm) >= 0 && rEstado !== "FINALIZADO" && rEstado !== "AUTORIZADO");
          if (isMatch) {
            if (!folioId) folioId = rFolio;
            let hist = [];
            try { hist = JSON.parse(String(r[23] || "[]")); if (!Array.isArray(hist)) hist = []; } catch (ignore) { hist = []; }
            hist.push({
              fecha: nowFormatted,
              rol: "CENCO_DESPACHADOR",
              usuario: despachador,
              accion: resumenTexto
            });
            const targetRow = startRow + i;
            shBit.getRange(targetRow, 4).setValue("AUTORIZADO");
            shBit.getRange(targetRow, 15).setValue(despachador);
            shBit.getRange(targetRow, 19).setValue(nowFormatted);
            shBit.getRange(targetRow, 20).setValue(resumenTexto);
            shBit.getRange(targetRow, 24).setValue(JSON.stringify(hist));
            updatedExisting = true;
          }
        }
      }

      if (!updatedExisting && shBit) {
        folioId = folioId || ("CAD-AUT-" + String(Date.now()).slice(-5));
        const hist = [{
          fecha: nowFormatted,
          rol: "CENCO_DESPACHADOR",
          usuario: despachador,
          accion: resumenTexto
        }];
        shBit.appendRow([
          folioId,
          nowFormatted,
          "AUTORIZACIÓN CUADRANTE CENCO",
          "AUTORIZADO",
          "MEDIA",
          "Autorización Fuera de Cuadrante",
          tipoAut,
          cuadAsig,
          "Cuadrante " + cuadAsig + " → " + cuadDet,
          "",
          "Jefe de Turno: " + jefeTurno,
          "",
          resumenTexto,
          despachador,
          despachador,
          movil,
          nowFormatted,
          nowFormatted,
          nowFormatted,
          resumenTexto,
          "",
          turnoId,
          "",
          JSON.stringify(hist)
        ]);
      }

      // Enviar respuesta / autorización automáticamente a Telegram (post-lock)
      const tgAut = {
        titulo: "AUTORIZACIÓN SALIDA DE CUADRANTE",
        folio: folioId || ("CAD-AUT-" + String(Date.now()).slice(-5)),
        fecha: nowFormatted,
        tipo: tipoAut,
        cuadrante: cuadAsig + " → " + cuadDet,
        lugar: "Central CENCO 1410 Peñaflor",
        movil: movil,
        responsable: despachador + " / Jefe Turno: " + jefeTurno,
        detalle: resumenTexto,
        imagenesBase64: []
      };
      postLockTasks.push(() => enviarRespaldoTelegram(tgAut));

      return { ok: true, action: action, folioId: folioId, authId: authId };
    }

    if (action === "CENCO_REVOCAR_AUTORIZACION") {
      const authId = String(payload.authId || "").trim();
      const movil = String(payload.movil || "").trim();
      const normKey = movil.replace(/[^A-Z0-9]/gi, "").toUpperCase();
      const updated = getCloudGeofenceAuths().map(a => {
        if ((authId && a.id === authId) || (normKey && String(a.movil || "").replace(/[^A-Z0-9]/gi, "").toUpperCase() === normKey)) {
          a.revocada = true;
        }
        return a;
      });
      saveCloudGeofenceAuths(updated);
      return { ok: true, action: action, authId: authId };
    }

    if (action === "CENCO_ACTUALIZAR_INCIDENTE") {
      const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      const folioId = String(payload.folioId || "").trim();
      if (!folioId || !shBit || shBit.getLastRow() <= 1) {
        return { ok: false, error: "Folio CAD no encontrado" };
      }

      const ids = shBit.getRange(2, 1, shBit.getLastRow() - 1, 1).getValues();
      const matchedRows = [];
      for (let i = ids.length - 1; i >= 0; i--) {
        if (String(ids[i][0]).trim() === folioId) {
          matchedRows.push(i + 2);
        }
      }
      const rowIndex = matchedRows.length > 0 ? matchedRows[0] : -1;
      if (rowIndex < 0) return { ok: false, error: "Folio CAD no encontrado: " + folioId };

      const currentRow = shBit.getRange(rowIndex, 1, 1, 24).getValues()[0];
      const prevEstado = String(currentRow[3] || "").trim().toUpperCase();
      const newEstado = (payload.estado || currentRow[3] || "DESPACHADO").toUpperCase();
      const newDespachador = payload.despachador !== undefined && payload.despachador !== "" ? payload.despachador : currentRow[14];
      const newMoviles = payload.movilesAsignados !== undefined ? String(payload.movilesAsignados).trim() : String(currentRow[15] || "").trim();
      const newHoraDespacho = payload.horaDespacho || currentRow[16] || (newMoviles ? nowFormatted : "");
      const newHoraArribo = payload.horaArribo || currentRow[17] || ((newEstado === "EN_LUGAR" || newEstado === "EN_PROCEDIMIENTO") ? nowFormatted : "");
      const newHoraCierre = payload.horaCierre || currentRow[18] || ((newEstado === "FINALIZADO" || newEstado === "CANCELADO") ? nowFormatted : "");
      const newResolucion = payload.resolucion !== undefined && payload.resolucion !== "" ? payload.resolucion : currentRow[19];

      // Imágenes existentes + nuevas imágenes agregadas a la bitácora
      const existingImgsStr = String(currentRow[20] || "").trim();
      const allImgs = existingImgsStr && existingImgsStr !== "Sin foto"
        ? existingImgsStr.split(/\s*\|\s*/).filter(Boolean)
        : [];
      const newlySavedUrls = [];
      if (Array.isArray(payload.nuevasImagenesBase64)) {
        payload.nuevasImagenesBase64.forEach((b64, idx) => {
          if (b64 && String(b64).indexOf("data:") === 0) {
            const url = guardarFotoEnDrive(b64, `${folioId}_Bitacora_${Date.now()}_${idx + 1}.jpg`);
            allImgs.push(url);
            newlySavedUrls.push(url);
          }
        });
      }

      let historial = [];
      if (Array.isArray(payload.historialCompleto)) {
        historial = payload.historialCompleto;
      } else {
        try { historial = currentRow[23] ? JSON.parse(String(currentRow[23])) : []; } catch (ignore) { historial = []; }
        if (!Array.isArray(historial)) historial = [];
      }
      if (payload.eventoHistorial) {
        historial.push({
          fecha: nowFormatted,
          rol: payload.eventoHistorial.rol || "CENCO",
          usuario: payload.eventoHistorial.usuario || newDespachador || "Operador",
          accion: payload.eventoHistorial.accion || ("Actualización estado: " + newEstado)
        });
      }

      shBit.getRange(rowIndex, 4).setValue(newEstado);
      // Permitir edición de campos estipulados del procedimiento (Categoría, Subcategoría, Prioridad, Cuadrante, Dirección, Denunciante, Teléfono, Detalle)
      if (payload.prioridad !== undefined) shBit.getRange(rowIndex, 5).setValue(String(payload.prioridad).trim());
      if (payload.categoria !== undefined) shBit.getRange(rowIndex, 6).setValue(String(payload.categoria).trim());
      if (payload.subcategoria !== undefined) shBit.getRange(rowIndex, 7).setValue(String(payload.subcategoria).trim());
      if (payload.cuadrante !== undefined) shBit.getRange(rowIndex, 8).setValue(String(payload.cuadrante).trim());
      if (payload.direccion !== undefined) shBit.getRange(rowIndex, 9).setValue(String(payload.direccion).trim());
      if (payload.denunciante !== undefined) shBit.getRange(rowIndex, 11).setValue(String(payload.denunciante).trim());
      if (payload.telefono !== undefined) shBit.getRange(rowIndex, 12).setValue(String(payload.telefono).trim());
      if (payload.detalle !== undefined) shBit.getRange(rowIndex, 13).setValue(String(payload.detalle).trim());
      shBit.getRange(rowIndex, 15, 1, 7).setValues([[
        newDespachador,
        newMoviles,
        newHoraDespacho,
        newHoraArribo,
        newHoraCierre,
        newResolucion,
        allImgs.length > 0 ? allImgs.join(" | ") : "Sin foto"
      ]]);
      shBit.getRange(rowIndex, 24).setValue(JSON.stringify(historial));
      // Sincronizar también cualquier fila duplicada con el mismo folioId para que nunca reviva como abierta
      if (matchedRows.length > 1) {
        for (let mi = 1; mi < matchedRows.length; mi++) {
          const dupRow = matchedRows[mi];
          shBit.getRange(dupRow, 4).setValue(newEstado);
          if (newHoraCierre) shBit.getRange(dupRow, 19).setValue(newHoraCierre);
          if (newResolucion) shBit.getRange(dupRow, 20).setValue(newResolucion);
        }
      }

      // Confirmar escritura e invalidar caché RAM inmediatamente (ANTES de Telegram) para que ningún puesto CENCO reciba el estado antiguo
      try { SpreadsheetApp.flush(); } catch (ignoreFlush) {}
      invalidateBootstrapCache();

      // Registrar despacho si se asignaron móviles en esta acción
      if (payload.registrarDespacho && newMoviles) {
        const shDesp = ss.getSheetByName(SHEETS.CENCO_DESPACHOS);
        if (shDesp) {
          newMoviles.split(",").map(m => m.trim()).filter(Boolean).forEach(mov => {
            shDesp.appendRow([
              "DSP-" + Date.now() + "-" + Math.floor(Math.random() * 100),
              nowFormatted,
              folioId,
              mov,
              currentRow[7] || "",
              newDespachador || "",
              newEstado,
              newHoraArribo,
              newHoraCierre,
              payload.notaDespacho || newResolucion || "Despacho asignado por CENCO"
            ]);
          });
        }
      }

      // Notificación automática a Telegram cuando un procedimiento pasa a FINALIZADO o CANCELADO
      if ((newEstado === "FINALIZADO" || newEstado === "CANCELADO") && prevEstado !== newEstado) {
        try {
          const catStr = String(currentRow[5] || "Procedimiento").trim();
          const subStr = String(currentRow[6] || "").trim();
          const detalleCierre = [
            newEstado === "FINALIZADO" ? "✅ PROCEDIMIENTO CERRADO / FINALIZADO" : "🚫 PROCEDIMIENTO CANCELADO",
            "📋 Relato inicial: " + String(currentRow[12] || "-"),
            "🏁 Resolución / Resultado: " + String(newResolucion || (payload.eventoHistorial && payload.eventoHistorial.accion) || "Finalizado sin observaciones adicionales")
          ].join("\n");
          const tgFin = {
            titulo: newEstado === "FINALIZADO" ? "PROCEDIMIENTO FINALIZADO" : "PROCEDIMIENTO CANCELADO",
            folio: folioId,
            fecha: newHoraCierre || nowFormatted,
            tipo: catStr + (subStr ? " — " + subStr : ""),
            cuadrante: String(currentRow[7] || "-"),
            lugar: String(currentRow[8] || "-"),
            movil: newMoviles || "Sin móvil asignado",
            responsable: (payload.eventoHistorial && payload.eventoHistorial.usuario) || newDespachador || String(currentRow[13] || "Operador CENCO"),
            detalle: detalleCierre,
            urlFotoDrive: allImgs[0] || "",
            urlsFotosDrive: allImgs,
            imagenesBase64: Array.isArray(payload.nuevasImagenesBase64) ? payload.nuevasImagenesBase64 : []
          };
          postLockTasks.push(() => enviarRespaldoTelegram(tgFin));
        } catch (tgErr) {}
      }

      // Actualizar caché instantáneo de retorno al Portal Comercio si es alerta de Botón de Pánico
      if (folioId.indexOf("PAN-COM-") === 0) {
        try {
          const cache = CacheService.getScriptCache();
          const statusObj = {
            folioId: folioId,
            estado: newEstado,
            movilesAsignados: newMoviles || "",
            despachador: newDespachador || "",
            horaDespacho: newHoraDespacho || "",
            horaArribo: newHoraArribo || "",
            horaCierre: newHoraCierre || "",
            resultado: newResolucion || "",
            updatedAt: nowFormatted
          };
          cache.put("PANIC_STATUS_" + folioId, JSON.stringify(statusObj), 21600);
          if (newEstado !== "INGRESADO") {
            const curRaw = cache.get("COMERCIO_PANIC_ACTIVE_V1");
            if (curRaw) {
              try {
                const cur = JSON.parse(curRaw);
                if (cur && cur.folioId === folioId) cache.remove("COMERCIO_PANIC_ACTIVE_V1");
              } catch (ignoreRm) { cache.remove("COMERCIO_PANIC_ACTIVE_V1"); }
            }
          }
        } catch (cacheErr) {}
      }

      return { ok: true, action: action, folioId: folioId, estado: newEstado, imagenes: allImgs, nuevasImagenes: newlySavedUrls };
    }

    if (action === "ADMIN_SAVE_WIALON_TOKEN") {
      const cleanToken = String(payload.token || "").trim();
      const props = PropertiesService.getScriptProperties();
      if (!cleanToken) {
        props.deleteProperty("WIALON_TOKEN");
        CacheService.getScriptCache().remove("GPS_WIALON_LIVE_V1");
        return { ok: true, action: action, configured: false, message: "Token GPS eliminado" };
      }
      props.setProperty("WIALON_TOKEN", cleanToken);
      CacheService.getScriptCache().remove("GPS_WIALON_LIVE_V1");
      const testRes = apiGetGpsLive(true);
      return {
        ok: Boolean(testRes.ok),
        action: action,
        configured: Boolean(testRes.ok),
        unitsCount: (testRes.units || []).length,
        error: testRes.error || ""
      };
    }

    if (action === "CENCO_CREAR_ALERTA_CCTV") {
      const shCctv = ss.getSheetByName(SHEETS.CENCO_CCTV_ALERTAS);
      const alertaId = payload.alertaId || ("CCTV-" + String(Date.now()).slice(-6));
      const urlsFotos = [];
      if (Array.isArray(payload.imagenesBase64)) {
        payload.imagenesBase64.forEach((b64, idx) => {
          if (b64 && String(b64).indexOf("data:") === 0) {
            urlsFotos.push(guardarFotoEnDrive(b64, `${alertaId}_Cam_${idx + 1}.jpg`));
          }
        });
      }
      const imgsStr = urlsFotos.length > 0 ? urlsFotos.join(" | ") : "Sin foto";

      shCctv.appendRow([
        alertaId,
        payload.fecha || nowFormatted,
        payload.camaraId || "",
        payload.camaraNombre || "",
        payload.cuadrante || "252A",
        payload.categoria || "AVISTAMIENTO CCTV",
        (payload.prioridad || "ALTA").toUpperCase(),
        payload.descripcion || "",
        payload.operadorCctv || "",
        imgsStr,
        "ENVIADA_A_DESPACHADOR",
        payload.movilSugerido || "",
        payload.folioVinculado || "",
        ""
      ]);

      // Si CCTV pidió crear también folio CAD inmediato para el Despachador
      let folioCreado = payload.folioVinculado || "";
      if (payload.crearFolioInmediato) {
        const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
        folioCreado = "CAD-CCTV-" + String(Date.now()).slice(-5);
        const hist = [{
          fecha: payload.fecha || nowFormatted,
          rol: "CCTV",
          usuario: payload.operadorCctv || "Operador CCTV",
          accion: "Alerta visual desde cámara " + (payload.camaraId || "") + " enviada a Despachador"
        }];
        shBit.appendRow([
          folioCreado,
          payload.fecha || nowFormatted,
          "CCTV",
          "PENDIENTE_DESPACHO",
          (payload.prioridad || "ALTA").toUpperCase(),
          payload.categoria || "AVISTAMIENTO CCTV",
          "Cámara " + (payload.camaraId || ""),
          payload.cuadrante || "252A",
          payload.camaraNombre || "",
          (payload.camaraId || "") + " - " + (payload.camaraNombre || ""),
          "Operador CCTV",
          "",
          payload.descripcion || "",
          "CCTV: " + (payload.operadorCctv || ""),
          "",
          "",
          "",
          "",
          "",
          "",
          imgsStr,
          obtenerTurnoCencoActivoId(ss, payload.turnoCencoId) || "",
          alertaId,
          JSON.stringify(hist)
        ]);
        // Actualizar folio vinculado en última fila de CCTV
        shCctv.getRange(shCctv.getLastRow(), 13).setValue(folioCreado);
      }

      // Respaldo automático en Telegram post-lock para alertas CCTV (con capturas reales + acceso Drive)
      const tgCctv = {
        titulo: "ALERTA CCTV — " + String(payload.camaraId || "CÁMARA"),
        folio: folioCreado || alertaId,
        fecha: payload.fecha || nowFormatted,
        tipo: (payload.categoria || "AVISTAMIENTO CCTV") + (payload.camaraId ? " — Cámara " + payload.camaraId : ""),
        cuadrante: payload.cuadrante || "252A",
        lugar: payload.camaraNombre || payload.camaraId || "-",
        gps: payload.gps || "",
        movil: payload.movilSugerido || "Pendiente despacho",
        responsable: payload.operadorCctv || "Operador CCTV",
        detalle: payload.descripcion || "-",
        urlFotoDrive: urlsFotos[0] || "",
        urlsFotosDrive: urlsFotos,
        imagenesBase64: Array.isArray(payload.imagenesBase64) ? payload.imagenesBase64 : []
      };
      postLockTasks.push(() => enviarRespaldoTelegram(tgCctv));

      return { ok: true, action: action, alertaId: alertaId, folioVinculado: folioCreado, imagenes: urlsFotos };
    }

    if (action === "CENCO_ATENDER_ALERTA_CCTV") {
      const shCctv = ss.getSheetByName(SHEETS.CENCO_CCTV_ALERTAS);
      const alertaId = String(payload.alertaId || "").trim();
      if (shCctv && alertaId && shCctv.getLastRow() > 1) {
        const ids = shCctv.getRange(2, 1, shCctv.getLastRow() - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0]).trim() === alertaId) {
            shCctv.getRange(i + 2, 11, 1, 4).setValues([[
              (payload.estado || "DESPACHADO").toUpperCase(),
              payload.movilSugerido || "",
              payload.folioVinculado || "",
              payload.atendidoPor || "Despachador"
            ]]);
            return { ok: true, action: action, alertaId: alertaId };
          }
        }
      }
      return { ok: true, action: action, alertaId: alertaId };
    }

    if (action === "CENCO_GUARDAR_CAMARA") {
      const shCam = ss.getSheetByName(SHEETS.CENCO_CAMARAS);
      const id = String(payload.id || ("CAM-" + Date.now())).trim();
      let foundRow = -1;
      if (shCam.getLastRow() > 1) {
        const ids = shCam.getRange(2, 1, shCam.getLastRow() - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0]).trim().toUpperCase() === id.toUpperCase()) {
            foundRow = i + 2;
            break;
          }
        }
      }
      const rowVals = [
        id,
        payload.nombre || "",
        (payload.cuadrante || "252A").toUpperCase(),
        payload.sector || "",
        payload.tipo || "PTZ 360°",
        (payload.estado || "OPERATIVA").toUpperCase(),
        payload.gps || "",
        payload.observaciones || ""
      ];
      if (foundRow > 0) {
        shCam.getRange(foundRow, 1, 1, 8).setValues([rowVals]);
      } else {
        shCam.appendRow(rowVals);
      }
      return { ok: true, action: action, id: id };
    }

    if (action === "CALLCENTER_SAVE_SERVICE") {
      let shCS = ss.getSheetByName(SHEETS.CALLCENTER_SERVICIOS);
      if (!shCS) {
        inicializarHojas();
        shCS = ss.getSheetByName(SHEETS.CALLCENTER_SERVICIOS);
      }
      const id = String(payload.id || ("SRV-" + Date.now())).trim();
      let foundRow = -1;
      if (shCS.getLastRow() > 1) {
        const ids = shCS.getRange(2, 1, shCS.getLastRow() - 1, 1).getValues();
        for (let i = 0; i < ids.length; i++) {
          if (String(ids[i][0] || "").trim().toUpperCase() === id.toUpperCase()) {
            foundRow = i + 2;
            break;
          }
        }
      }
      const rowVals = [
        id,
        payload.fechaCreacion || Utilities.formatDate(new Date(), "America/Santiago", "dd/MM/yyyy HH:mm"),
        String(payload.fechaProgramada || "").trim(),
        String(payload.horaProgramada || "").trim(),
        String(payload.tipoRequerimiento || "Patrullaje").trim(),
        String(payload.direccion || "").trim(),
        String(payload.cuadrante || "").trim(),
        String(payload.funcionario || "").trim(),
        String(payload.telefono || "").trim(),
        String(payload.descripcion || "").trim(),
        String(payload.estado || "AGENDADO").trim().toUpperCase(),
        String(payload.agendadoPor || "Call Center 1410").trim(),
        String(payload.folioDespacho || "").trim()
      ];
      if (foundRow > 0) {
        const rng = shCS.getRange(foundRow, 1, 1, 13);
        rng.setNumberFormat("@");
        rng.setValues([rowVals]);
      } else {
        const nextRow = shCS.getLastRow() + 1;
        const rng = shCS.getRange(nextRow, 1, 1, 13);
        rng.setNumberFormat("@");
        rng.setValues([rowVals]);
      }
      return { ok: true, action: action, id: id };
    }

    if (action === "CALLCENTER_DELETE_SERVICE") {
      const shCS = ss.getSheetByName(SHEETS.CALLCENTER_SERVICIOS);
      const id = String(payload.id || "").trim().toUpperCase();
      if (id && shCS && shCS.getLastRow() > 1) {
        const ids = shCS.getRange(2, 1, shCS.getLastRow() - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0] || "").trim().toUpperCase() === id) {
            shCS.deleteRow(i + 2);
            break;
          }
        }
      }
      return { ok: true, action: action, id: id };
    }

    if (action === "CENCO_ELIMINAR_CAMARA") {
      const shCam = ss.getSheetByName(SHEETS.CENCO_CAMARAS);
      const id = String(payload.id || "").trim().toUpperCase();
      if (id && shCam && shCam.getLastRow() > 1) {
        const ids = shCam.getRange(2, 1, shCam.getLastRow() - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0] || "").trim().toUpperCase() === id) {
            shCam.deleteRow(i + 2);
            break;
          }
        }
      }
      return { ok: true, action: action, id: id };
    }

    // ========================================================================
    // PORTAL COMERCIO — BOTÓN DE PÁNICO VIRTUAL (v116)
    // ========================================================================
    if (action === "COMERCIO_SAVE_LOCAL") {
      let shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
      if (!shCL) {
        inicializarHojas();
        shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
      }
      const id = String(payload.id || ("COM-" + String(Date.now()).slice(-6))).trim();
      const nombreLocal = String(payload.nombreLocal || "").trim();
      const dueno = String(payload.dueno || "").trim();
      const rut = String(payload.rut || "").trim();
      const rawTel = String(payload.telefono || "").trim();
      const telNorm = normalizePhoneGs(rawTel);
      if (!nombreLocal || !dueno || !telNorm || telNorm.length < 8) {
        return { ok: false, error: "Faltan datos obligatorios: Nombre del Local, Dueño y Teléfono válido (mínimo 8 dígitos)." };
      }
      // Normalizar teléfono sin espacios para evitar que Google Sheets lo interprete como fórmula (#ERROR!)
      const telefono = (telNorm.length === 9 && telNorm.charAt(0) === "9")
        ? ("+56" + telNorm)
        : rawTel.replace(/\s+/g, "");
      const direccion = String(payload.direccion || "").trim();
      const cuadrante = String(payload.cuadrante || "252A").trim() || "252A";
      const lat = String(payload.lat || "").trim() || "-33.606300";
      const lng = String(payload.lng || "").trim() || "-70.876800";
      const wazeUrl = (lat && lng)
        ? ("https://waze.com/ul?ll=" + encodeURIComponent(lat + "," + lng) + "&navigate=yes")
        : String(payload.wazeUrl || "").trim();

      let fotoUrl = String(payload.fotoLocal || "").trim();
      if (payload.fotoLocalBase64 && String(payload.fotoLocalBase64).indexOf("data:") === 0) {
        const uploaded = guardarFotoEnDrive(payload.fotoLocalBase64, id + "_Local_" + Date.now() + ".jpg");
        if (uploaded && String(uploaded).indexOf("http") === 0) {
          fotoUrl = uploaded;
        }
      }
      if (!fotoUrl || fotoUrl.indexOf("Error al guardar foto") === 0) fotoUrl = "Sin foto";

      const isSelfReg = Boolean(payload.selfRegister);
      const estado = isSelfReg ? "PENDIENTE" : (String(payload.estado || "AUTORIZADO").trim().toUpperCase());
      const permsObj = payload.permisos && typeof payload.permisos === "object"
        ? {
            robo: payload.permisos.robo !== false,
            ambulancia: payload.permisos.ambulancia !== false,
            sospechoso: payload.permisos.sospechoso !== false
          }
        : { robo: true, ambulancia: true, sospechoso: true };
      const obs = String(payload.observaciones || "").trim();
      const autorizadoPor = isSelfReg ? "Pendiente Admin" : String(payload.autorizadoPor || "Administrador").trim();
      const camara = String(payload.camara || "PENAFLOR").trim().toUpperCase() === "MALLOCO" ? "MALLOCO" : "PENAFLOR";

      // Asegurar encabezado col. 17 "Cámara de Comercio" si aún no existe
      try {
        if (shCL.getLastColumn() < 17 || !String(shCL.getRange(1, 17).getValue() || "").trim()) {
          shCL.getRange(1, 17).setValue("Cámara de Comercio");
        }
      } catch (ignoreCamHdr) {}

      let foundRow = -1;
      if (shCL.getLastRow() > 1) {
        const rows = shCL.getRange(2, 1, shCL.getLastRow() - 1, 6).getDisplayValues();
        for (let i = 0; i < rows.length; i++) {
          const rowId = String(rows[i][0] || "").trim().toUpperCase();
          if (rowId === id.toUpperCase()) {
            foundRow = i + 2;
            break;
          }
          if (telNorm && normalizePhoneGs(rows[i][5]) === telNorm) {
            const existingName = String(rows[i][2] || "otro local").trim();
            return {
              ok: false,
              error: isSelfReg
                ? "Este número de teléfono ya está registrado (" + existingName + "). Contacta al Administrador."
                : "El teléfono " + telefono + " ya está registrado en '" + existingName + "' (" + rowId + "). Edita ese local o usa otro número."
            };
          }
        }
      }

      const rowVals = [
        id,
        payload.fechaRegistro || nowFormatted,
        nombreLocal,
        dueno,
        rut,
        telefono,
        direccion,
        cuadrante,
        lat,
        lng,
        wazeUrl,
        fotoUrl,
        estado,
        JSON.stringify(permsObj),
        obs,
        autorizadoPor,
        camara
      ];

      if (foundRow > 0) {
        const rng = shCL.getRange(foundRow, 1, 1, 17);
        rng.setNumberFormat("@");
        rng.setValues([rowVals]);
      } else {
        const nextRow = shCL.getLastRow() + 1;
        const rng = shCL.getRange(nextRow, 1, 1, 17);
        rng.setNumberFormat("@");
        rng.setValues([rowVals]);
      }
      try { SpreadsheetApp.flush(); } catch (ignoreFl) {}
      invalidateBootstrapCache();
      return { ok: true, action: action, id: id, telefono: telefono, lat: lat, lng: lng, fotoLocal: fotoUrl, wazeUrl: wazeUrl, estado: estado, camara: camara };
    }

    if (action === "COMERCIO_TOGGLE_ESTADO") {
      const shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
      const id = String(payload.id || "").trim().toUpperCase();
      if (!id || !shCL || shCL.getLastRow() <= 1) return { ok: false, error: "Local no encontrado" };
      const ids = shCL.getRange(2, 1, shCL.getLastRow() - 1, 1).getDisplayValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0] || "").trim().toUpperCase() === id) {
          const rowIdx = i + 2;
          if (payload.estado) shCL.getRange(rowIdx, 13).setValue(String(payload.estado).trim().toUpperCase());
          if (payload.permisos && typeof payload.permisos === "object") {
            shCL.getRange(rowIdx, 14).setValue(JSON.stringify({
              robo: payload.permisos.robo !== false,
              ambulancia: payload.permisos.ambulancia !== false,
              sospechoso: payload.permisos.sospechoso !== false
            }));
          }
          if (payload.autorizadoPor) shCL.getRange(rowIdx, 16).setValue(String(payload.autorizadoPor).trim());
          try { SpreadsheetApp.flush(); } catch (ignoreFl) {}
          invalidateBootstrapCache();
          return { ok: true, action: action, id: id };
        }
      }
      return { ok: false, error: "Local no encontrado" };
    }

    if (action === "COMERCIO_DELETE_LOCAL") {
      const shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
      const id = String(payload.id || "").trim().toUpperCase();
      if (id && shCL && shCL.getLastRow() > 1) {
        const ids = shCL.getRange(2, 1, shCL.getLastRow() - 1, 1).getDisplayValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0] || "").trim().toUpperCase() === id) {
            shCL.deleteRow(i + 2);
            break;
          }
        }
      }
      try { SpreadsheetApp.flush(); } catch (ignoreFl) {}
      invalidateBootstrapCache();
      return { ok: true, action: action, id: id };
    }

    if (action === "COMERCIO_DISPARAR_PANICO") {
      let shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
      let shCA = ss.getSheetByName(SHEETS.COMERCIO_ALERTAS);
      let shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      if (!shCL || !shCA || !shBit) {
        inicializarHojas();
        shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
        shCA = ss.getSheetByName(SHEETS.COMERCIO_ALERTAS);
        shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
      }

      // Buscar ficha oficial del local (por ID o teléfono normalizado)
      const targetId = String(payload.localId || "").trim().toUpperCase();
      const targetTelNorm = normalizePhoneGs(payload.telefono || "");
      let local = null;
      if (shCL && shCL.getLastRow() > 1) {
        const numColsPanic = Math.min(17, Math.max(16, shCL.getLastColumn()));
        const rows = shCL.getRange(2, 1, shCL.getLastRow() - 1, numColsPanic).getDisplayValues();
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const matchId = targetId && String(r[0] || "").trim().toUpperCase() === targetId;
          const matchTel = targetTelNorm && normalizePhoneGs(r[5]) === targetTelNorm;
          if (matchId || matchTel) {
            let perms = { robo: true, ambulancia: true, sospechoso: true };
            try { if (r[13]) perms = Object.assign(perms, JSON.parse(String(r[13]))); } catch (ignoreP) {}
            const camStr = (r.length > 16 ? String(r[16] || "") : "").trim().toUpperCase();
            local = {
              id: String(r[0]).trim(),
              nombreLocal: String(r[2]).trim(),
              dueno: String(r[3]).trim(),
              rut: String(r[4]).trim(),
              telefono: String(r[5]).trim(),
              direccion: String(r[6]).trim(),
              cuadrante: String(r[7]).trim() || "252A",
              lat: String(r[8]).trim(),
              lng: String(r[9]).trim(),
              wazeUrl: String(r[10]).trim() || (r[8] && r[9] ? ("https://waze.com/ul?ll=" + encodeURIComponent(String(r[8]).trim() + "," + String(r[9]).trim()) + "&navigate=yes") : ""),
              fotoLocal: String(r[11]).trim(),
              estado: String(r[12]).trim().toUpperCase(),
              permisos: perms,
              camara: camStr === "MALLOCO" ? "MALLOCO" : "PENAFLOR"
            };
            break;
          }
        }
      }

      if (!local) return { ok: false, error: "Local comercial no registrado en el sistema." };
      if (local.estado !== "AUTORIZADO") {
        return { ok: false, error: "Acceso no autorizado o deshabilitado por Administración (" + local.estado + ")." };
      }

      const tipoRaw = String(payload.tipoEmergencia || "ROBO").trim().toUpperCase();
      if (tipoRaw === "ROBO" && local.permisos.robo === false) return { ok: false, error: "Botón de Robo deshabilitado por Administración." };
      if (tipoRaw === "AMBULANCIA" && local.permisos.ambulancia === false) return { ok: false, error: "Botón de Ambulancia deshabilitado por Administración." };
      if (tipoRaw === "SOSPECHOSO" && local.permisos.sospechoso === false) return { ok: false, error: "Botón de Sospechoso/Mechero deshabilitado por Administración." };

      const tipoMeta = {
        ROBO: { label: "ROBO EN EL LUGAR", cat: "ROBO EN LOCAL COMERCIAL", sub: "Botón de Pánico — Robo en curso", prio: "P1 - CRÍTICA" },
        AMBULANCIA: { label: "SOLICITUD DE AMBULANCIA", cat: "EMERGENCIA MÉDICA / AMBULANCIA", sub: "Botón de Pánico — Solicitud Ambulancia", prio: "P1 - CRÍTICA" },
        SOSPECHOSO: { label: "SOSPECHOSO MERODEANDO / MECHERO", cat: "SOSPECHOSO / MECHERO EN LOCAL", sub: "Botón de Pánico — Merodeo / Mechero", prio: "P2 - ALTA" }
      }[tipoRaw] || { label: tipoRaw, cat: "ALERTA PÁNICO COMERCIO", sub: tipoRaw, prio: "P1 - CRÍTICA" };

      const folioId = "PAN-COM-" + String(Date.now()).slice(-5);
      const gpsStr = (local.lat && local.lng) ? (local.lat + ", " + local.lng) : "";
      const notaExtra = String(payload.nota || "").trim();
      const detalleCompleto = [
        "🚨 ALERTA BOTÓN DE PÁNICO COMERCIO — " + tipoMeta.label,
        "🏪 Local: " + local.nombreLocal,
        "👤 Dueño: " + local.dueno + " | RUT: " + local.rut,
        "📞 Teléfono: " + local.telefono,
        "📍 Dirección: " + local.direccion + " (Cuadrante " + local.cuadrante + ")",
        gpsStr ? ("🗺️ GPS Ficha: " + gpsStr) : "",
        local.wazeUrl ? ("🚗 Waze: " + local.wazeUrl) : "",
        notaExtra ? ("📝 Nota comerciante: " + notaExtra) : ""
      ].filter(Boolean).join("\n");

      // 1) Guardar en Comercio_Alertas_Panico
      shCA.appendRow([
        folioId,
        nowFormatted,
        local.id,
        local.nombreLocal,
        local.dueno,
        local.rut,
        local.telefono,
        tipoMeta.label,
        local.cuadrante,
        local.direccion,
        gpsStr,
        local.wazeUrl,
        folioId
      ]);

      // 2) Inyectar directamente en CENCO_Bitacora_CAD con prioridad máxima
      const histInit = [{
        fecha: nowFormatted,
        rol: "COMERCIO_PANICO",
        usuario: local.nombreLocal + " (" + local.dueno + ")",
        accion: "🚨 Activó BOTÓN DE PÁNICO: " + tipoMeta.label + (notaExtra ? (" — " + notaExtra) : "")
      }];
      shBit.appendRow([
        folioId,
        nowFormatted,
        "BOTÓN PÁNICO COMERCIO",
        "INGRESADO",
        tipoMeta.prio,
        tipoMeta.cat,
        tipoMeta.sub,
        local.cuadrante,
        local.direccion,
        gpsStr,
        local.nombreLocal + " — " + local.dueno + " (RUT " + local.rut + ")",
        local.telefono,
        detalleCompleto,
        local.nombreLocal,
        "",
        "",
        "",
        "",
        "",
        "",
        (local.fotoLocal && local.fotoLocal !== "Sin foto") ? local.fotoLocal : "Sin foto",
        "",
        local.id,
        JSON.stringify(histInit)
      ]);

      try { SpreadsheetApp.flush(); } catch (ignoreFl) {}
      invalidateBootstrapCache();

      // Guardar inmediatamente en caché RAM de Apps Script para alerta ultra-rápida (2-4s) en CENCO y retorno de estado al local
      try {
        const cache = CacheService.getScriptCache();
        const fastPanicObj = {
          folioId: folioId,
          fechaIngreso: nowFormatted,
          origen: "BOTÓN PÁNICO COMERCIO",
          estado: "INGRESADO",
          prioridad: tipoMeta.prio,
          categoria: tipoMeta.cat,
          subcategoria: tipoMeta.sub,
          cuadrante: local.cuadrante,
          direccion: local.direccion,
          gps: gpsStr,
          wazeUrl: local.wazeUrl,
          denunciante: local.nombreLocal + " — " + local.dueno + " (RUT " + local.rut + ")",
          telefono: local.telefono,
          detalle: detalleCompleto,
          ingresadoPor: local.nombreLocal,
          imagenes: (local.fotoLocal && local.fotoLocal !== "Sin foto") ? [local.fotoLocal] : [],
          historial: histInit,
          localId: local.id
        };
        cache.put("COMERCIO_PANIC_ACTIVE_V1", JSON.stringify(fastPanicObj), 600);
        cache.put("PANIC_STATUS_" + folioId, JSON.stringify({
          folioId: folioId,
          estado: "INGRESADO",
          movilesAsignados: "",
          despachador: "",
          horaDespacho: "",
          horaArribo: "",
          horaCierre: "",
          resultado: "",
          updatedAt: nowFormatted
        }), 21600);
      } catch (cacheErr) {}

      // 3) Respaldo en Telegram principal (sin interrumpir flujo actual) + Bot exclusivo de la Cámara de Comercio (SOLO pánico)
      const camaraLabel = local.camara === "MALLOCO" ? "CÁMARA DE COMERCIO DE MALLOCO" : "CÁMARA DE COMERCIO PEÑAFLOR";
      const panicTgPayload = {
        titulo: "🚨 BOTÓN DE PÁNICO — " + camaraLabel + " — " + tipoMeta.label,
        folio: folioId,
        fecha: nowFormatted,
        tipo: tipoMeta.cat + " — " + local.nombreLocal,
        cuadrante: local.cuadrante,
        lugar: local.direccion,
        gps: gpsStr,
        movil: "DESPACHO INMEDIATO REQUERIDO",
        responsable: local.dueno + " (RUT " + local.rut + " | Tel: " + local.telefono + ")",
        detalle: detalleCompleto,
        urlFotoDrive: (local.fotoLocal && local.fotoLocal !== "Sin foto") ? local.fotoLocal : "",
        urlsFotosDrive: (local.fotoLocal && local.fotoLocal !== "Sin foto") ? [local.fotoLocal] : []
      };
      postLockTasks.push(() => {
        try { enviarRespaldoTelegram(panicTgPayload); } catch (tgErr) {}
        try { enviarAlertaPanicoCamaraTelegram(local.camara, panicTgPayload, false); } catch (tgCamErr) {}
      });

      return {
        ok: true,
        action: action,
        folioId: folioId,
        fecha: nowFormatted,
        tipoEmergencia: tipoMeta.label,
        cuadrante: local.cuadrante,
        wazeUrl: local.wazeUrl
      };
    }

    // ========================================================================
    // INTELIGENCIA OPERATIVA (MECHEROS, VEHÍCULOS ROBADOS, SITUACIÓN CALLE, MAPA CALOR)
    // ========================================================================
    if (action === "INTEL_SAVE_MECHERO" || action === "INTEL_UPDATE_MECHERO") {
      const sh = ss.getSheetByName(SHEETS.INTEL_MECHEROS);
      const id = String(payload.id || ("MECH-" + String(Date.now()).slice(-6))).trim();
      const existingRow = findRowValuesById(sh, id, 11);
      const existingFoto = existingRow ? String(existingRow[9] || "").trim() : "";
      let fotoUrl = "Sin foto";
      if (payload.eliminarFoto === true) {
        fotoUrl = "Sin foto";
      } else if (payload.fotoBase64 && String(payload.fotoBase64).indexOf("data:") === 0) {
        fotoUrl = guardarFotoEnDrive(payload.fotoBase64, id + "_Mechero.jpg");
      } else if (payload.foto && String(payload.foto).trim() && String(payload.foto).trim() !== "Sin foto") {
        fotoUrl = String(payload.foto).trim();
      } else if (existingFoto && existingFoto !== "Sin foto" && payload.foto !== "Sin foto") {
        fotoUrl = existingFoto;
      }
      const fechaFinal = payload.fecha || (existingRow && existingRow[1]) || nowFormatted;
      const regPorFinal = payload.registradoPor || (existingRow && existingRow[10]) || "";
      const rowVals = [
        id, fechaFinal, payload.alias || "", (payload.cuadrante || "252A").toUpperCase(),
        payload.sector || "", payload.senas || "", (payload.riesgo || "ALTO").toUpperCase(),
        (payload.estado || "ACTIVO").toUpperCase(), payload.observaciones || "", fotoUrl, regPorFinal
      ];
      upsertRowById(sh, id, rowVals);
      return { ok: true, action: action, id: id, updated: Boolean(existingRow), foto: fotoUrl };
    }

    if (action === "INTEL_DELETE_MECHERO") {
      deleteRowById(ss.getSheetByName(SHEETS.INTEL_MECHEROS), payload.id);
      return { ok: true, action: action, id: payload.id };
    }

    if (action === "INTEL_SAVE_ROBADO" || action === "INTEL_UPDATE_ROBADO") {
      const sh = ss.getSheetByName(SHEETS.INTEL_ROBADOS);
      const id = String(payload.id || ("ROB-" + String(Date.now()).slice(-6))).trim();
      const existingRow = findRowValuesById(sh, id, 11);
      const existingFoto = existingRow ? String(existingRow[9] || "").trim() : "";
      const patenteClean = String(payload.patente || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
      let fotoUrl = "Sin foto";
      if (payload.eliminarFoto === true) {
        fotoUrl = "Sin foto";
      } else if (payload.fotoBase64 && String(payload.fotoBase64).indexOf("data:") === 0) {
        fotoUrl = guardarFotoEnDrive(payload.fotoBase64, id + "_" + (patenteClean || "Veh") + ".jpg");
      } else if (payload.foto && String(payload.foto).trim() && String(payload.foto).trim() !== "Sin foto") {
        fotoUrl = String(payload.foto).trim();
      } else if (existingFoto && existingFoto !== "Sin foto" && payload.foto !== "Sin foto") {
        fotoUrl = existingFoto;
      }
      const fechaFinal = payload.fecha || (existingRow && existingRow[1]) || nowFormatted;
      const regPorFinal = payload.registradoPor || (existingRow && existingRow[10]) || "";
      const rowVals = [
        id, fechaFinal, patenteClean, payload.marcaModelo || "", payload.color || "",
        payload.tipoEncargo || "ROBO VEHÍCULO", (payload.cuadrante || "252A").toUpperCase(),
        (payload.estado || "ENCARGO VIGENTE").toUpperCase(), payload.observaciones || "", fotoUrl, regPorFinal
      ];
      upsertRowById(sh, id, rowVals);
      return { ok: true, action: action, id: id, patente: patenteClean, updated: Boolean(existingRow), foto: fotoUrl };
    }

    if (action === "INTEL_DELETE_ROBADO") {
      deleteRowById(ss.getSheetByName(SHEETS.INTEL_ROBADOS), payload.id);
      return { ok: true, action: action, id: payload.id };
    }

    if (action === "INTEL_SAVE_CALLE") {
      const sh = ss.getSheetByName(SHEETS.INTEL_CALLE);
      const id = String(payload.id || ("CALLE-" + String(Date.now()).slice(-6))).trim();
      const fotoUrl = (payload.fotoBase64 && String(payload.fotoBase64).indexOf("data:") === 0)
        ? guardarFotoEnDrive(payload.fotoBase64, id + "_Calle.jpg")
        : (payload.foto || "Sin foto");
      const rowVals = [
        id, payload.fecha || nowFormatted, payload.nombre || "", payload.rutEdad || "",
        (payload.cuadrante || "252A").toUpperCase(), payload.ubicacion || "", payload.gps || "",
        payload.perfil || "", payload.estado || "EN SEGUIMIENTO", payload.observaciones || "", fotoUrl, payload.registradoPor || ""
      ];
      upsertRowById(sh, id, rowVals);
      return { ok: true, action: action, id: id, foto: fotoUrl };
    }

    if (action === "INTEL_DELETE_CALLE") {
      deleteRowById(ss.getSheetByName(SHEETS.INTEL_CALLE), payload.id);
      return { ok: true, action: action, id: payload.id };
    }

    if (action === "INTEL_SAVE_PUNTO_CALOR") {
      const sh = ss.getSheetByName(SHEETS.INTEL_CALOR);
      const id = String(payload.id || ("HEAT-" + String(Date.now()).slice(-6))).trim();
      const fotoUrl = (payload.fotoBase64 && String(payload.fotoBase64).indexOf("data:") === 0)
        ? guardarFotoEnDrive(payload.fotoBase64, id + "_PuntoCalor.jpg")
        : (payload.foto || "Sin foto");
      const rowVals = [
        id, payload.fecha || nowFormatted, (payload.tipo || "INCIVILIDAD").toUpperCase(),
        (payload.cuadrante || "252A").toUpperCase(), payload.direccion || "", payload.gps || "",
        (payload.estado || "ACTIVO").toUpperCase(), payload.descripcion || "", fotoUrl, payload.registradoPor || ""
      ];
      upsertRowById(sh, id, rowVals);
      return { ok: true, action: action, id: id, foto: fotoUrl };
    }

    if (action === "INTEL_DELETE_PUNTO_CALOR") {
      deleteRowById(ss.getSheetByName(SHEETS.INTEL_CALOR), payload.id);
      return { ok: true, action: action, id: payload.id };
    }

    // ========================================================================
    // CONFIGURACIÓN Y DETECCIÓN AUTOMÁTICA DE BOT TELEGRAM (RESPALDO REPORTES)
    // ========================================================================
    if (action === "ADMIN_DETECT_TELEGRAM_CHAT") {
      const token = String(payload.token || PropertiesService.getScriptProperties().getProperty("TELEGRAM_BOT_TOKEN") || "").trim();
      if (!token) return { ok: false, error: "Ingrese primero el Token del Bot de @BotFather" };
      const resp = UrlFetchApp.fetch("https://api.telegram.org/bot" + encodeURIComponent(token) + "/getUpdates", { method: "get", muteHttpExceptions: true });
      const data = JSON.parse(resp.getContentText() || "{}");
      if (!data.ok) return { ok: false, error: data.description || "Token Telegram inválido" };
      const chatsMap = {};
      (data.result || []).forEach(u => {
        const msg = u.message || u.channel_post || u.my_chat_member || {};
        const ch = msg.chat;
        if (ch && ch.id) {
          chatsMap[String(ch.id)] = {
            chatId: String(ch.id),
            title: ch.title || [ch.first_name, ch.last_name].filter(Boolean).join(" ") || ch.username || String(ch.id),
            type: ch.type || "chat"
          };
        }
      });
      const chats = Object.keys(chatsMap).map(k => chatsMap[k]);
      return { ok: true, action: action, chats: chats };
    }

    if (action === "ADMIN_SAVE_TELEGRAM_CONFIG") {
      const token = String(payload.token || "").trim();
      const chatId = String(payload.chatId || "").trim();
      const props = PropertiesService.getScriptProperties();
      if (!token || !chatId) {
        return { ok: false, error: "Debe ingresar tanto el Token del Bot como el Chat ID" };
      }
      props.setProperty("TELEGRAM_BOT_TOKEN", token);
      props.setProperty("TELEGRAM_CHAT_ID", chatId);
      const testRes = enviarRespaldoTelegram({
        titulo: "PRUEBA DE CONEXIÓN EXITOSA",
        folio: "TEST-TG-1410",
        fecha: nowFormatted,
        tipo: "Vinculación Bot de Respaldo Operativo",
        cuadrante: "TODA LA COMUNA",
        lugar: "Central CENCO CAD — Peña Seguro 1410",
        movil: "CENTRAL 1410",
        responsable: payload.usuario || "Administrador",
        detalle: "✅ El respaldo automático en Telegram quedó activo. Cada procedimiento, tarea diaria y alerta enviará fecha, hora, lugar e imágenes a este chat.",
        imagenesBase64: []
      }, true);
      return { ok: Boolean(testRes && testRes.ok), action: action, configured: Boolean(testRes && testRes.ok), error: (testRes && testRes.error) || "" };
    }

    if (action === "ADMIN_SAVE_PANIC_TELEGRAM_CONFIG") {
      const camara = String(payload.camara || "PENAFLOR").trim().toUpperCase() === "MALLOCO" ? "MALLOCO" : "PENAFLOR";
      const token = String(payload.token || "").trim();
      const chatId = String(payload.chatId || "").trim();
      const props = PropertiesService.getScriptProperties();
      if (!token || !chatId) {
        return { ok: false, error: "Debe ingresar tanto el Token del Bot como el Chat ID" };
      }
      if (camara === "MALLOCO") {
        props.setProperty("TELEGRAM_PANICO_MALLOCO_TOKEN", token);
        props.setProperty("TELEGRAM_PANICO_MALLOCO_CHAT_ID", chatId);
      } else {
        props.setProperty("TELEGRAM_PANICO_PENAFLOR_TOKEN", token);
        props.setProperty("TELEGRAM_PANICO_PENAFLOR_CHAT_ID", chatId);
      }
      const nombreBot = camara === "MALLOCO" ? "Cámara de Comercio de Malloco" : "Cámara de Comercio Peñaflor";
      const testRes = enviarAlertaPanicoCamaraTelegram(camara, {
        titulo: "🚨 CONEXIÓN EXITOSA — BOT " + nombreBot.toUpperCase(),
        folio: "TEST-PANICO-" + camara,
        fecha: nowFormatted,
        tipo: "Bot Exclusivo de Alarmas Botón de Pánico (" + nombreBot + ")",
        cuadrante: camara === "MALLOCO" ? "MALLOCO" : "PEÑAFLOR",
        lugar: "Central CENCO CAD — Peña Seguro 1410",
        movil: "SOLO ALERTAS BOTÓN DE PÁNICO",
        responsable: payload.usuario || "Administrador",
        detalle: "✅ Bot '" + nombreBot + "' vinculado correctamente. Este bot recibirá EXCLUSIVAMENTE alarmas de Botón de Pánico de " + nombreBot + " (sin procedimientos regulares y sin interrumpir el bot principal).",
        imagenesBase64: []
      }, true);
      invalidateBootstrapCache();
      return { ok: Boolean(testRes && testRes.ok), action: action, camara: camara, configured: Boolean(testRes && testRes.ok), error: (testRes && testRes.error) || "" };
    }

    if (action === "CENCO_GUARDAR_FISCALIZACION") {
      let shF = ss.getSheetByName(SHEETS.CENCO_FISCALIZACIONES);
      if (!shF) {
        shF = ss.insertSheet(SHEETS.CENCO_FISCALIZACIONES);
        shF.appendRow([
          "ID Registro", "Folio", "Módulo", "Estado", "Fecha Infracción",
          "Hora Infracción", "Inspector", "Cuadrante", "Dirección",
          "Patente / Local", "Tipo Vehículo / Giro", "Infractor",
          "Tipificación", "Fecha Citación", "Datos JSON", "Historial JSON",
          "Actualizado En"
        ]);
      }
      const rec = Object.assign({}, payload.registro || payload);
      const recId = String(rec.id || ("FISC-" + Date.now())).trim();
      const folioSafe = String(rec.folio || recId).replace(/[^a-zA-Z0-9_-]/g, "_");
      // Subir fotos nuevas a Drive si vienen en base64
      const fotosArr = Array.isArray(rec.fotos) ? rec.fotos.slice() : [];
      if (Array.isArray(rec.fotosBase64)) {
        rec.fotosBase64.forEach((fItem, idx) => {
          const dataStr = typeof fItem === "string" ? fItem : (fItem && fItem.dataUrl);
          const fName = (fItem && fItem.name) || ("FISC_" + folioSafe + "_foto_" + (idx + 1) + ".jpg");
          const saved = guardarFotoFiscalizacionEnDrive(dataStr, fName);
          if (saved && saved.ok) fotosArr.push({ url: saved.url, thumbUrl: saved.thumbUrl, fileId: saved.fileId, name: fName });
        });
      }
      const copiaArr = Array.isArray(rec.copiaTalonario) ? rec.copiaTalonario.slice() : [];
      if (Array.isArray(rec.copiaBase64)) {
        rec.copiaBase64.forEach((cItem, idx) => {
          const dataStr = typeof cItem === "string" ? cItem : (cItem && cItem.dataUrl);
          const fName = (cItem && cItem.name) || ("FISC_" + folioSafe + "_copia_" + (idx + 1) + ".jpg");
          const saved = guardarFotoFiscalizacionEnDrive(dataStr, fName);
          if (saved && saved.ok) copiaArr.push({ url: saved.url, thumbUrl: saved.thumbUrl, fileId: saved.fileId, name: fName });
        });
      }
      rec.fotos = fotosArr;
      rec.copiaTalonario = copiaArr;
      delete rec.fotosBase64;
      delete rec.copiaBase64;

      const modulo = String(rec.modulo || "Vehicular").trim();
      const patenteOLocal = modulo === "Comercial"
        ? String(rec.nombreFantasia || rec.razonSocial || "").trim()
        : String(rec.patente || "").trim().toUpperCase();
      const tipoOGiro = modulo === "Comercial"
        ? String(rec.giro || "").trim()
        : String(rec.tipoVehiculo || "").trim();
      const infractorResumen = modulo === "Comercial"
        ? String(rec.personaNombre || rec.razonSocial || "").trim()
        : (String(rec.infractorTipo || "Empadronado") === "Individualizado" ? String(rec.infractorNombre || "Individualizado").trim() : "Empadronado");
      const cleanDatos = Object.assign({}, rec, { id: recId, actualizadoEn: nowFormatted });
      delete cleanDatos.historial;
      let datosJson = JSON.stringify(cleanDatos);
      if (datosJson.length > 48000) {
        const slimDatos = Object.assign({}, cleanDatos, { firmaDataUrl: "" });
        datosJson = JSON.stringify(slimDatos);
      }
      const histJson = JSON.stringify(Array.isArray(rec.historial) ? rec.historial.slice(0, 50) : []);
      const rowVals = [
        recId,
        String(rec.folio || "").trim(),
        modulo,
        String(rec.estado || "Borrador").trim(),
        String(rec.fechaInfraccion || "").trim(),
        String(rec.horaInfraccion || "").trim(),
        String(rec.inspector || "").trim(),
        String(rec.cuadrante || "").trim(),
        String(rec.direccion || "").trim(),
        patenteOLocal,
        tipoOGiro,
        infractorResumen,
        String(rec.tipificacion || "").trim(),
        String(rec.fechaCitacion || "").trim(),
        datosJson,
        histJson,
        nowFormatted
      ];
      upsertRowById(shF, recId, rowVals);
      invalidateBootstrapCache();
      return { ok: true, action: action, id: recId, fotos: fotosArr, copiaTalonario: copiaArr };
    }

    if (action === "CENCO_SUBIR_FOTO_FISCALIZACION") {
      const fName = String(payload.fileName || ("FISC_" + Date.now() + ".jpg")).trim();
      const dataStr = String(payload.base64 || payload.dataUrl || "");
      const mimeType = String(payload.mimeType || "");
      const resUp = guardarFotoFiscalizacionEnDrive(dataStr, fName, mimeType);
      return Object.assign({ action: action }, resUp);
    }

    if (action === "CENCO_IMPORTAR_FISCALIZACIONES_LOTE") {
      let shF = ss.getSheetByName(SHEETS.CENCO_FISCALIZACIONES);
      if (!shF) {
        shF = ss.insertSheet(SHEETS.CENCO_FISCALIZACIONES);
        shF.appendRow([
          "ID Registro", "Folio", "Módulo", "Estado", "Fecha Infracción",
          "Hora Infracción", "Inspector", "Cuadrante", "Dirección",
          "Patente / Local", "Tipo Vehículo / Giro", "Infractor",
          "Tipificación", "Fecha Citación", "Datos JSON", "Historial JSON",
          "Actualizado En"
        ]);
      }
      const registros = Array.isArray(payload.registros) ? payload.registros : [];
      const overwrite = Boolean(payload.overwrite);
      const existingMap = {};
      const lastRow = shF.getLastRow();
      if (lastRow > 1) {
        const existingIds = shF.getRange(2, 1, lastRow - 1, 1).getValues();
        for (let i = 0; i < existingIds.length; i++) {
          const eid = String(existingIds[i][0] || "").trim();
          if (eid) existingMap[eid] = i + 2;
        }
      }
      const rowsToAppend = [];
      let updated = 0;
      let skipped = 0;
      for (let i = 0; i < registros.length; i++) {
        const rec = registros[i];
        if (!rec || !rec.id) continue;
        const recId = String(rec.id).trim();
        const modulo = String(rec.modulo || "Vehicular").trim();
        const patenteOLocal = modulo === "Comercial"
          ? String(rec.nombreFantasia || rec.razonSocial || "").trim()
          : String(rec.patente || "").trim().toUpperCase();
        const tipoOGiro = modulo === "Comercial"
          ? String(rec.giro || "").trim()
          : String(rec.tipoVehiculo || "").trim();
        const infractorResumen = modulo === "Comercial"
          ? String(rec.personaNombre || rec.razonSocial || "").trim()
          : (String(rec.infractorTipo || "Empadronado") === "Individualizado" ? String(rec.infractorNombre || "Individualizado").trim() : "Empadronado");
        const cleanDatos = Object.assign({}, rec, { id: recId });
        delete cleanDatos.historial;
        let datosJson = JSON.stringify(cleanDatos);
        if (datosJson.length > 48000) {
          const slimDatos = Object.assign({}, cleanDatos, { firmaDataUrl: "" });
          datosJson = JSON.stringify(slimDatos);
        }
        const histJson = JSON.stringify(Array.isArray(rec.historial) ? rec.historial.slice(0, 25) : []);
        const rowVals = [
          recId,
          String(rec.folio || "").trim(),
          modulo,
          String(rec.estado || "Borrador").trim(),
          String(rec.fechaInfraccion || "").trim(),
          String(rec.horaInfraccion || "").trim(),
          String(rec.inspector || "").trim(),
          String(rec.cuadrante || "").trim(),
          String(rec.direccion || "").trim(),
          patenteOLocal,
          tipoOGiro,
          infractorResumen,
          String(rec.tipificacion || "").trim(),
          String(rec.fechaCitacion || "").trim(),
          datosJson,
          histJson,
          String(rec.actualizadoEn || nowFormatted)
        ];
        if (existingMap[recId]) {
          if (overwrite) {
            shF.getRange(existingMap[recId], 1, 1, rowVals.length).setValues([rowVals]);
            updated++;
          } else {
            skipped++;
          }
        } else {
          rowsToAppend.push(rowVals);
          existingMap[recId] = lastRow + rowsToAppend.length;
        }
      }
      if (rowsToAppend.length > 0) {
        shF.getRange(shF.getLastRow() + 1, 1, rowsToAppend.length, rowsToAppend[0].length).setValues(rowsToAppend);
      }
      invalidateBootstrapCache();
      return { ok: true, action: action, inserted: rowsToAppend.length, updated: updated, skipped: skipped, totalSheetRows: shF.getLastRow() - 1 };
    }

    if (action === "CENCO_REACTIVAR_TURNO_MOVIL") {
      const shT = ss.getSheetByName(SHEETS.TURNOS);
      const targetTid = String(payload.turnoId || "").trim();
      let restored = false;
      if (shT && targetTid && shT.getLastRow() > 1) {
        const lastRowT = shT.getLastRow();
        const ids = shT.getRange(2, 1, lastRowT - 1, 1).getValues();
        for (let i = ids.length - 1; i >= 0; i--) {
          if (String(ids[i][0] || "").trim() === targetTid) {
            shT.getRange(i + 2, 14, 1, 4).setValues([["ACTIVO", "", "", ""]]);
            restored = true;
            break;
          }
        }
      }
      if (restored) invalidateBootstrapCache();
      return { ok: restored, action: action, turnoId: targetTid };
    }

    if (action === "CENCO_NORMALIZAR_BOLETAS_CORRELATIVOS") {
      const shF = ss.getSheetByName(SHEETS.CENCO_FISCALIZACIONES);
      if (!shF || shF.getLastRow() <= 1) return { ok: true, updated: 0 };
      const totalRows = shF.getLastRow() - 1;
      const numCols = Math.min(17, Math.max(15, shF.getLastColumn()));
      const rows = shF.getRange(2, 1, totalRows, numCols).getValues();
      const usedFolios = {};
      const candidates = [];

      for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        let datosObj = {};
        try { datosObj = r[14] ? JSON.parse(String(r[14])) : {}; } catch (ignore) { datosObj = {}; }
        const curFolio = String(datosObj.folio || r[1] || "").trim();
        const isPfl = /^PFL-\d{4}-\d+/i.test(curFolio);
        if (isPfl) {
          usedFolios[curFolio.toUpperCase()] = true;
        } else {
          const fechaRaw = String(datosObj.fechaInfraccion || (r[4] instanceof Date ? Utilities.formatDate(r[4], "America/Santiago", "yyyy-MM-dd") : (r[4] || ""))).trim();
          const horaRaw = String(datosObj.horaInfraccion || (r[5] instanceof Date ? Utilities.formatDate(r[5], "America/Santiago", "HH:mm") : (r[5] || ""))).trim();
          const ym = fechaRaw.match(/^(\d{4})/);
          const year = ym ? ym[1] : String(new Date().getFullYear());
          candidates.push({
            idx: i,
            year: year,
            sortKey: (fechaRaw || "0000-00-00") + " " + (horaRaw || "00:00") + " " + String(i).padStart(6, "0"),
            oldFolio: curFolio,
            datosObj: datosObj
          });
        }
      }

      candidates.sort((a, b) => a.sortKey < b.sortKey ? -1 : (a.sortKey > b.sortKey ? 1 : 0));
      const seqByYear = {};
      let updatedVeh = 0;
      let updatedCom = 0;
      const colFolioOut = rows.map(r => [r[1]]);
      const colJsonOut = rows.map(r => [r[14]]);

      candidates.forEach(c => {
        if (!seqByYear[c.year]) seqByYear[c.year] = 0;
        let nextFolio = "";
        do {
          seqByYear[c.year]++;
          nextFolio = "PFL-" + c.year + "-" + String(seqByYear[c.year]).padStart(4, "0");
        } while (usedFolios[nextFolio.toUpperCase()]);
        usedFolios[nextFolio.toUpperCase()] = true;

        const d = c.datosObj;
        if (!String(d.numeroBoleta || "").trim() && c.oldFolio && !/^PFL-/i.test(c.oldFolio)) {
          d.numeroBoleta = c.oldFolio;
        }
        d.folio = nextFolio;
        colFolioOut[c.idx] = [nextFolio];
        colJsonOut[c.idx] = [JSON.stringify(d)];
        const mod = String(d.modulo || rows[c.idx][2] || "Vehicular").trim();
        if (mod === "Comercial") updatedCom++; else updatedVeh++;
      });

      if (payload.renumerarNuevos2026) {
        // Continuar correlativo 2026 de forma estricta (PFL-2026-1123, 1124, ...) para los registros FISC-* con saltos (ej. 002104..002809)
        const fiscNew = [];
        let maxNorm2026 = 0;
        for (let i = 0; i < rows.length; i++) {
          const r = rows[i];
          const recId = String(r[0] || "").trim();
          let dObj = {};
          try { dObj = r[14] ? JSON.parse(String(r[14])) : {}; } catch (ignore) { dObj = {}; }
          const curF = String(dObj.folio || r[1] || "").trim();
          const m26 = curF.match(/^PFL-2026-(\d+)$/i);
          if (recId.indexOf("FISC-") === 0 && m26 && Number(m26[1]) > 1500) {
            fiscNew.push({ idx: i, recId: recId, oldNum: m26[1], datosObj: dObj });
          } else if (m26) {
            maxNorm2026 = Math.max(maxNorm2026, Number(m26[1]));
          }
        }
        // Ordenar por orden de creación (timestamp en FISC-<ms>, luego índice de fila)
        fiscNew.sort((a, b) => {
          const ta = Number(a.recId.replace(/^FISC-/, "")) || a.idx;
          const tb = Number(b.recId.replace(/^FISC-/, "")) || b.idx;
          return ta - tb;
        });
        const colF2 = rows.map(r => [r[1]]);
        const colJ2 = rows.map(r => [r[14]]);
        const renumbered = [];
        fiscNew.forEach(item => {
          maxNorm2026++;
          const newFolio = "PFL-2026-" + String(maxNorm2026).padStart(4, "0");
          const d = item.datosObj;
          if (!String(d.numeroBoleta || "").trim() && item.oldNum) {
            d.numeroBoleta = item.oldNum;
          }
          d.folio = newFolio;
          colF2[item.idx] = [newFolio];
          colJ2[item.idx] = [JSON.stringify(d)];
          renumbered.push({ id: item.recId, folio: newFolio, numeroBoleta: d.numeroBoleta || "" });
        });
        if (fiscNew.length > 0) {
          shF.getRange(2, 2, totalRows, 1).setNumberFormat("@").setValues(colF2);
          shF.getRange(2, 15, totalRows, 1).setValues(colJ2);
          SpreadsheetApp.flush();
          invalidateBootstrapCache();
        }
        return { ok: true, action: action, renumberedCount: fiscNew.length, nextFolio2026: "PFL-2026-" + String(maxNorm2026 + 1).padStart(4, "0"), renumbered: renumbered };
      }

      if (candidates.length > 0) {
        shF.getRange(2, 2, totalRows, 1).setNumberFormat("@").setValues(colFolioOut);
        shF.getRange(2, 15, totalRows, 1).setValues(colJsonOut);
        SpreadsheetApp.flush();
        invalidateBootstrapCache();
      }
      return {
        ok: true,
        action: action,
        totalRows: totalRows,
        updatedTotal: candidates.length,
        updatedVehicular: updatedVeh,
        updatedComercial: updatedCom,
        seqByYear: seqByYear
      };
    }

    if (action === "CENCO_ELIMINAR_FISCALIZACION") {
      const shF = ss.getSheetByName(SHEETS.CENCO_FISCALIZACIONES);
      const recId = String(payload.id || "").trim();
      if (shF && recId) {
        deleteRowById(shF, recId);
        invalidateBootstrapCache();
      }
      return { ok: true, action: action, id: recId };
    }

    return { ok: false, error: "Acción no reconocida: " + action };
  } catch (err) {
    return { ok: false, error: err.toString() };
  } finally {
    try { SpreadsheetApp.flush(); } catch (ignoreFlush) {}
    try { invalidateBootstrapCache(); } catch (ignoreCache) {}
    if (gotMainLock) { try { lock.releaseLock(); } catch (ignoreLock) {} }
    if (postLockTasks.length > 0) {
      for (let t = 0; t < postLockTasks.length; t++) {
        try { postLockTasks[t](); } catch (postErr) {}
      }
    }
  }
}

/**
 * Actualiza automáticamente el Km Actual del vehículo en la hoja Config_Flota
 * cada vez que un inspector abre o cierra turno con un kilometraje mayor.
 */
function actualizarKmFlota(ss, movilNombre, kmNuevo) {
  try {
    const nombre = String(movilNombre || "").trim();
    const km = Number(kmNuevo || 0);
    if (!nombre || isNaN(km) || km <= 0) return;

    const shFlota = ss.getSheetByName(SHEETS.CONFIG_FLOTA);
    if (!shFlota || shFlota.getLastRow() <= 1) return;

    const numCols = Math.min(9, Math.max(6, shFlota.getLastColumn()));
    const rows = shFlota.getRange(2, 1, shFlota.getLastRow() - 1, numCols).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][1] || "").trim().toLowerCase() === nombre.toLowerCase()) {
        const rowIndex = i + 2;
        const tipo = String(rows[i][2] || "Móvil").trim();
        const kmPrevio = Number(rows[i][6] || 0);
        const rawUltima = rows[i].length > 7 ? rows[i][7] : "";
        const isMoto = tipo.toLowerCase().indexOf("moto") >= 0 || nombre.toLowerCase().indexOf("tango") >= 0;
        const intervalo = isMoto ? 3000 : 10000;

        if (km > kmPrevio) {
          shFlota.getRange(rowIndex, 7).setValue(km);
          if (rawUltima === "" || rawUltima === null || rawUltima === undefined) {
            const refKm = kmPrevio > 0 ? kmPrevio : km;
            const anchored = Math.floor(Math.max(0, refKm - 1) / intervalo) * intervalo;
            shFlota.getRange(rowIndex, 8).setValue(anchored);
          }
        }
        break;
      }
    }
  } catch (ignore) {}
}

function guardarFotoEnDrive(dataUrl, fileName) {
  try {
    const folder = obtenerCarpetaEvidencias();
    const parts = dataUrl.split(",");
    const base64Data = parts.length > 1 ? parts[1] : parts[0];
    const mimeMatch = parts[0].match(/:(.*?);/);
    const contentType = mimeMatch ? mimeMatch[1] : "image/jpeg";

    const decoded = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decoded, contentType, fileName);
    const file = folder.createFile(blob);

    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return file.getUrl();
  } catch (e) {
    return "Error al guardar foto: " + e.toString();
  }
}

function obtenerCarpetaEvidencias() {
  if (CONFIG.FOLDER_ID_FOTOS && CONFIG.FOLDER_ID_FOTOS.trim() !== "") {
    return DriveApp.getFolderById(CONFIG.FOLDER_ID_FOTOS.trim());
  }
  const folders = DriveApp.getFoldersByName(CONFIG.FOLDER_NAME_AUTO);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(CONFIG.FOLDER_NAME_AUTO);
}

function obtenerCarpetaPdfCenco() {
  const folderName = CONFIG.FOLDER_NAME_PDF_CENCO || "Peña_Seguro_1410_Actas_CENCO_PDF";
  const folders = DriveApp.getFoldersByName(folderName);
  if (folders.hasNext()) {
    return folders.next();
  }
  return DriveApp.createFolder(folderName);
}

function guardarPdfCencoEnDrive(dataUrlOrBase64, fileName) {
  try {
    const folder = obtenerCarpetaPdfCenco();
    const parts = String(dataUrlOrBase64).split(",");
    const base64Data = parts.length > 1 ? parts[1] : parts[0];
    const decoded = Utilities.base64Decode(base64Data);
    const blob = Utilities.newBlob(decoded, "application/pdf", fileName);
    const file = folder.createFile(blob);
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return file.getUrl();
  } catch (e) {
    return "Error al guardar PDF: " + e.toString();
  }
}

function enviarNotificacionCorreo(payload, urlFoto, fechaHora) {
  const destinatarios = [];
  if (payload.notificarCentral && CONFIG.EMAIL_CENTRAL) destinatarios.push(CONFIG.EMAIL_CENTRAL);
  if (payload.notificarJefatura && CONFIG.EMAIL_JEFATURA) destinatarios.push(CONFIG.EMAIL_JEFATURA);
  if (destinatarios.length === 0) return;

  const subject = `[PEÑA SEGURO 1410] ${payload.tipo} - Cuadrante ${payload.cuadrante} (${payload.movil})`;
  const body = [
    "REPORTE DE PROCEDIMIENTO OPERATIVO - PEÑA SEGURO 1410",
    "-----------------------------------------------------",
    "Fecha y Hora: " + fechaHora,
    "RUT Inspector: " + payload.rut,
    "Móvil / Unidad: " + payload.movil,
    "Cuadrante: " + payload.cuadrante,
    "Rango Horario: " + payload.rangoHorario,
    "Tipo Procedimiento: " + payload.tipo,
    "Dirección / GPS: " + payload.direccion,
    "Observaciones: " + (payload.detalle || "Sin observaciones"),
    "Evidencia Fotográfica: " + urlFoto
  ].join("\n");

  MailApp.sendEmail(destinatarios.join(","), subject, body);
}

function findRowValuesById(sh, id, numCols) {
  if (!sh || sh.getLastRow() <= 1) return null;
  const target = String(id || "").trim().toUpperCase();
  if (!target) return null;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = 0; i < ids.length; i++) {
    if (String(ids[i][0] || "").trim().toUpperCase() === target) {
      return sh.getRange(i + 2, 1, 1, numCols || sh.getLastColumn()).getValues()[0];
    }
  }
  return null;
}

function upsertRowById(sh, id, rowVals) {
  if (!sh) return;
  const target = String(id || "").trim().toUpperCase();
  if (target && sh.getLastRow() > 1) {
    const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    for (let i = 0; i < ids.length; i++) {
      if (String(ids[i][0] || "").trim().toUpperCase() === target) {
        sh.getRange(i + 2, 1, 1, rowVals.length).setValues([rowVals]);
        return;
      }
    }
  }
  sh.appendRow(rowVals);
}

function deleteRowById(sh, id) {
  if (!sh || sh.getLastRow() <= 1) return;
  const target = String(id || "").trim().toUpperCase();
  if (!target) return;
  const ids = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) {
    if (String(ids[i][0] || "").trim().toUpperCase() === target) {
      sh.deleteRow(i + 2);
      return;
    }
  }
}

function obtenerTurnoCencoActivoId(ss) {
  try {
    const sh = ss.getSheetByName(SHEETS.CENCO_TURNOS);
    if (!sh || sh.getLastRow() <= 1) return "";
    const count = Math.min(20, sh.getLastRow() - 1);
    const startRow = sh.getLastRow() - count + 1;
    const rows = sh.getRange(startRow, 1, count, 9).getValues();
    for (let i = rows.length - 1; i >= 0; i--) {
      if (String(rows[i][8] || "").trim().toUpperCase() === "ACTIVO") {
        return String(rows[i][0] || "").trim();
      }
    }
  } catch (ignore) {}
  return "";
}

function respuestaJSON(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * Consulta en tiempo real la API oficial Wialon Remote API (cliente.gps-vision.cl)
 * usando el token de solo lectura almacenado en ScriptProperties ("WIALON_TOKEN").
 * Incluye caché de 15 segundos para máxima velocidad sin sobrecargar Wialon.
 */
function apiGetGpsLive(bypassCache) {
  try {
    const token = String(PropertiesService.getScriptProperties().getProperty("WIALON_TOKEN") || "").trim();
    if (!token) {
      return { ok: false, configured: false, units: [], error: "Token Wialon GPS no configurado" };
    }

    const cache = CacheService.getScriptCache();
    const cacheKey = "GPS_WIALON_LIVE_V1";
    if (!bypassCache) {
      const cached = cache.get(cacheKey);
      if (cached) {
        try { return JSON.parse(cached); } catch (ignore) {}
      }
    }

    const props = PropertiesService.getScriptProperties();
    const savedHost = String(props.getProperty("WIALON_API_HOST") || "").trim();
    const candidateHosts = [];
    if (savedHost) candidateHosts.push(savedHost);
    (CONFIG.WIALON_HOSTS || ["https://hst-api.wialon.us", "https://hst-api.wialon.com"]).forEach(h => {
      if (candidateHosts.indexOf(h) === -1) candidateHosts.push(h);
    });

    // 1. Iniciar sesión con token oficial Wialon (probando automáticamente el host Wialon Hosting correcto)
    let sid = "";
    let baseUrl = "";
    let lastLoginErr = "No se pudo conectar con Wialon";
    for (let i = 0; i < candidateHosts.length; i++) {
      const h = candidateHosts[i];
      const tryBase = h + "/wialon/ajax.html";
      try {
        const loginUrl = tryBase + "?svc=token/login&params=" + encodeURIComponent(JSON.stringify({ token: token }));
        const loginResp = UrlFetchApp.fetch(loginUrl, { method: "post", muteHttpExceptions: true });
        const rawText = loginResp.getContentText() || "";
        if (rawText.trim().charAt(0) !== "{") {
          lastLoginErr = h + " no respondió JSON";
          continue;
        }
        const loginJson = JSON.parse(rawText);
        if (loginJson && loginJson.eid) {
          sid = loginJson.eid;
          baseUrl = tryBase;
          if (savedHost !== h) props.setProperty("WIALON_API_HOST", h);
          break;
        } else {
          lastLoginErr = "Wialon (" + h + ") error " + (loginJson.error || "?") + ": " + (loginJson.reason || "Token inválido");
        }
      } catch (eHost) {
        lastLoginErr = h + ": " + eHost.toString();
      }
    }

    if (!sid || !baseUrl) {
      return { ok: false, configured: true, units: [], error: lastLoginErr };
    }

    // 2. Consultar todas las unidades (flags 1025 = base 1 + last position 1024)
    const searchParams = {
      spec: {
        itemsType: "avl_unit",
        propName: "sys_name",
        propValueMask: "*",
        sortType: "sys_name"
      },
      force: 1,
      flags: 1025,
      from: 0,
      to: 0
    };
    const searchUrl = baseUrl + "?svc=core/search_items&params=" + encodeURIComponent(JSON.stringify(searchParams)) + "&sid=" + encodeURIComponent(sid);
    const searchResp = UrlFetchApp.fetch(searchUrl, { method: "post", muteHttpExceptions: true });
    const searchJson = JSON.parse(searchResp.getContentText() || "{}");

    // 3. Cerrar sesión Wialon limpiamente para no acumular sesiones
    try {
      UrlFetchApp.fetch(baseUrl + "?svc=core/logout&params={}&sid=" + encodeURIComponent(sid), { method: "post", muteHttpExceptions: true });
    } catch (ignore) {}

    if (searchJson.error) {
      return { ok: false, configured: true, units: [], error: "Wialon search error: " + searchJson.error };
    }

    const nowSec = Math.floor(Date.now() / 1000);
    const items = Array.isArray(searchJson.items) ? searchJson.items : [];
    const units = items.map(u => {
      const pos = u.pos || {};
      const lat = typeof pos.y === "number" ? pos.y : null;
      const lon = typeof pos.x === "number" ? pos.x : null;
      const ts = Number(pos.t || 0);
      const ageSec = ts > 0 ? Math.max(0, nowSec - ts) : 999999;
      return {
        id: u.id,
        nombre: String(u.nm || "").trim(),
        lat: lat,
        lon: lon,
        velocidad: Number(pos.s || 0),
        rumbo: Number(pos.c || 0),
        satelites: Number(pos.sc || 0),
        ultimoReporteEpoch: ts,
        ageSec: ageSec,
        online: ts > 0 && ageSec <= 600
      };
    }).filter(u => u.lat !== null && u.lon !== null);

    const payload = {
      ok: true,
      configured: true,
      fetchedAt: new Date().toISOString(),
      units: units
    };

    try {
      cache.put(cacheKey, JSON.stringify(payload), 15);
    } catch (ignore) {}

    return payload;
  } catch (err) {
    return { ok: false, configured: true, units: [], error: err.toString() };
  }
}

/**
 * Envía respaldo automático a Telegram (Bot API) con fecha, hora, lugar, móvil, detalle e imágenes reales.
 * Usa TELEGRAM_BOT_TOKEN y TELEGRAM_CHAT_ID almacenados en ScriptProperties.
 */
function enviarAlertaPanicoCamaraTelegram(camara, datos, isTest) {
  try {
    const props = PropertiesService.getScriptProperties();
    const isMalloco = String(camara || "PENAFLOR").trim().toUpperCase() === "MALLOCO";
    const token = String(props.getProperty(isMalloco ? "TELEGRAM_PANICO_MALLOCO_TOKEN" : "TELEGRAM_PANICO_PENAFLOR_TOKEN") || "").trim();
    const chatId = String(props.getProperty(isMalloco ? "TELEGRAM_PANICO_MALLOCO_CHAT_ID" : "TELEGRAM_PANICO_PENAFLOR_CHAT_ID") || "").trim();
    if (!token || !chatId) return { ok: false, error: "Bot de Pánico " + (isMalloco ? "Malloco" : "Peñaflor") + " no configurado" };
    return enviarRespaldoTelegram(datos, isTest, { token: token, chatId: chatId });
  } catch (e) {
    return { ok: false, error: e.toString() };
  }
}

function enviarRespaldoTelegram(datos, isTest, customCreds) {
  try {
    const props = PropertiesService.getScriptProperties();
    const token = String((customCreds && customCreds.token) || props.getProperty("TELEGRAM_BOT_TOKEN") || "").trim();
    const chatId = String((customCreds && customCreds.chatId) || props.getProperty("TELEGRAM_CHAT_ID") || "").trim();
    if (!token || !chatId) return { ok: false, error: "Telegram no configurado" };

    const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const fullDetalle = String(datos.detalle || "-");
    const folioUpper = String(datos.folio || "").toUpperCase();
    const tituloUpper = String(datos.titulo || "").toUpperCase();
    const tipoUpper = String(datos.tipo || "").toUpperCase();
    const isExcludedFromGps =
      Boolean(isTest) ||
      folioUpper.indexOf("CAD-GPS-") === 0 ||
      tituloUpper.indexOf("GEOCERCA") >= 0 ||
      tituloUpper.indexOf("SALIDA DE CUADRANTE") >= 0 ||
      tipoUpper.indexOf("GEOCERCA") >= 0 ||
      tipoUpper.indexOf("FUERA DE CUADRANTE") >= 0 ||
      tipoUpper.indexOf("FUERA DE LÍMITE COMUNAL") >= 0 ||
      tituloUpper.indexOf("CONFORMACIÓN") >= 0 ||
      tituloUpper.indexOf("CIERRE DE TURNO") >= 0;

    // Detectar coordenadas GPS exactas o construir búsqueda por dirección en Peñaflor (para todo excepto geocercas)
    let gpsLat = null, gpsLon = null, gpsLinksLine = "";
    if (!isExcludedFromGps) {
      const gpsSearchText = [datos.gps || "", datos.lugar || "", fullDetalle].join(" ");
      const coordMatch = gpsSearchText.match(/(-?\d{1,2}\.\d{3,})\s*,\s*(-?\d{1,3}\.\d{3,})/);
      if (coordMatch) {
        gpsLat = parseFloat(coordMatch[1]);
        gpsLon = parseFloat(coordMatch[2]);
        if (!isNaN(gpsLat) && !isNaN(gpsLon)) {
          const gmapsUrl = "https://www.google.com/maps?q=" + gpsLat.toFixed(6) + "," + gpsLon.toFixed(6);
          const wazeUrl = "https://waze.com/ul?ll=" + gpsLat.toFixed(6) + "," + gpsLon.toFixed(6) + "&navigate=yes";
          gpsLinksLine = "🗺️ <b>Ubicación GPS:</b> <a href=\"" + gmapsUrl + "\">Google Maps</a>  |  <a href=\"" + wazeUrl + "\">Ir con Waze</a> (<code>" + gpsLat.toFixed(5) + ", " + gpsLon.toFixed(5) + "</code>)";
        }
      } else {
        const cleanLugar = String(datos.lugar || "").trim();
        if (cleanLugar && cleanLugar !== "-" && cleanLugar.toLowerCase() !== "sin dirección") {
          const qAddr = cleanLugar.toLowerCase().indexOf("peñaflor") >= 0 ? cleanLugar + ", Chile" : cleanLugar + ", Peñaflor, Chile";
          const gmapsSearch = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(qAddr);
          const wazeSearch = "https://waze.com/ul?q=" + encodeURIComponent(qAddr) + "&navigate=yes";
          gpsLinksLine = "🗺️ <b>Navegación GPS:</b> <a href=\"" + gmapsSearch + "\">Abrir en Google Maps</a>  |  <a href=\"" + wazeSearch + "\">Ir con Waze</a>";
        }
      }
    }

    // Normalizar todas las URLs de Google Drive (soporta urlFotoDrive simple o separada por " | " y urlsFotosDrive array)
    const driveUrls = [];
    const pushDriveUrl = (raw) => {
      if (!raw) return;
      String(raw).split(/\s*\|\s*/).forEach(part => {
        const u = String(part || "").trim();
        if (u && u !== "Sin foto" && u.indexOf("http") === 0 && driveUrls.indexOf(u) < 0) {
          driveUrls.push(u);
        }
      });
    };
    if (Array.isArray(datos.urlsFotosDrive)) datos.urlsFotosDrive.forEach(pushDriveUrl);
    pushDriveUrl(datos.urlFotoDrive);

    const driveLinkLine = driveUrls.length === 1
      ? ("🔗 <a href=\"" + esc(driveUrls[0]) + "\">Ver evidencia en Google Drive</a>")
      : (driveUrls.length > 1
        ? ("🔗 <b>Evidencia Google Drive:</b> " + driveUrls.map((u, idx) => "<a href=\"" + esc(u) + "\">Foto " + (idx + 1) + "</a>").join("  |  "))
        : "");

    const lines = [
      "🛡️ <b>PEÑA SEGURO 1410 — " + esc(datos.titulo || "RESPALDO OPERATIVO") + "</b>",
      "🆔 <b>Folio:</b> <code>" + esc(datos.folio || "-") + "</code>",
      "📅 <b>Fecha y Hora:</b> " + esc(datos.fecha || "-"),
      "📌 <b>Categoría / Tipo:</b> " + esc(datos.tipo || "-"),
      "📍 <b>Cuadrante / Lugar:</b> [" + esc(datos.cuadrante || "-") + "] " + esc(datos.lugar || "-"),
      "🚓 <b>Móvil:</b> " + esc(datos.movil || "-") + "  |  👤 <b>Resp.:</b> " + esc(datos.responsable || "-")
    ];
    if (gpsLinksLine) lines.push(gpsLinksLine);
    lines.push("📝 <b>Detalle:</b>\n" + esc(fullDetalle));
    if (driveLinkLine) lines.push(driveLinkLine);
    const textMsg = lines.join("\n");
    const apiBase = "https://api.telegram.org/bot" + encodeURIComponent(token);

    const sendNativeGpsPin = () => {
      if (isExcludedFromGps || gpsLat === null || gpsLon === null) return;
      try {
        UrlFetchApp.fetch(apiBase + "/sendLocation", {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify({
            chat_id: chatId,
            latitude: gpsLat,
            longitude: gpsLon
          }),
          muteHttpExceptions: true
        });
      } catch (ignorePin) {}
    };

    // Helper para dividir mensajes largos (>3900 chars) sin cortar líneas ni etiquetas
    const sendTextChunks = (fullText) => {
      const MAX_LEN = 3900;
      const chunks = [];
      let remaining = String(fullText || "");
      while (remaining.length > MAX_LEN) {
        let cut = remaining.lastIndexOf("\n", MAX_LEN);
        if (cut < MAX_LEN * 0.5) cut = MAX_LEN;
        chunks.push(remaining.slice(0, cut));
        remaining = remaining.slice(cut).replace(/^\n+/, "");
      }
      if (remaining) chunks.push(remaining);
      let lastJson = { ok: false };
      chunks.forEach((chunk, idx) => {
        const prefix = chunks.length > 1 ? ("📄 <i>Parte " + (idx + 1) + "/" + chunks.length + "</i>\n") : "";
        const resp = UrlFetchApp.fetch(apiBase + "/sendMessage", {
          method: "post",
          contentType: "application/json",
          payload: JSON.stringify({
            chat_id: chatId,
            text: prefix + chunk,
            parse_mode: "HTML",
            disable_web_page_preview: true
          }),
          muteHttpExceptions: true
        });
        lastJson = JSON.parse(resp.getContentText() || "{}");
      });
      return lastJson;
    };

    // Recopilar fotografías reales como Blobs (máx. 4): primero base64, y si faltan o solo viene enlace Drive, descargar desde DriveApp
    const photoBlobs = [];
    const validImgs = (Array.isArray(datos.imagenesBase64) ? datos.imagenesBase64 : [])
      .filter(b => b && String(b).indexOf("data:image/") === 0);

    for (let i = 0; i < Math.min(validImgs.length, 4); i++) {
      try {
        const parts = String(validImgs[i]).split(",");
        if (parts.length < 2 || !parts[1]) continue;
        const mime = (parts[0].match(/data:(.*?);/) || [null, "image/jpeg"])[1];
        const ext = mime.indexOf("png") >= 0 ? ".png" : ".jpg";
        const blob = Utilities.newBlob(Utilities.base64Decode(parts[1]), mime, (datos.folio || "evidencia") + "_" + (photoBlobs.length + 1) + ext);
        photoBlobs.push(blob);
      } catch (ignoreB64) {}
    }

    // Fallback automático desde Google Drive: garantiza que TODO mensaje con foto en Drive muestre su imagen real en Telegram
    if (photoBlobs.length < Math.min(driveUrls.length, 4)) {
      for (let i = photoBlobs.length; i < Math.min(driveUrls.length, 4); i++) {
        try {
          const u = driveUrls[i];
          const mId = u.match(/\/d\/([a-zA-Z0-9_-]+)/) || u.match(/[?&]id=([a-zA-Z0-9_-]+)/);
          if (!mId || !mId[1]) continue;
          const file = DriveApp.getFileById(mId[1]);
          const mime = String(file.getMimeType() || "").toLowerCase();
          if (mime.indexOf("image/") !== 0) continue; // No intentar enviar PDFs como foto
          const blob = file.getBlob();
          photoBlobs.push(blob);
        } catch (ignoreDriveImg) {}
      }
    }

    if (photoBlobs.length > 0) {
      // Construir caption seguro (máx 1024 chars en Telegram) sin cortar etiquetas HTML a la mitad y manteniendo el enlace a Drive
      let shortCaption = textMsg;
      const needsFullTextFollowup = textMsg.length > 1020;
      if (needsFullTextFollowup) {
        const capLines = lines.slice(0, 6);
        if (driveLinkLine) capLines.push(driveLinkLine);
        capLines.push("📝 <i>Ver detalle completo en el mensaje siguiente...</i>");
        let built = "";
        for (let k = 0; k < capLines.length; k++) {
          const candidate = built ? (built + "\n" + capLines[k]) : capLines[k];
          if (candidate.length <= 1020) built = candidate;
        }
        shortCaption = built || ("🛡️ PEÑA SEGURO 1410 — Folio " + esc(datos.folio || "-"));
      }

      const resp1 = UrlFetchApp.fetch(apiBase + "/sendPhoto", {
        method: "post",
        payload: {
          chat_id: chatId,
          caption: shortCaption,
          parse_mode: "HTML",
          photo: photoBlobs[0]
        },
        muteHttpExceptions: true
      });
      let json1 = JSON.parse(resp1.getContentText() || "{}");
      let fallbackUsed = false;

      // Si Telegram rechazó el caption HTML por cualquier motivo, reenviar la foto con caption texto plano para asegurar que SIEMPRE se vea la fotografía
      if (!json1.ok) {
        fallbackUsed = true;
        const plainCap = ("🛡️ PEÑA SEGURO 1410 — " + (datos.titulo || "RESPALDO") + "\nFolio: " + (datos.folio || "-") + (driveUrls[0] ? ("\nDrive: " + driveUrls[0]) : "")).slice(0, 1000);
        const respRetry = UrlFetchApp.fetch(apiBase + "/sendPhoto", {
          method: "post",
          payload: {
            chat_id: chatId,
            caption: plainCap,
            photo: photoBlobs[0]
          },
          muteHttpExceptions: true
        });
        json1 = JSON.parse(respRetry.getContentText() || "{}");
      }

      if (needsFullTextFollowup || fallbackUsed) {
        sendTextChunks(textMsg);
      }

      // Si hay más imágenes (2da, 3ra, 4ta), enviarlas inmediatamente debajo con su enlace directo a Drive
      for (let i = 1; i < Math.min(photoBlobs.length, 4); i++) {
        try {
          const extraDrive = driveUrls[i] ? ("\n🔗 <a href=\"" + esc(driveUrls[i]) + "\">Ver evidencia #" + (i + 1) + " en Google Drive</a>") : "";
          UrlFetchApp.fetch(apiBase + "/sendPhoto", {
            method: "post",
            payload: {
              chat_id: chatId,
              caption: "📸 <b>Evidencia #" + (i + 1) + "</b> — Folio <code>" + esc(datos.folio || "-") + "</code>" + extraDrive,
              parse_mode: "HTML",
              photo: photoBlobs[i]
            },
            muteHttpExceptions: true
          });
        } catch (ignoreExtra) {}
      }
      sendNativeGpsPin();
      return { ok: Boolean(json1.ok), error: json1.description || "" };
    } else {
      const json = sendTextChunks(textMsg);
      sendNativeGpsPin();
      return { ok: Boolean(json.ok), error: json.description || "" };
    }
  } catch (err) {
    if (isTest) return { ok: false, error: err.toString() };
    return { ok: false };
  }
}

/**
 * Persistencia en nube de Autorizaciones de Salida de Cuadrante (sincronizada a todos los puestos CENCO).
 */
function getCloudCustomCategories() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty("CUSTOM_CATEGORIES_JSON");
    if (!raw) return { cenco: {}, inspector: {}, malloquito: {} };
    const parsed = JSON.parse(raw);
    return {
      cenco: (parsed && typeof parsed.cenco === "object" && !Array.isArray(parsed.cenco)) ? parsed.cenco : {},
      inspector: (parsed && typeof parsed.inspector === "object" && !Array.isArray(parsed.inspector)) ? parsed.inspector : {},
      malloquito: (parsed && typeof parsed.malloquito === "object" && !Array.isArray(parsed.malloquito)) ? parsed.malloquito : {}
    };
  } catch (e) {
    return { cenco: {}, inspector: {}, malloquito: {} };
  }
}

function saveCloudCustomCategories(obj) {
  try {
    const clean = {
      cenco: (obj && typeof obj.cenco === "object" && !Array.isArray(obj.cenco)) ? obj.cenco : {},
      inspector: (obj && typeof obj.inspector === "object" && !Array.isArray(obj.inspector)) ? obj.inspector : {},
      malloquito: (obj && typeof obj.malloquito === "object" && !Array.isArray(obj.malloquito)) ? obj.malloquito : {}
    };
    PropertiesService.getScriptProperties().setProperty("CUSTOM_CATEGORIES_JSON", JSON.stringify(clean));
  } catch (e) {}
}

/**
 * Persistencia en nube del Calendario Anual Dotación 6x2 (VAC / LM / DA / MOV).
 * Almacena el JSON en la hoja Calendario_Dotacion_6x2 (chunked a 40.000 chars) para soportar
 * historial anual sin límite de PropertiesService.
 */
function getCloudCalendarioDotacion(ss) {
  try {
    const spreadsheet = ss || obtenerSpreadsheet();
    const sheet = spreadsheet.getSheetByName(SHEETS.CALENDARIO_DOTACION);
    if (!sheet || sheet.getLastRow() < 2) return null;
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 5).getValues();
    const chunks = [];
    let updatedAt = "";
    let updatedBy = "";
    rows.forEach(r => {
      if (String(r[0] || "").trim() === "STATE_V1") {
        chunks.push({ idx: Number(r[1] || 0), txt: String(r[2] || "") });
        if (r[3]) updatedAt = String(r[3]);
        if (r[4]) updatedBy = String(r[4]);
      }
    });
    if (chunks.length === 0) return null;
    chunks.sort((a, b) => a.idx - b.idx);
    const fullJson = chunks.map(c => c.txt).join("");
    const parsed = JSON.parse(fullJson);
    if (parsed && typeof parsed === "object") {
      parsed.updatedAt = parsed.updatedAt || updatedAt;
      parsed.updatedBy = parsed.updatedBy || updatedBy;
      return parsed;
    }
    return null;
  } catch (e) {
    return null;
  }
}

function saveCloudCalendarioDotacion(ss, stateObj, updatedBy, nowFormatted) {
  const spreadsheet = ss || obtenerSpreadsheet();
  let sheet = spreadsheet.getSheetByName(SHEETS.CALENDARIO_DOTACION);
  if (!sheet) {
    inicializarHojas();
    sheet = spreadsheet.getSheetByName(SHEETS.CALENDARIO_DOTACION);
  }
  const cleanState = {
    config: (stateObj && stateObj.config && typeof stateObj.config === "object") ? stateObj.config : {
      anchorDate: "2026-12-06",
      inst3Name: "3ª Instalación (Reserva)",
      inst3Shifts: 3,
      inst3Min: 0
    },
    staff: (stateObj && Array.isArray(stateObj.staff)) ? stateObj.staff : [],
    overrides: (stateObj && stateObj.overrides && typeof stateObj.overrides === "object") ? stateObj.overrides : {},
    auditLog: (stateObj && Array.isArray(stateObj.auditLog)) ? stateObj.auditLog.slice(0, 150) : [],
    updatedAt: nowFormatted || Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "dd-MM-yyyy HH:mm:ss"),
    updatedBy: updatedBy || "Administrador",
    updatedMs: Date.now()
  };
  const serialized = JSON.stringify(cleanState);
  const CHUNK_SIZE = 40000;
  const rows = [];
  for (let i = 0, idx = 0; i < serialized.length; i += CHUNK_SIZE, idx++) {
    rows.push(["STATE_V1", idx, serialized.slice(i, i + CHUNK_SIZE), cleanState.updatedAt, cleanState.updatedBy]);
  }
  if (rows.length === 0) {
    rows.push(["STATE_V1", 0, "{}", cleanState.updatedAt, cleanState.updatedBy]);
  }
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, 5).clearContent();
  }
  sheet.getRange(2, 1, rows.length, 5).setValues(rows);
  return cleanState;
}

function getCloudGeofenceAuths() {
  try {
    const raw = PropertiesService.getScriptProperties().getProperty("CENCO_GEOFENCE_AUTHS_JSON");
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    const cutoff = Date.now() - 36 * 60 * 60 * 1000;
    return list.filter(a => a && Number(a.createdMs || 0) >= cutoff);
  } catch (e) {
    return [];
  }
}

function saveCloudGeofenceAuths(list) {
  try {
    const cutoff = Date.now() - 36 * 60 * 60 * 1000;
    const pruned = (Array.isArray(list) ? list : [])
      .filter(a => a && Number(a.createdMs || 0) >= cutoff)
      .slice(0, 80);
    PropertiesService.getScriptProperties().setProperty("CENCO_GEOFENCE_AUTHS_JSON", JSON.stringify(pruned));
  } catch (e) {}
}

function normalizeMovilKeyGs(name) {
  return String(name || "")
    .replace(/\([^)]*\)/g, "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/\b0+(\d+)\b/g, "$1")
    .replace(/[^A-Z0-9]/g, "");
}

function hasActiveCloudGeofenceAuth(movil, nowMs) {
  const key = normalizeMovilKeyGs(movil);
  if (!key) return false;
  const now = nowMs || Date.now();
  const list = getCloudGeofenceAuths();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (!a || a.revocada) continue;
    const aKey = normalizeMovilKeyGs(a.movil);
    if (!aKey || (aKey !== key && aKey.indexOf(key) < 0 && key.indexOf(aKey) < 0)) continue;
    if (String(a.modo || "").toUpperCase() === "TODO_TURNO") {
      const endT = Number(a.endMs || (Number(a.createdMs || 0) + 12 * 60 * 60 * 1000));
      if (now <= endT) return true;
    } else {
      const sMs = Number(a.startMs || 0);
      const eMs = Number(a.endMs || 0);
      if (sMs && eMs && now >= (sMs - 300000) && now <= eMs) return true;
    }
  }
  return false;
}


/**
 * LIMPIEZA QUIRÚRGICA PARA MARCHA BLANCA:
 * Vacía inicios de turno/checklists, cierres, procedimientos, bitácora CAD, despachos y geocercas,
 * PRESERVANDO únicamente los registros de HOY correspondientes al MÓVIL 1 (y el turno CENCO activo de hoy si existe).
 * NO toca Usuarios, Flota, Dotación, Correos, Cámaras, Inteligencia LPR, SOSAFE ni Mantenciones.
 */
function limpiarParaMarchaBlanca() {
  const ss = obtenerSpreadsheet();
  const tz = Session.getScriptTimeZone();
  const now = new Date();
  const todayIso = Utilities.formatDate(now, tz, "yyyy-MM-dd");
  const todayDash = Utilities.formatDate(now, tz, "dd-MM-yyyy");
  const todaySlash = Utilities.formatDate(now, tz, "dd/MM/yyyy");
  const todayCompact = Utilities.formatDate(now, tz, "yyyyMMdd");

  const isTodayVal = (val) => {
    if (val instanceof Date && !isNaN(val.getTime())) {
      return Utilities.formatDate(val, tz, "yyyy-MM-dd") === todayIso;
    }
    const s = String(val || "");
    return s.indexOf(todayIso) >= 0 || s.indexOf(todayDash) >= 0 || s.indexOf(todaySlash) >= 0 || s.indexOf(todayCompact) >= 0;
  };

  const isRowToday = (row) => {
    for (let i = 0; i < Math.min(row.length, 4); i++) {
      if (isTodayVal(row[i])) return true;
    }
    return false;
  };

  const isMovil1 = (val) => {
    const s = String(val || "").trim();
    return /\bM[OÓ]VIL\s*0?1\b/i.test(s) || /^0?1$/.test(s);
  };

  const isGeofenceRow = (row) => {
    const joined = row.map(c => String(c || "")).join(" ").toUpperCase();
    return joined.indexOf("CAD-GPS-") >= 0 || joined.indexOf("GEOCERCA") >= 0 || joined.indexOf("SALIDA DE CUADRANTE") >= 0 || joined.indexOf("FUERA DE CUADRANTE") >= 0 || joined.indexOf("FUERA DE LÍMITE COMUNAL") >= 0;
  };

  const filterSheet = (sheetName, keepPredicate) => {
    const sh = ss.getSheetByName(sheetName);
    if (!sh || sh.getLastRow() <= 1) return { sheet: sheetName, kept: 0, deleted: 0 };
    const lastRow = sh.getLastRow();
    const lastCol = sh.getLastColumn();
    const rows = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();
    const keptRows = rows.filter(r => keepPredicate(r));
    const deleted = rows.length - keptRows.length;
    if (lastRow > 1) {
      sh.getRange(2, 1, lastRow - 1, lastCol).clearContent();
    }
    if (keptRows.length > 0) {
      sh.getRange(2, 1, keptRows.length, lastCol).setValues(keptRows);
    }
    // Eliminar filas vacías sobrantes para mantener la hoja limpia
    if (sh.getLastRow() > keptRows.length + 1) {
      sh.deleteRows(keptRows.length + 2, sh.getLastRow() - (keptRows.length + 1));
    }
    return { sheet: sheetName, kept: keptRows.length, deleted: deleted };
  };

  const summary = [];
  // 1. Turnos y Checklists (col index 4 = Móvil / Unidad)
  summary.push(filterSheet(SHEETS.TURNOS, (r) => isRowToday(r) && isMovil1(r[4])));
  // 2. Cierres de Turno (col index 4 = Móvil / Unidad)
  summary.push(filterSheet(SHEETS.CIERRES, (r) => isRowToday(r) && isMovil1(r[4])));
  // 3. Procedimientos Inspectores (col index 4 = Móvil / Unidad)
  summary.push(filterSheet(SHEETS.PROCEDIMIENTOS, (r) => isRowToday(r) && isMovil1(r[4])));
  // 4. Bitácora CAD CENCO (eliminar TODAS las geocercas; conservar solo hoy Móvil 1)
  summary.push(filterSheet(SHEETS.CENCO_BITACORA, (r) => !isGeofenceRow(r) && isRowToday(r) && r.some(c => isMovil1(c))));
  // 5. Despachos CENCO (col index 2 = Móvil)
  summary.push(filterSheet(SHEETS.CENCO_DESPACHOS, (r) => isRowToday(r) && r.some(c => isMovil1(c))));
  // 6. Turnos CENCO (conservar solo turno de hoy si está ACTIVO)
  summary.push(filterSheet(SHEETS.CENCO_TURNOS, (r) => isRowToday(r) && String(r[8] || "").toUpperCase() === "ACTIVO"));

  // 7. Vaciar autorizaciones de geocerca guardadas en ScriptProperties
  PropertiesService.getScriptProperties().setProperty("CENCO_GEOFENCE_AUTHS_JSON", "[]");
  invalidateBootstrapCache();

  const report = summary.map(s => s.sheet + ": borradas " + s.deleted + ", conservadas " + s.kept).join(" | ");
  Logger.log("MARCHA BLANCA LIMPIEZA OK (" + todayIso + "): " + report);
  return report;
}

/**
 * Normaliza un número telefónico chileno a sus últimos 8-9 dígitos para comparación exacta.
 */
function normalizePhoneGs(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length >= 9) return digits.slice(-9);
  return digits;
}

/**
 * Endpoint GET ?action=comercioLogin&telefono=... para el Portal Móvil de Locales Comerciales.
 * Devuelve estado de autorización del local, su historial reciente de alertas y el mapa público por cuadrante.
 */
function apiGetComercioPanicFast() {
  try {
    const cache = CacheService.getScriptCache();
    const cachedRaw = cache.get("COMERCIO_PANIC_ACTIVE_V1");
    if (cachedRaw) {
      const parsed = JSON.parse(cachedRaw);
      if (parsed && parsed.folioId && String(parsed.estado || "").toUpperCase() === "INGRESADO") {
        return { ok: true, activePanic: parsed, fromCache: true };
      }
    }
    const ss = obtenerSpreadsheet();
    const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
    if (shBit && shBit.getLastRow() > 1) {
      const count = Math.min(25, shBit.getLastRow() - 1);
      const startRow = shBit.getLastRow() - count + 1;
      const rows = shBit.getRange(startRow, 1, count, 24).getDisplayValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        const fid = String(r[0] || "").trim();
        const est = String(r[3] || "").trim().toUpperCase();
        if (fid.indexOf("PAN-COM-") === 0 && est === "INGRESADO") {
          let hist = [];
          try { if (r[23]) hist = JSON.parse(String(r[23])); } catch (e) {}
          const imgs = String(r[20] || "").split("|").map(s => s.trim()).filter(s => s && s !== "Sin foto");
          const activeObj = {
            folioId: fid,
            fechaIngreso: String(r[1] || "").trim(),
            origen: String(r[2] || "BOTÓN PÁNICO COMERCIO").trim(),
            estado: est,
            prioridad: String(r[4] || "P1 - CRÍTICA").trim(),
            categoria: String(r[5] || "").trim(),
            subcategoria: String(r[6] || "").trim(),
            cuadrante: String(r[7] || "").trim(),
            direccion: String(r[8] || "").trim(),
            gps: String(r[9] || "").trim(),
            denunciante: String(r[10] || "").trim(),
            telefono: String(r[11] || "").trim(),
            detalle: String(r[12] || "").trim(),
            ingresadoPor: String(r[13] || "").trim(),
            imagenes: imgs,
            historial: hist
          };
          cache.put("COMERCIO_PANIC_ACTIVE_V1", JSON.stringify(activeObj), 120);
          return { ok: true, activePanic: activeObj, fromCache: false };
        }
      }
    }
    return { ok: true, activePanic: null };
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

function apiGetComercioAlertStatus(folioId, localId) {
  try {
    const cleanFolio = String(folioId || "").trim();
    const cleanLocal = String(localId || "").trim().toUpperCase();
    const cache = CacheService.getScriptCache();
    if (cleanFolio) {
      const cRaw = cache.get("PANIC_STATUS_" + cleanFolio);
      if (cRaw) {
        const st = JSON.parse(cRaw);
        if (st && st.folioId) return { ok: true, status: st, fromCache: true };
      }
    }
    const ss = obtenerSpreadsheet();
    const shBit = ss.getSheetByName(SHEETS.CENCO_BITACORA);
    if (shBit && shBit.getLastRow() > 1) {
      const count = Math.min(50, shBit.getLastRow() - 1);
      const startRow = shBit.getLastRow() - count + 1;
      const rows = shBit.getRange(startRow, 1, count, 24).getDisplayValues();
      for (let i = rows.length - 1; i >= 0; i--) {
        const r = rows[i];
        const fid = String(r[0] || "").trim();
        const rowLocal = String(r[22] || "").trim().toUpperCase();
        const match = (cleanFolio && fid === cleanFolio) || (!cleanFolio && cleanLocal && fid.indexOf("PAN-COM-") === 0 && rowLocal === cleanLocal);
        if (match) {
          const statusObj = {
            folioId: fid,
            fechaIngreso: String(r[1] || "").trim(),
            estado: String(r[3] || "INGRESADO").trim().toUpperCase(),
            despachador: String(r[14] || "").trim(),
            movilesAsignados: String(r[15] || "").trim(),
            horaDespacho: String(r[16] || "").trim(),
            horaArribo: String(r[17] || "").trim(),
            horaCierre: String(r[18] || "").trim(),
            resultado: String(r[19] || "").trim()
          };
          cache.put("PANIC_STATUS_" + fid, JSON.stringify(statusObj), 300);
          return { ok: true, status: statusObj, fromCache: false };
        }
      }
    }
    return { ok: true, status: null };
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

function apiGetComercioLogin(telefono, camaraFilter) {
  const ss = obtenerSpreadsheet();
  const shCL = ss.getSheetByName(SHEETS.COMERCIO_LOCALES);
  const shCA = ss.getSheetByName(SHEETS.COMERCIO_ALERTAS);
  const telNorm = normalizePhoneGs(telefono);
  const camFilterNorm = String(camaraFilter || "").trim().toUpperCase();

  let matchedLocal = null;
  const mapLocales = [];

  if (shCL && shCL.getLastRow() > 1) {
    const numColsCL = Math.min(17, Math.max(16, shCL.getLastColumn()));
    const rows = shCL.getRange(2, 1, shCL.getLastRow() - 1, numColsCL).getDisplayValues();
    rows.forEach(r => {
      const id = String(r[0] || "").trim();
      if (!id) return;
      const estado = String(r[12] || "").trim().toUpperCase() || "PENDIENTE";
      const camVal = (r.length > 16 && String(r[16] || "").trim().toUpperCase() === "MALLOCO") ? "MALLOCO" : "PENAFLOR";
      let perms = { robo: true, ambulancia: true, sospechoso: true };
      try {
        if (r[13]) {
          const parsedP = JSON.parse(String(r[13]));
          if (parsedP && typeof parsedP === "object") {
            perms = {
              robo: parsedP.robo !== false,
              ambulancia: parsedP.ambulancia !== false,
              sospechoso: parsedP.sospechoso !== false
            };
          }
        }
      } catch (ignoreP) {}

      const obj = {
        id: id,
        fechaRegistro: String(r[1]).trim(),
        nombreLocal: String(r[2]).trim(),
        dueno: String(r[3]).trim(),
        rut: String(r[4]).trim(),
        telefono: String(r[5]).trim(),
        direccion: String(r[6]).trim(),
        cuadrante: String(r[7]).trim() || "252A",
        lat: String(r[8]).trim(),
        lng: String(r[9]).trim(),
        wazeUrl: String(r[10]).trim() || (r[8] && r[9] ? ("https://waze.com/ul?ll=" + encodeURIComponent(String(r[8]).trim() + "," + String(r[9]).trim()) + "&navigate=yes") : ""),
        fotoLocal: String(r[11]).trim(),
        estado: estado,
        permisos: perms,
        observaciones: String(r[14]).trim(),
        camara: camVal
      };

      const matchesCamFilter = !camFilterNorm || camVal === camFilterNorm;
      if (estado === "AUTORIZADO" && obj.lat && obj.lng && matchesCamFilter) {
        mapLocales.push({
          id: obj.id,
          nombreLocal: obj.nombreLocal,
          direccion: obj.direccion,
          cuadrante: obj.cuadrante,
          lat: obj.lat,
          lng: obj.lng,
          wazeUrl: obj.wazeUrl,
          fotoLocal: obj.fotoLocal,
          camara: obj.camara
        });
      }

      if (telNorm && normalizePhoneGs(obj.telefono) === telNorm) {
        matchedLocal = obj;
      }
    });
  }

  const recentAlerts = [];
  if (matchedLocal && shCA && shCA.getLastRow() > 1) {
    const countCA = Math.min(100, shCA.getLastRow() - 1);
    const startCA = shCA.getLastRow() - countCA + 1;
    const rowsCA = shCA.getRange(startCA, 1, countCA, 13).getDisplayValues();
    rowsCA.reverse().forEach(r => {
      if (String(r[2] || "").trim().toUpperCase() === matchedLocal.id.toUpperCase()) {
        recentAlerts.push({
          id: String(r[0]).trim(),
          fecha: String(r[1]).trim(),
          tipoEmergencia: String(r[7]).trim(),
          cuadrante: String(r[8]).trim(),
          folioCad: String(r[12]).trim()
        });
      }
    });
  }

  return {
    ok: true,
    found: Boolean(matchedLocal),
    authorized: Boolean(matchedLocal && matchedLocal.estado === "AUTORIZADO"),
    local: matchedLocal,
    recentAlerts: recentAlerts.slice(0, 20),
    mapLocales: mapLocales
  };
}

// ============================================================================
// ANALÍTICA IA CCTV + LECTURA DE PATENTES (SINCRONIZACIÓN LOCAL -> WEB NUBE)
// ============================================================================

function _driveUrlToDirectImg(driveUrl) {
  if (!driveUrl || typeof driveUrl !== "string") return "";
  const m = driveUrl.match(/\/d\/([a-zA-Z0-9_-]+)/) || driveUrl.match(/id=([a-zA-Z0-9_-]+)/);
  if (m && m[1]) {
    return "https://lh3.googleusercontent.com/d/" + m[1] + "=w640";
  }
  return driveUrl;
}

function apiSaveIaEvent(ss, payload) {
  let sheet = ss.getSheetByName(SHEETS.IA_ANALITICA);
  if (!sheet) {
    inicializarHojas();
    sheet = ss.getSheetByName(SHEETS.IA_ANALITICA);
  }
  const ev = payload.event || payload;
  const nowStrRaw = ev.created_at || Utilities.formatDate(new Date(), "America/Santiago", "yyyy-MM-dd HH:mm:ss");
  const nowStr = String(nowStrRaw || "").replace(/^'+/, "").trim();
  const evId = String(ev.id || ("IA-" + Date.now()));

  let cropUrl = "";
  if (payload.crop_base64 && String(payload.crop_base64).length > 30) {
    const rawUrl = guardarFotoEnDrive(payload.crop_base64, "IA_" + (ev.camera_id || "CAM") + "_" + evId + ".jpg");
    if (rawUrl && rawUrl.indexOf("Error") !== 0) {
      cropUrl = _driveUrlToDirectImg(rawUrl);
    }
  }

  let plateCropUrl = "";
  if (payload.plate_crop_base64 && String(payload.plate_crop_base64).length > 30) {
    const rawPlateUrl = guardarFotoEnDrive(payload.plate_crop_base64, "LPR_" + (ev.plate || evId) + ".jpg");
    if (rawPlateUrl && rawPlateUrl.indexOf("Error") !== 0) {
      plateCropUrl = _driveUrlToDirectImg(rawPlateUrl);
    }
  }

  // Guardar fecha/hora con apóstrofe inicial para que Google Sheets la conserve como texto literal
  // y NO la desfase por diferencia de zona horaria entre la planilla y Apps Script
  sheet.appendRow([
    evId,
    "'" + nowStr,
    String(ev.camera_id || ""),
    String(ev.camera_name || ev.camera_id || ""),
    String(ev.vehicle_type || "auto"),
    Number(ev.confidence || 0),
    String(ev.direction || "IN"),
    String(ev.color || "desconocido"),
    Number(ev.color_conf || 0),
    String(ev.plate || ""),
    String(ev.plate_formatted || ""),
    Number(ev.plate_conf || 0),
    ev.plate_valid_cl ? "SI" : "NO",
    ev.watchlist_hit ? "SI" : "NO",
    String(ev.watchlist_note || ""),
    cropUrl,
    plateCropUrl,
    Number(ev.speed_kmh || 0)
  ]);

  // Si coincide con Lista Negra, registrar también alerta P1 en CENCO_Alertas_CCTV
  if (ev.watchlist_hit) {
    try {
      const shAlert = ss.getSheetByName(SHEETS.CENCO_CCTV_ALERTAS);
      if (shAlert) {
        const iaAlertImgs = [cropUrl, plateCropUrl].filter(Boolean).join(" | ");
        shAlert.appendRow([
          "IA-WL-" + Date.now(),
          nowStr,
          String(ev.camera_id || ""),
          String(ev.camera_name || ev.camera_id || ""),
          String(ev.cuadrante || "SRA1"),
          "ALERTA PATENTE IA (LISTA NEGRA)",
          "P1",
          "Patente " + (ev.plate_formatted || ev.plate) + " (" + (ev.vehicle_type || "") + " " + (ev.color || "") + ") — " + (ev.watchlist_note || ""),
          "MOTOR IA LPR",
          iaAlertImgs,
          "PENDIENTE",
          "",
          "",
          ""
        ]);
      }
    } catch (ignore) {}
  }

  return { ok: true, id: evId, cropUrl: cropUrl, plateCropUrl: plateCropUrl };
}

function apiGetIaEventos(params) {
  const ss = obtenerSpreadsheet();
  const sheet = ss.getSheetByName(SHEETS.IA_ANALITICA);
  if (!sheet || sheet.getLastRow() <= 1) {
    return {
      ok: true,
      total: 0,
      items: [],
      stats: { total: 0, total_plates: 0, total_watchlist: 0, by_vehicle: {}, by_color: {}, by_direction: { IN: 0, OUT: 0 }, hourly: [] }
    };
  }

  const lastRow = sheet.getLastRow();
  const maxRows = Math.min(lastRow - 1, 300);
  const startRow = Math.max(2, lastRow - maxRows + 1);
  const maxCols = Math.min(Math.max(sheet.getLastColumn(), 17), 18);
  const rows = sheet.getRange(startRow, 1, lastRow - startRow + 1, maxCols).getValues();

  const items = [];
  const by_vehicle = {};
  const by_color = {};
  const by_direction = { IN: 0, OUT: 0 };
  const hourlyMap = {};
  for (let h = 0; h < 24; h++) hourlyMap[(h < 10 ? "0" : "") + h] = 0;
  let total_plates = 0;
  let total_watchlist = 0;

  const sheetTz = ss.getSpreadsheetTimeZone() || "UTC";
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i];
    if (!r[0] && !r[2]) continue;
    // Usar la zona horaria de la planilla (sheetTz) al formatear celdas Date existentes
    // para respetar la hora exacta de Chile con que fue escrita cada fila (evita desfase de -3h)
    const createdStr = r[1] instanceof Date
      ? Utilities.formatDate(r[1], sheetTz, "yyyy-MM-dd HH:mm:ss")
      : String(r[1] || "").replace(/^'+/, "").trim();
    const veh = String(r[4] || "auto");
    const dir = String(r[6] || "IN");
    const col = String(r[7] || "desconocido");
    const plate = String(r[9] || "");
    const wl = String(r[13] || "").toUpperCase() === "SI";

    const ev = {
      id: String(r[0] || i),
      created_at: createdStr,
      camera_id: String(r[2] || ""),
      camera_name: String(r[3] || ""),
      vehicle_type: veh,
      confidence: Number(r[5] || 0),
      direction: dir,
      color: col,
      color_conf: Number(r[8] || 0),
      plate: plate,
      plate_formatted: String(r[10] || plate),
      plate_conf: Number(r[11] || 0),
      plate_valid_cl: String(r[12] || "").toUpperCase() === "SI",
      watchlist_hit: wl,
      watchlist_note: String(r[14] || ""),
      crop_url: String(r[15] || ""),
      frame_url: String(r[15] || ""),
      plate_crop_url: String(r[16] || ""),
      speed_kmh: Number(r.length > 17 ? (r[17] || 0) : 0),
      source_type: "cloud"
    };
    items.push(ev);

    by_vehicle[veh] = (by_vehicle[veh] || 0) + 1;
    by_color[col] = (by_color[col] || 0) + 1;
    by_direction[dir] = (by_direction[dir] || 0) + 1;
    if (plate) total_plates++;
    if (wl) total_watchlist++;
    const hh = createdStr.slice(11, 13);
    if (hourlyMap[hh] !== undefined) hourlyMap[hh]++;
  }

  const hourly = Object.keys(hourlyMap).sort().map(h => ({ hour: h, count: hourlyMap[h] }));

  return {
    ok: true,
    total: items.length,
    items: items,
    stats: {
      total: items.length,
      total_plates: total_plates,
      total_watchlist: total_watchlist,
      by_vehicle: by_vehicle,
      by_color: by_color,
      by_direction: by_direction,
      hourly: hourly
    }
  };
}

/**
 * Endpoint bajo demanda para cargar el histórico completo de Fiscalizaciones (2,900+ registros).
 */
function apiGetFiscalizacionesHistory() {
  const ss = obtenerSpreadsheet();
  const shFisc = ss.getSheetByName(SHEETS.CENCO_FISCALIZACIONES);
  const cencoFiscalizaciones = [];
  if (shFisc && shFisc.getLastRow() > 1) {
    const numColsF = Math.min(17, Math.max(15, shFisc.getLastColumn()));
    const rowsF = shFisc.getRange(2, 1, shFisc.getLastRow() - 1, numColsF).getValues();
    rowsF.reverse().forEach(r => {
      const id = String(r[0] || "").trim();
      if (!id) return;
      let datosObj = {};
      let histArr = [];
      try { datosObj = r[14] ? JSON.parse(String(r[14])) : {}; } catch (ignore) { datosObj = {}; }
      try { histArr = r[15] ? JSON.parse(String(r[15])) : []; } catch (ignore) { histArr = []; }
      cencoFiscalizaciones.push(Object.assign({}, datosObj, {
        id: id,
        folio: String(datosObj.folio || r[1] || "").trim(),
        modulo: String(datosObj.modulo || r[2] || "Vehicular").trim(),
        estado: String(datosObj.estado || r[3] || "Borrador").trim(),
        fechaInfraccion: String(datosObj.fechaInfraccion || (r[4] instanceof Date ? Utilities.formatDate(r[4], "America/Santiago", "yyyy-MM-dd") : (r[4] || ""))).trim(),
        horaInfraccion: String(datosObj.horaInfraccion || (r[5] instanceof Date ? Utilities.formatDate(r[5], "America/Santiago", "HH:mm") : (r[5] || ""))).trim(),
        inspector: String(datosObj.inspector || r[6] || "").trim(),
        cuadrante: String(datosObj.cuadrante || r[7] || "").trim(),
        direccion: String(datosObj.direccion || r[8] || "").trim(),
        patenteOLocal: String(r[9] || datosObj.patenteOLocal || "").trim(),
        tipoOGiro: String(r[10] || datosObj.tipoOGiro || "").trim(),
        infractorResumen: String(r[11] || datosObj.infractorResumen || "").trim(),
        tipificacion: String(datosObj.tipificacion || r[12] || "").trim(),
        fechaCitacion: String(datosObj.fechaCitacion || (r[13] instanceof Date ? Utilities.formatDate(r[13], "America/Santiago", "yyyy-MM-dd") : (r[13] || ""))).trim(),
        historial: Array.isArray(histArr) ? histArr : [],
        actualizadoEn: String(datosObj.actualizadoEn || (r[16] instanceof Date ? Utilities.formatDate(r[16], "America/Santiago", "dd-MM-yyyy HH:mm") : (r[16] || ""))).trim()
      }));
    });
  }
  return { ok: true, fullHistory: true, total: cencoFiscalizaciones.length, cencoFiscalizaciones: cencoFiscalizaciones };
}

function obtenerCarpetaEvidenciasFiscalizaciones() {
  const folderName = "Evidencias_Fiscalizaciones_PeñaSeguro1410";
  const it = DriveApp.getFoldersByName(folderName);
  if (it.hasNext()) return it.next();
  const folder = DriveApp.createFolder(folderName);
  try {
    folder.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (ignore) {}
  return folder;
}

function guardarFotoFiscalizacionEnDrive(base64OrDataUrl, fileName, explicitMime) {
  try {
    const raw = String(base64OrDataUrl || "").trim();
    if (!raw) return { ok: false, error: "Sin contenido" };
    let mimeType = explicitMime || "image/jpeg";
    let b64 = raw;
    const match = raw.match(/^data:([^;]+);base64,(.+)$/);
    if (match) {
      mimeType = match[1];
      b64 = match[2];
    }
    const safeName = String(fileName || ("FISC_" + Date.now() + ".jpg")).replace(/[\\/:*?"<>|]/g, "_");
    const folder = obtenerCarpetaEvidenciasFiscalizaciones();
    // Evitar duplicados si ya existe un archivo con el mismo nombre exacto
    const existingIt = folder.getFilesByName(safeName);
    if (existingIt.hasNext()) {
      const exFile = existingIt.next();
      const exId = exFile.getId();
      return {
        ok: true,
        reused: true,
        fileId: exId,
        url: exFile.getUrl(),
        thumbUrl: "https://drive.google.com/thumbnail?id=" + exId + "&sz=w800",
        name: safeName
      };
    }
    const bytes = Utilities.base64Decode(b64);
    const blob = Utilities.newBlob(bytes, mimeType, safeName);
    const file = folder.createFile(blob);
    try {
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    } catch (ignore) {}
    const fid = file.getId();
    return {
      ok: true,
      reused: false,
      fileId: fid,
      url: file.getUrl(),
      thumbUrl: "https://drive.google.com/thumbnail?id=" + fid + "&sz=w800",
      name: safeName
    };
  } catch (err) {
    return { ok: false, error: err.toString() };
  }
}

/**
 * Carpeta exclusiva en Drive para respaldos históricos CSV de Analítica IA
 * (cuando se depuran filas antiguas de la hoja IA_Analitica_Eventos).
 */
function obtenerCarpetaCsvHistoricoIA() {
  const folderName = "Peña_Seguro_1410_IA_Historial_CSV";
  const it = DriveApp.getFoldersByName(folderName);
  if (it.hasNext()) return it.next();
  return DriveApp.createFolder(folderName);
}

/**
 * Limpieza automática EXCLUSIVA del sistema de Analítica IA en Google Drive y Google Sheets:
 * 1) Envía a papelera SOLO imágenes antiguas cuyo nombre comienza con "IA_" o "LPR_"
 *    (nunca toca fotos de Inspectores, CENCO ni Fiscalizaciones).
 * 2) Si la hoja IA_Analitica_Eventos supera `maxFilasHoja`, archiva las filas más antiguas
 *    en un archivo CSV en Drive ("Peña_Seguro_1410_IA_Historial_CSV") antes de eliminarlas de la hoja.
 *
 * Para automatizarlo diariamente, ejecutar una vez la función `instalarTriggerLimpiezaIA()`.
 */
function limpiarEvidenciasAntiguasIA(diasFotos, maxFilasHoja) {
  const t0 = Date.now();
  const MAX_RUN_MS = 230000; // Cortar antes del límite de 6 min de Apps Script
  const keepDays = Math.max(1, Number(diasFotos || 7));
  const keepRows = Math.max(2000, Number(maxFilasHoja || 25000));
  const cutoffMs = Date.now() - keepDays * 24 * 60 * 60 * 1000;

  let deletedFiles = 0;
  let archivedRows = 0;
  let csvFileName = "";
  let partial = false;

  // 1) Depurar imágenes antiguas IA_ y LPR_ en la carpeta de evidencias de Drive
  try {
    const folder = obtenerCarpetaEvidencias();
    const files = folder.getFiles();
    while (files.hasNext()) {
      if (Date.now() - t0 > MAX_RUN_MS) {
        partial = true;
        break;
      }
      const f = files.next();
      const name = String(f.getName() || "");
      if (name.indexOf("IA_") !== 0 && name.indexOf("LPR_") !== 0) continue;
      try {
        const updated = f.getLastUpdated().getTime();
        if (updated < cutoffMs) {
          f.setTrashed(true);
          deletedFiles++;
        }
      } catch (ignoreFile) {}
    }
  } catch (errDrive) {
    Logger.log("limpiarEvidenciasAntiguasIA Drive error: " + errDrive);
  }

  // 2) Archivar a CSV en Drive y depurar filas más antiguas si IA_Analitica_Eventos excede maxFilasHoja
  if (Date.now() - t0 < MAX_RUN_MS) {
    const lock = LockService.getScriptLock();
    if (lock.tryLock(15000)) {
      try {
        const ss = obtenerSpreadsheet();
        const sheet = ss.getSheetByName(SHEETS.IA_ANALITICA);
        if (sheet) {
          const lastRow = sheet.getLastRow();
          const dataRows = lastRow - 1;
          if (dataRows > keepRows) {
            const toArchive = Math.min(dataRows - keepRows, 8000);
            const numCols = Math.max(17, sheet.getLastColumn());
            const headers = sheet.getRange(1, 1, 1, numCols).getValues()[0];
            const oldRows = sheet.getRange(2, 1, toArchive, numCols).getValues();
            const escCsv = (v) => {
              const s = (v instanceof Date)
                ? Utilities.formatDate(v, ss.getSpreadsheetTimeZone() || "America/Santiago", "yyyy-MM-dd HH:mm:ss")
                : String(v === null || v === undefined ? "" : v).replace(/^'+/, "");
              return /["\,\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
            };
            const lines = [headers.map(escCsv).join(",")];
            for (let i = 0; i < oldRows.length; i++) {
              lines.push(oldRows[i].map(escCsv).join(","));
            }
            const stamp = Utilities.formatDate(new Date(), "America/Santiago", "yyyy-MM-dd_HHmm");
            csvFileName = "IA_Analitica_Archivo_" + stamp + ".csv";
            const csvFolder = obtenerCarpetaCsvHistoricoIA();
            csvFolder.createFile(csvFileName, "\ufeff" + lines.join("\r\n"), MimeType.CSV);
            sheet.deleteRows(2, toArchive);
            archivedRows = toArchive;
          }
        }
      } catch (errSheet) {
        Logger.log("limpiarEvidenciasAntiguasIA Sheet error: " + errSheet);
      } finally {
        lock.releaseLock();
      }
    }
  }

  return {
    ok: true,
    keepDays: keepDays,
    keepRows: keepRows,
    deletedDriveFiles: deletedFiles,
    archivedSheetRows: archivedRows,
    csvFileName: csvFileName,
    partial: partial,
    elapsedMs: Date.now() - t0
  };
}

/**
 * Ejecutar UNA VEZ desde el editor de Apps Script para activar la limpieza automática
 * diaria de Analítica IA (todos los días a las 03:00 AM).
 */
function instalarTriggerLimpiezaIA() {
  const existing = ScriptApp.getProjectTriggers();
  for (let i = 0; i < existing.length; i++) {
    if (existing[i].getHandlerFunction() === "limpiarEvidenciasAntiguasIA") {
      ScriptApp.deleteTrigger(existing[i]);
    }
  }
  ScriptApp.newTrigger("limpiarEvidenciasAntiguasIA")
    .timeBased()
    .everyDays(1)
    .atHour(3)
    .create();
  return { ok: true, message: "Trigger diario instalado para limpiarEvidenciasAntiguasIA (03:00 AM)" };
}

// ============================================================================
// ACADEMIA CAD 1410, CONTROL PORTERÍA, ALERTAS VENCIMIENTO Y HASH SHA-256
// ============================================================================
function ensureAcademiaCertSheet(ss) {
  let sh = ss.getSheetByName(SHEETS.ACADEMIA_CERTIFICADOS);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.ACADEMIA_CERTIFICADOS);
    sh.appendRow([
      "Folio", "Fecha_Emision", "Vigencia", "Nombre_Completo", "RUT", "Unidad",
      "Rol_ID", "Rol_Nombre", "Puntaje", "Total", "Porcentaje", "Estado",
      "Intento", "Tiempo_Estudio", "Duracion", "Token_Admin", "Correo_Enviado"
    ]);
    sh.getRange(1, 1, 1, 17).setBackground("#0a2463").setFontColor("#ffffff").setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  return sh;
}

function ensurePorteriaControlSheet(ss) {
  let sh = ss.getSheetByName(SHEETS.PORTERIA_CONTROL);
  if (!sh) {
    sh = ss.insertSheet(SHEETS.PORTERIA_CONTROL);
    sh.appendRow([
      "ID_Registro", "Fecha_Ingreso", "Hora_Salida", "Instalacion", "Turno", "Portero",
      "Tipo_Registro", "Nombre_Persona", "RUT", "Patente", "Destino_Sector",
      "Estado", "Observaciones", "Evidencia_Fotos"
    ]);
    sh.getRange(1, 1, 1, 14).setBackground("#065f46").setFontColor("#ffffff").setFontWeight("bold");
    sh.setFrozenRows(1);
  }
  return sh;
}

function apiGetAcademiaCertificados() {
  try {
    const ss = obtenerSpreadsheet();
    const sh = ensureAcademiaCertSheet(ss);
    const lastR = sh.getLastRow();
    if (lastR <= 1) return { ok: true, certificados: [] };
    const vals = sh.getRange(2, 1, lastR - 1, 17).getValues();
    const list = vals.map(r => ({
      folio: String(r[0] || ""),
      fechaEmision: String(r[1] || ""),
      fechaCorta: String(r[1] || "").split(" ")[0],
      fechaVigencia: String(r[2] || ""),
      nombre: String(r[3] || ""),
      rut: String(r[4] || ""),
      unidad: String(r[5] || ""),
      roleId: String(r[6] || ""),
      roleName: String(r[7] || ""),
      correctCount: Number(r[8] || 0),
      totalCount: Number(r[9] || 30),
      percent: Number(r[10] || 0),
      passed: String(r[11] || "").toUpperCase() === "APROBADO",
      attemptNumber: Number(r[12] || 1),
      elapsedFormatted: String(r[13] || ""),
      durationLabel: String(r[14] || "5 Horas (300 min / 6.5 Hrs Ped.)"),
      token: String(r[15] || ""),
      emailStatus: String(r[16] || "ENVIADO")
    })).filter(x => x.folio).reverse();
    return { ok: true, certificados: list };
  } catch (err) {
    return { ok: false, error: err.toString(), certificados: [] };
  }
}

function apiGetPorteriaHistory() {
  try {
    const ss = obtenerSpreadsheet();
    const sh = ensurePorteriaControlSheet(ss);
    const lastR = sh.getLastRow();
    if (lastR <= 1) return { ok: true, registros: [] };
    const vals = sh.getRange(2, 1, lastR - 1, 14).getValues();
    const list = vals.map(r => ({
      idRegistro: String(r[0] || ""),
      fechaIngreso: String(r[1] || ""),
      horaSalida: String(r[2] || ""),
      instalacion: String(r[3] || ""),
      turno: String(r[4] || ""),
      portero: String(r[5] || ""),
      tipoRegistro: String(r[6] || ""),
      nombrePersona: String(r[7] || ""),
      rut: String(r[8] || ""),
      patente: String(r[9] || ""),
      destinoSector: String(r[10] || ""),
      estado: String(r[11] || ""),
      observaciones: String(r[12] || ""),
      evidenciaFotos: String(r[13] || "")
    })).filter(x => x.idRegistro).reverse();
    return { ok: true, registros: list };
  } catch (err) {
    return { ok: false, error: err.toString(), registros: [] };
  }
}

function verificarVencimientosCertificados() {
  const ss = obtenerSpreadsheet();
  const sh = ensureAcademiaCertSheet(ss);
  const lastR = sh.getLastRow();
  if (lastR <= 1) return { ok: true, avisos: 0 };
  const vals = sh.getRange(2, 1, lastR - 1, 17).getValues();
  const hoy = new Date();
  const porVencer = [];
  vals.forEach(r => {
    if (String(r[11] || "").toUpperCase() !== "APROBADO") return;
    const vig = String(r[2] || "").trim();
    const m = vig.match(/(\d{2})[-\/](\d{2})[-\/](\d{4})/);
    if (!m) return;
    const dVig = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
    const diffDias = Math.ceil((dVig.getTime() - hoy.getTime()) / 86400000);
    if (diffDias <= 30 && diffDias >= 0) {
      porVencer.push("• " + r[3] + " (" + r[4] + ") — " + r[7] + " | Folio: " + r[0] + " | Vence: " + vig + " (" + diffDias + " días)");
    }
  });
  if (porVencer.length > 0) {
    MailApp.sendEmail({
      to: "cristopher.maciel@penaflor.cl",
      subject: "[Peña Seguro 1410] Alerta Recertificación: " + porVencer.length + " certificado(s) CAD por vencer",
      body: "Los siguientes certificados del Programa CAD 1410 (5 Horas) vencen dentro de los próximos 30 días:\n\n" + porVencer.join("\n") + "\n\nSistema Academia CAD Peña Seguro 1410."
    });
  }
  return { ok: true, avisos: porVencer.length };
}

function hashPasswordSHA256(plain) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(plain || ""), Utilities.Charset.UTF_8);
  return "sha256:" + bytes.map(b => ((b < 0 ? b + 256 : b).toString(16)).padStart(2, "0")).join("");
}

function recordUnconformedChecklistAttempt(payload, rangoHorario, nowFormatted) {
  try {
    const cache = CacheService.getScriptCache();
    let list = [];
    const raw = cache.get("UNCONFORMED_CHECKLIST_ATTEMPTS");
    if (raw) {
      try { list = JSON.parse(raw); } catch (e) { list = []; }
    }
    if (!Array.isArray(list)) list = [];
    const item = {
      funcionario: String((payload && (payload.funcionario || payload.rut)) || "Funcionario Terreno").trim(),
      movil: String((payload && payload.movil) || "Unidad").trim(),
      rangoHorario: String(rangoHorario || "").trim().toUpperCase(),
      fechaHora: String((payload && payload.fechaHora) || nowFormatted || "")
    };
    list = list.filter(x => !(x && x.funcionario === item.funcionario && x.movil === item.movil));
    list.unshift(item);
    cache.put("UNCONFORMED_CHECKLIST_ATTEMPTS", JSON.stringify(list.slice(0, 10)), 1200);
  } catch (e) {}
}

function getUnconformedChecklistAttempts() {
  try {
    const raw = CacheService.getScriptCache().get("UNCONFORMED_CHECKLIST_ATTEMPTS");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}