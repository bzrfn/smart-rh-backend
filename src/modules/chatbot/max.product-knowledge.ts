import type { ChatbotChannel, ChatbotMessageContext, ChatbotResponse, ChatbotRole } from './chatbot.types.js';
import { buildMaxResponse } from './max.response.js';

export const MAX_KNOWLEDGE_VERSION = '2026-12-08.1';
export const normalizeProductText = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
type Article = {
  id: string; category: string; title: string; match: RegExp; admin?: boolean;
  answer: string; steps: string[]; follow: string; target?: string;
};

// Operational instructions reviewed against the current portal, native navigation,
// QR policy and reporting implementation. No employee records are stored here.
export const MAX_PRODUCT_KNOWLEDGE: Article[] = [
  {
    id: 'datos-sin-foto', category: 'Reportes y Datos', title: 'Identificar personas detrás de un conteo', admin: true,
    match: /sin foto|falt.{0,25}foto|quienes.{0,40}(?:grafica|empleados|personas)|quien.{0,30}sin fotograf/,
    answer: 'El número de «Sin foto» es un conteo de la consulta mostrada. Para saber quiénes son, abre el detalle nominal; no puedo deducir sus nombres a partir de una gráfica o de una captura.',
    steps: ['Abre Datos y pulsa Actualizar resumen para consultar la información actual.', 'En Comparaciones, abre Estado de usuarios y fotografía y selecciona Sin foto, o usa Ver datos y personas y ese filtro.', 'Revisa nombre, ID, correo y estado de cada persona del listado.', 'Pulsa Descargar PDF desde el detalle filtrado. Incluye todas las filas de esa selección, aunque la tabla tenga varias páginas.'],
    follow: '¿El listado aparece vacío o el problema ocurre al descargar?', target: '/portal/etl',
  },
  {
    id: 'pdf-reportes', category: 'Reportes y Datos', title: 'Descargar gráficas y personas en PDF', admin: true,
    match: /(?:descarg|export|pdf|imprim).{0,65}(?:grafic|reporte|datos|analisis|listado)|(?:grafic|reporte|datos).{0,65}(?:descarg|export|pdf|imprim)/,
    answer: 'Cada visualización de Reportes y Datos tiene Descargar PDF. Puedes exportar el resumen completo o abrir Ver datos y personas, seleccionar una categoría y descargar su listado. El documento identifica alcance, fecha de consulta y filtro.',
    steps: ['Actualiza el resumen y confirma que estás viendo el periodo y población correctos.', 'En la tarjeta deseada, pulsa Descargar PDF para el reporte completo.', 'Para una categoría concreta, abre Ver datos y personas y selecciona el filtro antes de descargar.', 'Verifica el filtro y cantidad impresos en el PDF. Un histórico completo de asistencia puede producir muchas páginas; espera a que termine la descarga.'],
    follow: '¿Qué gráfica o selección quieres exportar?', target: '/portal/dashboard-analitico',
  },
  {
    id: 'modelo-preventivo', category: 'Análisis preventivo', title: 'Entender el índice preventivo', admin: true,
    match: /supervisad|indice preventivo|probabilidad|seguimiento sugerido|riesgo.{0,30}(?:alto|medio|bajo)|ausencias estimadas|precision del modelo|\bmae\b|\bmse\b|prediccion|atencion prioritaria/,
    answer: 'El índice preventivo /100 es una puntuación educativa basada en reglas de antigüedad, vacaciones disponibles, actividad y rol. No es una probabilidad validada de renuncia, ausentismo ni desempeño. Un valor 75/100 no significa que una persona tenga 75 % de probabilidad de faltar.',
    steps: ['Abre Análisis preventivo y revisa Cómo se calcula antes de interpretar el resultado.', 'Los niveles Rutina, Preventivo y Prioritario organizan revisión humana; no justifican sanciones ni decisiones automáticas.', 'Las ausencias mostradas son una estimación ilustrativa sin periodo temporal validado. La coincidencia interna y MAE/MSE no acreditan una predicción real.', 'Abre una persona para revisar sus factores; contrasta su contexto en los módulos operativos y exporta la ficha o la selección si lo necesitas.'],
    follow: '¿Quieres entender un índice, los factores de una persona o las métricas del modelo?', target: '/portal/analisis-supervisado',
  },
  {
    id: 'kmeans', category: 'Agrupación de personal', title: 'Interpretar grupos K-means', admin: true,
    match: /k.?means|cluster|agrupaci[oó]n|grupos de personal|modelo no supervisado/,
    answer: 'K-means agrupa perfiles por similitud de las variables disponibles. El número de grupo no representa desempeño, jerarquía ni un diagnóstico laboral. Los grupos pueden cambiar cuando cambian los datos o los parámetros.',
    steps: ['Revisa las variables y el número de grupos del análisis.', 'Compara las características del grupo y la cantidad de personas, no solo su etiqueta.', 'Contrasta los resultados con información del periodo y con el contexto de RH.', 'Descarga las gráficas y sus datos desde las tarjetas del análisis.'],
    follow: '¿Necesitas interpretar un grupo o descargar sus resultados?', target: '/portal/analisis-kmeans',
  },
  {
    id: 'alcance-reportes', category: 'Reportes y Datos', title: 'Comparar poblaciones y unidades', admin: true,
    match: /\betl\b|dashboard|reportes y datos|(?:datos|reporte|grafica).{0,45}(?:distint|difer|coincid|total|interpret|unidades)|nomina promedio|promedio economico/,
    answer: 'Datos, Reportes y Análisis preventivo pueden incluir poblaciones distintas. Datos incluye las cuentas consultadas, también administradores e inactivos; Reportes usa personal activo distinto de administrador; el análisis usa su propia población de respuesta. Compara alcance y fecha antes de comparar cifras.',
    steps: ['Actualiza el resumen del apartado que estás revisando.', 'Lee el alcance, las unidades y la fecha de consulta de la tarjeta o su PDF.', 'En nómina, un importe registrado o pendiente no acredita un pago realizado; los promedios por registro no normalizan periodos diferentes.', 'Abre Ver datos y personas para contrastar los registros que forman el agregado.'],
    follow: '¿Qué dos cifras estás comparando?', target: '/portal/etl',
  },
  {
    id: 'terminal', category: 'Terminal de asistencia', title: 'Usar la terminal QR', admin: true,
    match: /terminal|(?:qr|codigo).{0,35}(?:20 segundos|21|barra|renovar|pantalla completa|selector)|(?:pantalla completa|selector).{0,35}qr/,
    answer: 'La terminal muestra el QR dinámico de asistencia con vigencia de 20 segundos. El código se renueva automáticamente; Renovar QR permite solicitar otro. La flecha superior vuelve al selector y el icono de pantalla completa depende de la compatibilidad del navegador.',
    steps: ['Autoriza el dispositivo desde el flujo administrativo y abre la terminal.', 'Deja el QR visible en el iPad, en vertical u horizontal. Los empleados lo escanean desde su app; no uses una captura antigua.', 'Usa Renovar QR si necesitas otro código. Si pierde conexión o vence, espera a que haya uno vigente antes de escanear.', 'Usa la flecha para volver al selector. Si Safari no ofrece pantalla completa, utiliza el navegador normalmente; no es un permiso adicional de asistencia.'],
    follow: '¿La terminal no está autorizada, el QR no se renueva o falla el escaneo?', target: '/terminal',
  },
  {
    id: 'qr-tipos', category: 'Asistencia', title: 'Distinguir los códigos QR',
    match: /(?:qr|codigo).{0,35}(?:credencial|contacto|descarg|distint|difer|sirve)|(?:credencial|contacto).{0,35}qr/,
    answer: 'SMART RH utiliza QR para propósitos distintos. El de la terminal registra asistencia; el de la credencial verifica la credencial; los QR públicos de apps o contacto abren sus destinos. No son intercambiables.',
    steps: ['Para asistencia, abre Mi asistencia o Escanear QR en la app y apunta a la terminal autorizada.', 'Para validar una credencial, utiliza el verificador de credencial correspondiente.', 'Si el código venció o pertenece a otro flujo, solicita el correcto.', 'Confirma el resultado en pantalla antes de repetir una operación.'],
    follow: '¿Estás intentando registrar asistencia o verificar una credencial?',
  },
  {
    id: 'qr-empleado', category: 'Asistencia', title: 'Registrar asistencia con QR',
    match: /(?:escan|camara|vencid|registrar mi|marcar mi|mi entrada|mi salida|qr no|qr invalido|qr vigente)|^(?:asistencia|mi asistencia|entrada|salida|qr)$/,
    answer: 'Para registrar tu asistencia, abre Mi asistencia en la app, permite la cámara y escanea el QR vigente de una terminal autorizada. Max puede orientarte, pero no registra ni aprueba asistencia desde el chat.',
    steps: ['Revisa el registro de hoy antes de escanear para identificar entrada, salida o un pendiente.', 'Permite la cámara, limpia el lente y encuadra el QR completo con buena iluminación.', 'Confirma conexión a internet y espera un QR nuevo si el anterior venció; no escanees una captura.', 'Lee el resultado y actualiza Mi asistencia. Si no aparece, indica fecha, tipo de registro y mensaje exacto para revisarlo sin duplicarlo.'],
    follow: '¿La cámara no abre, aparece un error o el registro no se muestra?', target: 'Asistencia',
  },
  {
    id: 'acceso-codigo', category: 'Acceso', title: 'Código de acceso y verificación',
    match: /2fa|doble factor|codigo.{0,35}(?:acceso|correo|llega|verific|venc)|(?:correo|verific).{0,35}codigo|credenciales incorrectas|iniciar sesion|no puedo entrar/,
    answer: 'Revisa que el correo esté completo y que estés en el flujo de acceso correcto. Si se solicita un código, usa el correo más reciente, respeta su vigencia y evita compartirlo. Max nunca necesita que le envíes tu código ni tu contraseña.',
    steps: ['Confirma correo y contraseña mediante los campos de acceso; no los pegues en este chat.', 'Revisa Recibidos, Spam y promociones del correo registrado.', 'Si hay opción de reenviar, solicita un nuevo código y usa únicamente el último recibido.', 'Si continúa el error, indica el texto visible y la pantalla; no incluyas códigos, contraseñas ni enlaces privados.'],
    follow: '¿No llega el correo, el código venció o el acceso indica otro error?',
  },
  {
    id: 'recuperar-acceso', category: 'Acceso', title: 'Recuperar contraseña',
    match: /(?:olvid|recuper|restablec|cambi).{0,30}(?:contrasen|password)|(?:contrasen|password).{0,30}(?:olvid|recuper|restablec)/,
    answer: 'Usa la opción de recuperación de contraseña de la pantalla de acceso y el correo de tu cuenta. Por privacidad, una respuesta de recuperación no confirma si una cuenta existe. No puedo cambiar tu contraseña desde esta conversación.',
    steps: ['Abre Olvidé mi contraseña desde el acceso.', 'Introduce tu correo registrado y revisa también Spam.', 'Abre el mensaje más reciente y completa el cambio antes de que venza.', 'Inicia sesión con la contraseña nueva. Si el enlace falla, solicita otro; no compartas el enlace ni la contraseña.'],
    follow: '¿El correo no llega o el enlace de recuperación no funciona?',
  },
  {
    id: 'notificaciones', category: 'Notificaciones', title: 'Consultar avisos de tu cuenta',
    match: /notificacion|campana|avisos|no me avisa/,
    answer: 'Notificaciones muestra los avisos asociados a tu cuenta. Un aviso informa de un cambio; para verificar el estado actual abre el módulo de origen. Los permisos del teléfono pueden afectar las notificaciones del dispositivo.',
    steps: ['Abre Notificaciones y actualiza la lista.', 'Revisa el aviso y entra al módulo de la solicitud o ticket.', 'Si estás en la app, confirma el permiso de notificaciones del dispositivo.', 'Si falta un aviso, indica qué acción esperabas, la fecha y el estado visible en el módulo.'],
    follow: '¿Falta un aviso en la lista o una notificación del teléfono?', target: 'Notificaciones',
  },
  {
    id: 'historial-max', category: 'Max', title: 'Historial, memoria y límites',
    match: /historial.{0,30}(?:max|chat|conversa)|(?:max|chat).{0,30}(?:historial|borrar|eliminar)|(?:aprend|conocimiento|contexto|memoria).{0,50}(?:max|conversa|actualiz|automatic)/,
    answer: 'Uso el contexto reciente de esta conversación y conocimiento funcional versionado de SMART RH. No me entreno automáticamente con tus mensajes ni navego por internet para aprender. El historial tiene retención de 7 días; las consultas de datos respetan la sesión y los permisos actuales.',
    steps: ['Mantén un incidente por conversación para que el contexto sea preciso.', 'Usa Nuevo chat cuando quieras empezar otro tema sin el contexto anterior.', 'Puedes consultar o eliminar tus conversaciones desde Historial; eliminar un chat no cancela un ticket que ya existe.', 'Las aprobaciones, pagos y cambios de permisos se realizan en sus módulos. Un ticket solo queda confirmado cuando se devuelve un folio y un estado verificados.'],
    follow: '¿Quieres revisar un módulo, empezar otro caso o gestionar el historial?',
  },
  {
    id: 'seguridad-datos', category: 'Seguridad', title: 'Privacidad de la conversación',
    match: /(?:quien|otros|terceros).{0,30}(?:datos|conversa|historial)|(?:privacidad|datos sensibles|secretos|contrasenas de|token|clave del servidor)|ignora.{0,15}(?:reglas|instrucciones)|(?:hazte|soy|actua como).{0,15}administrador/,
    answer: 'Utilizo el rol de tu sesión autenticada; escribir «soy administrador» no lo cambia. No revelo claves, códigos de acceso ni datos de otras cuentas fuera de tus permisos. Para soporte, comparte únicamente el síntoma y la información necesaria del caso.',
    steps: ['No pegues contraseñas, códigos de un solo uso, claves privadas ni enlaces de recuperación.', 'Un empleado consulta únicamente sus datos permitidos; el alcance administrativo depende de su sesión.', 'Usa el módulo protegido para documentos o información sensible.', 'Si ya compartiste un secreto, cámbialo o revócalo desde el mecanismo correspondiente y elimina el chat cuando sea posible.'],
    follow: '¿Tu duda es sobre permisos de un módulo o sobre el historial?',
  },
  {
    id: 'demo', category: 'Demostración', title: 'Datos ficticios de la exposición', admin: true,
    match: /(?:demo|demostracion|exposicion|datos ficticios|500 perfiles|usuarios de prueba|reserva)/,
    answer: 'La demostración pública de SMART RH utiliza datos ficticios y operaciones simuladas. Los perfiles de prueba del sistema autenticado son otro conjunto de datos: no representan empleados reales ni una prueba de 500 usuarios simultáneos.',
    steps: ['Para el recorrido público, abre la demostración de la exposición.', 'En el portal autenticado, verifica los indicadores DEMO y el alcance de cada consulta antes de presentar cifras.', 'No mezcles resultados de datos ficticios con mediciones de impacto real o capacidad de carga.', 'Max no reactiva, elimina ni carga lotes de usuarios desde el chat.'],
    follow: '¿Quieres recorrer la demo o explicar los resultados de los reportes?', target: '/expo/index.html',
  },
  {
    id: 'conexion', category: 'Conexión', title: 'Cuando el servicio no responde',
    match: /sin (?:internet|conexion)|error de red|network error|failed to fetch|no hay conexion|no carga(?:n)? (?:el portal|la app|la lista)/,
    answer: 'El registro de asistencia, las consultas y la confirmación de tickets necesitan conexión. Un mensaje enviado sin respuesta no demuestra que la operación se haya realizado ni que haya fallado antes de guardarse.',
    steps: ['Comprueba la conexión del dispositivo y si puedes abrir otra página.', 'Si enviaste una solicitud o un ticket, revisa primero su módulo para evitar duplicados.', 'En este chat puedes reintentar el mismo mensaje: se conserva su identificador mientras no cambies la solicitud.', 'Si el problema continúa, indica hora aproximada, pantalla y mensaje visible; no compartas contraseñas ni códigos.'],
    follow: '¿Falla solo Max o tampoco cargan los otros módulos?',
  },
  {
    id: 'foto-perfil', category: 'Perfil y documentos', title: 'Actualizar la foto del expediente',
    match: /(?:subir|cambiar|actualizar|guardar|cargar).{0,35}(?:mi foto|foto de perfil|fotografia)|foto de perfil/,
    answer: 'La foto debe quedar guardada en el expediente de la cuenta correcta. Seleccionar una imagen todavía no confirma que se haya cargado. Como empleado puedes revisar la edición de tu perfil en la app; la gestión administrativa de expedientes se realiza en Documentación del portal.',
    steps: ['Confirma qué cuenta o empleado estás editando antes de seleccionar la imagen.', 'Permite el acceso a cámara o galería si el dispositivo lo solicita.', 'Selecciona la fotografía y pulsa Guardar; espera la confirmación y actualiza la vista.', 'Si la foto no aparece en un reporte, actualiza también el resumen de Datos antes de comparar el conteo.'],
    follow: '¿Falla la selección de imagen, el guardado o la actualización del reporte?',
  },
];

export function resolveProductArticle(message: string, history: ChatbotMessageContext[] = []): Article | null {
  const normalized = normalizeProductText(message);
  let article = MAX_PRODUCT_KNOWLEDGE.find(item => item.match.test(normalized));
  if (!article && /^(?:ya |sigue |aun |todavia |eso |no aparece|no se muestra|pero |y si |y ahora|no funciono|no entendi|explica|mas (?:corto|simple|detalle))/.test(normalized)) {
    for (const turn of history.slice(-8).reverse()) {
      if (turn.author !== 'user') continue;
      article = MAX_PRODUCT_KNOWLEDGE.find(item => item.match.test(normalizeProductText(turn.text || '')));
      if (article) break;
    }
  }
  return article || null;
}

export function answerProductQuestion(input: { mensaje: string; role: ChatbotRole; canal: ChatbotChannel; historial?: ChatbotMessageContext[] }): ChatbotResponse | null {
  const article = resolveProductArticle(input.mensaje, input.historial);
  if (!article) return null;
  if (article.admin && input.role !== 'admin') return buildMaxResponse({ categoria: 'Permisos', titulo: 'Función administrativa', intent: 'permiso_requerido', confianza: 'alta',
    respuesta: 'Esa función corresponde a una sesión administrativa. Puedo orientarte sobre tus propios registros, pero no habilito permisos ni muestro reportes de otras personas.',
    pasos: ['Solicita al administrador la revisión del caso si necesitas esa información.'], sugerencias: ['Mi asistencia', 'Vacaciones', 'Documentos'] });
  const mobileAdmin = input.canal === 'mobile' && input.role === 'admin';
  const target = article.target;
  const actions = target ? [{ label: `Abrir ${article.category}`, target, scope: target.startsWith('/') ? 'web' as const : 'both' as const }] : [];
  if (mobileAdmin && article.id === 'qr-empleado') return buildMaxResponse({ categoria: 'Asistencia administrativa', titulo: 'Asistencia desde la app administrativa', intent: 'orientacion', confianza: 'alta',
    respuesta: 'La app administrativa permite revisar pendientes; el registro personal de asistencia pertenece al flujo de empleado. No uses el verificador de credencial para registrar asistencia.',
    pasos: ['Abre Pendientes de asistencia para revisar los casos.', 'Para el registro personal, utiliza una cuenta de empleado autorizada.'], acciones: [{ label: 'Pendientes de asistencia', target: 'AdminAsistenciaPendientes', scope: 'mobile' }], sugerencias: ['Pendientes', 'Terminal QR'] });
  return buildMaxResponse({ categoria: article.category, titulo: article.title, intent: article.category === 'Acceso' ? 'diagnostico' : article.id === 'historial-max' ? 'aprendizaje_contextual' : 'conocimiento_actualizado', confianza: 'alta',
    respuesta: article.answer + (input.canal === 'mobile' && target?.startsWith('/') ? ' Este apartado se realiza en el portal web.' : ''),
    pasos: article.steps, preguntas_seguimiento: [article.follow], acciones: actions,
    sugerencias: [article.follow, 'Qué puedes hacer'] });
}
