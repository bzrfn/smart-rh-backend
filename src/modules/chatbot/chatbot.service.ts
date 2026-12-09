import {
  ChatbotChannel,
  ChatbotKnowledgeEntry,
  ChatbotMessageContext,
  ChatbotResponse,
  ChatbotRole,
} from './chatbot.types.js';
import { isMaxCreateRequest } from './max.support-flow.js';
import { buildMaxIntentMessage } from './max.context.js';
import {
  extractEmployeeLookup,
  isEmployeeDataIntent,
  shouldAskEmployeeIdentifier,
  type EmployeeLookup,
} from './max.entities.js';
import {
  isAdminInvitationIntent,
  isOperationalFlowIntent,
  isUserPermissionsIntent,
  resolveDirectEntryId,
} from './max.intent.js';
import {
  PROJECT_SAFE_OPERATIONAL_LINES,
} from './max.knowledge.js';
import { buildEmployeeWhereClause } from './max.employee-tools.js';
import { canQueryEmployeeData } from './max.policy.js';
import { buildMaxResponse } from './max.response.js';
import { filterSafeKnowledgeLines } from './max.security.js';
import { buildMaxTicketDescription } from './max.ticket-tools.js';
import { answerMissingPhotoQuery } from './max.photo-report.js';
import { answerProductQuestion } from './max.product-knowledge.js';
import { crearTicketSoporte } from '../soporte/soporte.service.js';
import { AppError } from '../../utils/AppError.js';
import { pool } from '../../config/db.js';

const ASSISTANT_NAME = 'Max';

const DEFAULT_SUGGESTIONS = [
  'Tengo un problema',
  'Vacaciones',
  'Asistencia',
  'Documentos',
];

const ADMIN_SUGGESTIONS = [
  'Tengo un problema',
  'Pendientes',
  'Incapacidades',
  'Asistencia',
];

const GREETING_WORDS = [
  'hola',
  'buen dia',
  'buenas',
  'que tal',
  'hey',
  'saludos',
];

const THANKS_WORDS = [
  'gracias',
  'muchas gracias',
  'te agradezco',
  'perfecto',
  'listo',
];

const PROBLEM_WORDS = [
  'problema',
  'error',
  'falla',
  'fallo',
  'no puedo',
  'no me deja',
  'no funciona',
  'no entiendo',
  'ayuda',
  'atorado',
  'atorada',
  'duda',
  'confundido',
  'confundida',
  'crear',
  'solicitar',
];

const DOMAIN_WORDS = [
  'smart rh',
  'portal',
  'app',
  'movil',
  'asistencia',
  'vacaciones',
  'incapacidad',
  'incapacidades',
  'credencial',
  'documentos',
  'nomina',
  'perfil',
  'usuarios',
  'permisos',
];

const LEARNING_WORDS = [
  'aprende',
  'aprendizaje',
  'inteligencia',
  'inteligente',
  'conversacional',
  'contexto',
  'mejorar',
  'mejora',
];

const KNOWLEDGE_BASE: ChatbotKnowledgeEntry[] = [
  {
    id: 'login-acceso',
    categoria: 'Acceso',
    titulo: 'Problemas para iniciar sesion',
    roles: ['all'],
    keywords: [
      'login',
      'iniciar sesion',
      'acceso',
      'credenciales',
      'codigo',
      'correo',
      'contrasena',
      'password',
      'credenciales incorrectas',
      'no puedo entrar',
    ],
    respuesta:
      'Entiendo. Si el acceso marca credenciales incorrectas o no avanza, revisa primero que estes usando el flujo correcto y que el backend sea el ambiente esperado. En portal administrativo debe pasar por codigo de acceso cuando aplique; en movil debe consumir la API configurada en EXPO_PUBLIC_API_URL.',
    pasos: [
      'Confirma que el correo este escrito completo y sin espacios.',
      'Verifica que la app o portal apunte a https://api.smart-rh.com.mx cuando estes validando produccion.',
      'Si estas en desarrollo local, confirma que el backend este levantado y que el celular alcance esa red.',
      'Si el error continua, levanta un ticket con el correo usado y la pantalla donde ocurre.',
    ],
    preguntas_seguimiento: [
      'El error aparece en portal o en app movil?',
      'Estas probando contra produccion o backend local?',
      'Te aparece codigo de acceso o falla antes de llegar ahi?',
    ],
    acciones: [
      {
        label: 'Abrir soporte',
        target: 'Soporte',
        scope: 'both',
      },
    ],
  },
  {
    id: 'asistencia-empleado',
    categoria: 'Asistencia',
    titulo: 'Consulta y registro de asistencia',
    roles: ['empleado', 'usuario', 'tecnico'],
    keywords: [
      'asistencia',
      'entrada',
      'salida',
      'qr',
      'registro',
      'jornada',
      'checador',
      'retardo',
      'faltas',
    ],
    respuesta:
      'Para asistencia puedes revisar historial, jornada semanal y registros de entrada o salida. Si el QR no funciona, conviene validar permiso de camara, vigencia del QR y conexion con la API antes de generar un reporte.',
    pasos: [
      'Abre Mi asistencia para revisar si ya existe registro del dia.',
      'Si vas a escanear QR, confirma permiso de camara y buena iluminacion.',
      'Si el QR esta vencido, solicita uno nuevo o espera a que la terminal lo regenere.',
      'Si existe registro pendiente, el administrador puede revisarlo desde Pendientes de asistencia.',
    ],
    preguntas_seguimiento: [
      'El problema es al escanear QR o al consultar historial?',
      'Te marca QR vencido, no autorizado o simplemente no responde?',
    ],
    acciones: [
      {
        label: 'Abrir asistencia',
        target: 'Asistencia',
        scope: 'both',
      },
      {
        label: 'Abrir calendario laboral',
        target: 'CalendarioLaboral',
        scope: 'both',
      },
    ],
  },
  {
    id: 'asistencia-admin',
    categoria: 'Asistencia administrativa',
    titulo: 'Pendientes de asistencia',
    roles: ['admin'],
    keywords: [
      'pendientes',
      'corregir asistencia',
      'aprobar asistencia',
      'rechazar asistencia',
      'revision asistencia',
      'justificar asistencia',
      'asistencia pendiente',
    ],
    respuesta:
      'Como administrador puedes revisar pendientes de asistencia, validar el caso, aprobar, rechazar o dejar seguimiento. Max puede orientarte sobre el flujo, pero los cambios se hacen desde la herramienta administrativa protegida por rol.',
    pasos: [
      'Entra a Pendientes de asistencia desde el panel admin movil o portal.',
      'Revisa empleado, fecha, tipo de registro y evidencia disponible.',
      'Aprueba solo si el registro corresponde a la jornada real.',
      'Rechaza o solicita correccion cuando falte evidencia o exista inconsistencia.',
    ],
    preguntas_seguimiento: [
      'Quieres revisar pendientes generales o un empleado especifico?',
      'El problema es aprobar, rechazar o que no carga la lista?',
    ],
    acciones: [
      {
        label: 'Pendientes de asistencia',
        target: 'AdminAsistenciaPendientes',
        scope: 'mobile',
      },
      {
        label: 'Modulo asistencia',
        target: '/portal/asistencia',
        scope: 'web',
      },
    ],
  },
  {
    id: 'calendario',
    categoria: 'Calendario laboral',
    titulo: 'Agenda mensual',
    roles: ['all'],
    keywords: [
      'calendario',
      'agenda',
      'mes',
      'eventos',
      'vacaciones calendario',
      'incapacidades calendario',
      'resumen mensual',
      'dia',
    ],
    respuesta:
      'El calendario laboral concentra asistencia, vacaciones e incapacidades. Sirve para entender que ocurre en un dia o en todo el mes sin revisar cada modulo por separado.',
    pasos: [
      'Selecciona el mes que quieres revisar.',
      'Toca un dia para ver sus eventos asociados.',
      'Usa el resumen mensual para distinguir asistencia, vacaciones e incapacidades.',
      'Si algo no aparece, revisa si el evento ya fue aprobado o si pertenece a otro periodo.',
    ],
    preguntas_seguimiento: [
      'Quieres revisar eventos de un dia o el resumen del mes?',
      'Buscas asistencia, vacaciones o incapacidades?',
    ],
    acciones: [
      {
        label: 'Abrir calendario laboral',
        target: 'CalendarioLaboral',
        scope: 'both',
      },
    ],
  },
  {
    id: 'vacaciones',
    categoria: 'Vacaciones',
    titulo: 'Solicitudes de vacaciones',
    roles: ['all'],
    keywords: [
      'vacaciones',
      'descanso',
      'dias disponibles',
      'solicitud vacaciones',
      'crear vacaciones',
      'periodo de vacaciones',
      'apartado vacaciones',
      'no entiendo vacaciones',
      'saldo',
      'periodo vacacional',
    ],
    respuesta:
      'En vacaciones puedes consultar dias disponibles, enviar solicitudes y dar seguimiento al estado. Si ya fueron aprobadas, tambien deben verse reflejadas en el calendario laboral.',
    pasos: [
      'Revisa tu saldo disponible antes de solicitar.',
      'Captura fechas de inicio y fin.',
      'Valida que no exista cruce con incapacidades u otro periodo aprobado.',
      'Da seguimiento al estado de la solicitud.',
    ],
    preguntas_seguimiento: [
      'Quieres consultar saldo o crear una solicitud?',
      'La solicitud no aparece o fue rechazada?',
    ],
    acciones: [
      {
        label: 'Abrir vacaciones',
        target: 'Vacaciones',
        scope: 'both',
      },
    ],
  },
  {
    id: 'incapacidades',
    categoria: 'Incapacidades',
    titulo: 'Incapacidades inteligentes',
    roles: ['all'],
    keywords: [
      'incapacidad',
      'incapacidades',
      'medica',
      'imss',
      'pdf',
      'comprobante',
      'validacion',
      'revisar incapacidad',
      'adjunto',
      'archivo',
    ],
    respuesta:
      'El modulo de incapacidades permite registrar una incapacidad, adjuntar comprobante y consultar validacion automatica. Si hay observaciones, el administrador debe revisar la informacion antes de aprobar o rechazar.',
    pasos: [
      'Confirma que el archivo adjunto sea legible y corresponda al empleado.',
      'Revisa fechas de inicio, fin y dias calculados.',
      'Consulta la validacion automatica para detectar inconsistencias.',
      'Si requiere seguimiento humano, crea ticket o solicita revision administrativa.',
    ],
    preguntas_seguimiento: [
      'El problema es al registrar, adjuntar archivo o revisar el resultado?',
      'La incapacidad aparece pendiente, aprobada, rechazada o con observaciones?',
    ],
    acciones: [
      {
        label: 'Abrir incapacidades',
        target: 'Incapacidades',
        scope: 'both',
      },
      {
        label: 'Revision admin',
        target: 'AdminIncapacidadesRevision',
        scope: 'mobile',
      },
    ],
  },
  {
    id: 'credencial',
    categoria: 'Credencial y documentos',
    titulo: 'Credencial laboral',
    roles: ['all'],
    keywords: [
      'credencial',
      'documentos',
      'contrato',
      'expediente',
      'qr credencial',
      'identificacion',
      'vigencia',
      'validar credencial',
    ],
    respuesta:
      'En documentos puedes consultar contrato, expediente y credencial laboral. La credencial digital incluye QR y vigencia; la validacion administrativa confirma identidad, usuario, estado y fecha de expiracion.',
    pasos: [
      'Abre Documentos para consultar credencial o expediente.',
      'Si eres admin, usa Verificar credencial QR para validar una credencial de empleado.',
      'Si marca vencida o invalida, solicita renovacion o revisa el estado del usuario.',
    ],
    preguntas_seguimiento: [
      'Quieres consultar tu credencial o verificar la de un empleado?',
      'El resultado fue valida, vencida, invalida o no autorizada?',
    ],
    acciones: [
      {
        label: 'Abrir documentos',
        target: 'Documentos',
        scope: 'both',
      },
      {
        label: 'Verificar credencial QR',
        target: 'VerificarCredencial',
        scope: 'mobile',
      },
    ],
  },
  {
    id: 'nomina',
    categoria: 'Nomina',
    titulo: 'Consulta de nomina',
    roles: ['all'],
    keywords: [
      'nomina',
      'pago',
      'recibo',
      'salario',
      'sueldo',
      'periodo',
      'comprobante de pago',
    ],
    respuesta:
      'En nomina puedes consultar periodos, pagos y registros economicos asociados a tu perfil. Si no ves informacion, puede depender de permisos, periodo cargado o datos administrativos pendientes.',
    pasos: [
      'Abre Nomina y revisa el periodo seleccionado.',
      'Confirma que tu usuario tenga permiso de nomina activo.',
      'Si falta un recibo, solicita revision administrativa con periodo y fecha de pago.',
    ],
    preguntas_seguimiento: [
      'No ves ningun recibo o falta un periodo especifico?',
      'Estas revisando como empleado o administrador?',
    ],
    acciones: [
      {
        label: 'Abrir nomina',
        target: 'Nomina',
        scope: 'both',
      },
    ],
  },
  {
    id: 'usuarios-admin',
    categoria: 'Usuarios y permisos',
    titulo: 'Invitar y administrar usuarios',
    roles: ['admin'],
    keywords: [
      'usuarios',
      'permisos',
      'roles',
      'activar usuario',
      'desactivar usuario',
      'admin',
      'administrador',
      'nuevo admin',
      'nuevo administrador',
      'agregar admin',
      'agregar un admin',
      'agregar administrador',
      'agregar un administrador',
      'crear admin',
      'crear administrador',
      'registrar administrador',
      'dar de alta administrador',
      'invitar admin',
      'invitar administrador',
      'invitar a un administrador',
      'invitar usuario',
      'invitacion',
      'inivtacion',
      'enviar invitacion',
      'enviarle su invitacion',
      'mandar invitacion',
      'mandarle invitacion',
      'correo administrador',
      'crud usuarios',
    ],
    respuesta:
      'Usuarios y permisos permite crear o invitar usuarios, asignar rol, activar o desactivar modulos y ajustar accesos administrativos sin modificar datos innecesarios de la cuenta.',
    pasos: [
      'En el portal web abre Usuarios y permisos desde el menu administrativo.',
      'Si es usuario nuevo, usa Nuevo usuario, Crear usuario o Enviar invitacion, segun el boton disponible.',
      'Si el usuario ya existe, abre su detalle y modifica solo rol o modulos necesarios.',
      'Para un nuevo administrador, asigna rol admin y valida que los modulos habilitados correspondan a su responsabilidad.',
      'Guarda cambios o envia la invitacion y verifica que el estado quede pendiente, invitado o activo segun el flujo.',
      'Pide al usuario cerrar sesion y volver a entrar si el permiso no se refleja al instante.',
    ],
    preguntas_seguimiento: [
      'Ya tienes el correo del nuevo administrador?',
      'Quieres darle acceso admin completo o solo a algunos modulos?',
      'Te aparece el boton de crear usuario o el de enviar invitacion?',
    ],
    acciones: [
      {
        label: 'Usuarios y permisos',
        target: 'AdminUsuarios',
        scope: 'mobile',
      },
      {
        label: 'Usuarios en portal',
        target: '/portal/usuarios',
        scope: 'web',
      },
    ],
  },
  {
    id: 'soporte',
    categoria: 'Soporte',
    titulo: 'Tickets de soporte',
    roles: ['all'],
    keywords: [
      'soporte',
      'ticket',
      'ayuda',
      'problema',
      'error',
      'incidencia',
      'no puedo',
      'reporte',
      'seguimiento',
    ],
    respuesta:
      'Primero revisamos el caso con pasos concretos. Si despues de intentar el diagnostico no queda resuelto, Max puede crear un ticket con el contexto de la conversacion para que soporte o administracion lo revise.',
    pasos: [
      'Describe que estabas intentando hacer.',
      'Indica si ocurrio en portal o app movil.',
      'Agrega el mensaje exacto de error si existe.',
      'Si no se resuelve con el diagnostico, crea el ticket para dejar evidencia y seguimiento.',
    ],
    preguntas_seguimiento: [
      'Quieres que cree un ticket con esta conversacion?',
      'El problema bloquea tu trabajo o solo es una duda?',
    ],
    acciones: [
      {
        label: 'Abrir soporte',
        target: 'Soporte',
        scope: 'both',
      },
    ],
  },
  {
    id: 'terminal-admin',
    categoria: 'Terminal de asistencia',
    titulo: 'Terminal separada del flujo admin movil',
    roles: ['admin'],
    keywords: [
      'terminal',
      'terminal asistencia',
      'autorizacion terminal',
      'qr terminal',
      'autorizar terminal',
    ],
    respuesta:
      'La Terminal de Asistencia es un flujo separado. Se autoriza desde el portal administrativo y no debe mezclarse con herramientas administrativas moviles ni con la verificacion de credenciales.',
    pasos: [
      'Abre Autorizar Terminal en el portal.',
      'Valida que el dispositivo y codigo correspondan a la terminal esperada.',
      'Autoriza solo terminales controladas por la empresa.',
      'Si la terminal no carga, revisa conexion y sesion autorizada.',
    ],
    preguntas_seguimiento: [
      'Necesitas autorizar una terminal o resolver un error de la terminal?',
      'La terminal muestra codigo de autorizacion o pantalla en blanco?',
    ],
    acciones: [
      {
        label: 'Autorizar terminal',
        target: '/portal/terminal-autorizacion',
        scope: 'web',
      },
    ],
  },
];

function normalizeText(value?: string | null) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function compactText(value?: string | null) {
  return normalizeText(value).replace(/\s+/g, ' ');
}

function normalizeChannel(value?: string | null): ChatbotChannel {
  const channel = normalizeText(value);

  if (['mobile', 'movil', 'app', 'ios', 'android'].includes(channel)) {
    return 'mobile';
  }

  return 'web';
}

function normalizeRole(role?: string | null): ChatbotRole {
  const value = normalizeText(role);

  if (value === 'admin') return 'admin';
  if (value === 'tecnico') return 'tecnico';
  if (value === 'usuario') return 'usuario';

  return 'empleado';
}

function canUseEntry(entry: ChatbotKnowledgeEntry, role: ChatbotRole) {
  return entry.roles.includes('all') || entry.roles.includes(role);
}

function hasAny(message: string, words: string[]) {
  return words.some((word) => message.includes(normalizeText(word)));
}

function getSuggestions(role: ChatbotRole) {
  return role === 'admin'
    ? ADMIN_SUGGESTIONS
    : DEFAULT_SUGGESTIONS;
}

const knowledgeSearchCache = new Map<string, string>();
function buildSearchText(entry: ChatbotKnowledgeEntry) {
  const existing = knowledgeSearchCache.get(entry.id);
  if (existing) return existing;
  const result = [
    entry.categoria,
    entry.titulo,
    entry.respuesta,
    ...entry.keywords,
    ...entry.pasos,
  ]
    .map(normalizeText)
    .join(' ');
  knowledgeSearchCache.set(entry.id, result);
  return result;
}

function scoreEntry(entry: ChatbotKnowledgeEntry, message: string) {
  const searchable = buildSearchText(entry);
  let score = 0;

  for (const keyword of entry.keywords) {
    const normalizedKeyword = normalizeText(keyword);

    if (normalizedKeyword && message.includes(normalizedKeyword)) {
      score += normalizedKeyword.length > 10 ? 6 : 3;
    }
  }

  const words = message.split(/\s+/).filter((word) => word.length >= 4);

  for (const word of words) {
    if (searchable.includes(word)) {
      score += 1;
    }
  }

  if (entry.id === resolveDirectEntryId(message)) {
    score += 80;
  }

  if (hasAny(message, PROBLEM_WORDS) && !resolveDirectEntryId(message)) {
    score += entry.id === 'soporte' ? 2 : 0;
  }

  return score;
}

function confidenceFromScore(score: number): ChatbotResponse['confianza'] {
  if (score >= 18) return 'alta';
  if (score >= 9) return 'media';
  return 'baja';
}

function buildConversationResponse(
  role: ChatbotRole,
  message: string,
  channel: ChatbotChannel
): ChatbotResponse | null {
  if (/^(?:muchas\s+)?(?:gracias|te agradezco|perfecto|listo)(?:\s+max)?[!.\s]*$/.test(message)) {
    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Conversacion',
      titulo: 'Seguimos atentos',
      intent: 'agradecimiento',
      confianza: 'alta',
      respuesta:
        'Con gusto. Me quedo contigo por si quieres revisar otro punto. Si algo no queda claro, seguimos desde lo que ya me contaste para no empezar de cero.',
      pasos: [],
      preguntas_seguimiento: [
        'Quieres revisar otro tema?',
        channel === 'mobile'
          ? 'Seguimos con algo de la app movil?'
          : 'Seguimos con algo del portal web?',
      ],
      acciones: [
        {
          label: 'Abrir soporte',
          target: 'Soporte',
          scope: 'both',
        },
      ],
      sugerencias: getSuggestions(role),
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (/(?:aprend|aprendizaje|memoria|contexto).{0,45}(?:conversa|max|automatic)|(?:max|puedes).{0,25}(?:aprend|recordar)/.test(message)) {
    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Conversacion',
      titulo: 'Contexto de la conversacion',
      intent: 'aprendizaje_contextual',
      confianza: 'alta',
      respuesta:
        'Max usa el contexto reciente de la conversacion y conocimiento funcional versionado para orientar el siguiente paso. No me entreno automaticamente con mensajes ni aprendo navegando por internet. Puedo consultar datos autorizados cuando el servicio está disponible; no cambio permisos ni apruebo solicitudes desde el chat.',
      pasos: [],
      preguntas_seguimiento: [
        'Que intentabas hacer exactamente?',
        channel === 'mobile'
          ? 'En que pantalla de la app estabas?'
          : 'En que pantalla del portal estabas?',
        'Que resultado esperabas ver?',
      ],
      acciones: [],
      sugerencias: getSuggestions(role),
      requiere_escalamiento: false,
      puede_crear_ticket: true,
    };
  }

  const looksLikeGreeting =
    hasAny(message, GREETING_WORDS) &&
    !hasAny(message, PROBLEM_WORDS) &&
    !hasAny(message, DOMAIN_WORDS);

  if (looksLikeGreeting) {
    const channelQuestion =
      channel === 'mobile'
        ? 'En que pantalla de la app estas?'
        : 'En que pantalla del portal estas?';

    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Conversacion',
      titulo: 'Max, asistente interno',
      intent: 'saludo',
      confianza: 'alta',
      respuesta:
        channel === 'mobile'
          ? 'Hola, soy Max. Estoy contigo desde la app movil. Escribeme el problema como te salga: que intentabas hacer, que viste en pantalla o que se sintio raro. Yo lo ordeno y lo revisamos paso a paso.'
          : 'Hola, soy Max. Estoy contigo en el portal web. Escribeme el problema como te salga: que intentabas hacer, que viste en pantalla o que se sintio raro. Yo lo ordeno y lo revisamos paso a paso.',
      pasos: [],
      preguntas_seguimiento: [
        'Que quieres resolver ahora?',
        channelQuestion,
        'Te aparece algun mensaje de error?',
      ],
      acciones: [],
      sugerencias: getSuggestions(role),
      requiere_escalamiento: false,
      puede_crear_ticket: true,
    };
  }

  return null;
}

function buildNaturalAnswer(
  entry: ChatbotKnowledgeEntry,
  isProblem: boolean,
  confidence: ChatbotResponse['confianza'],
  channel: ChatbotChannel,
  message: string
) {
  const channelLabel = channel === 'mobile' ? 'app movil' : 'portal web';
  const interfaceUncertainty = /boton|pantalla|no aparece|no encuentro|no veo|donde esta|donde entro|como aparece/.test(
    message
  );
  const moduleClosing = interfaceUncertainty
    ? ' Si el nombre del boton cambia en tu pantalla, dime el texto exacto y lo aterrizamos.'
    : '';

  if (entry.id === 'usuarios-admin') {
    if (isAdminInvitationIntent(message)) {
      return `Si. Para invitar a un nuevo administrador desde ${channelLabel}, entra a Usuarios y permisos, registra sus datos base, asigna rol admin, revisa los modulos habilitados y envia la invitacion. No lo mandaria a soporte salvo que el correo no llegue, el boton no aparezca o el usuario quede bloqueado. ${moduleClosing}`;
    }

    if (isUserPermissionsIntent(message)) {
      return `Para cambiar permisos sin afectar la cuenta, no recrees al usuario: localizalo en Usuarios y permisos, abre su detalle, ajusta solo rol o modulos necesarios, guarda y valida con un nuevo inicio de sesion si el cambio no se refleja.${moduleClosing}`;
    }
  }

  if (entry.id === 'incapacidades') {
    if (/no le aparece|no aparece|aparezca|no ve|no sale/.test(message)) {
      return `Primero validaria si la incapacidad existe, si quedo asociada al empleado correcto y si su estado permite verla desde ${channelLabel}. Despues revisaria comprobante, fechas y observaciones de validacion antes de levantar ticket.${moduleClosing}`;
    }

    if (/aprob|rechaz|revision|revisar/.test(message)) {
      return `Para aprobar o rechazar una incapacidad desde ${channelLabel}, revisa la solicitud pendiente, valida comprobante y fechas, lee observaciones automaticas y deja una decision con comentario administrativo. No mezcles este flujo con la busqueda general de empleado.${moduleClosing}`;
    }

    return `Para incapacidades, separa el caso en registro, comprobante, validacion y revision administrativa. Desde ${channelLabel} revisa estado, fechas, empleado y observaciones antes de decidir el siguiente paso.${moduleClosing}`;
  }

  if (entry.id === 'asistencia-admin') {
    if (/aprobar|rechazar|pendiente|pendientes/.test(message)) {
      return `Para pendientes de asistencia, valida empleado, fecha, tipo de registro y evidencia antes de decidir. Aprueba solo registros consistentes con la jornada real; si falta evidencia, rechaza o pide correccion administrativa.${moduleClosing}`;
    }

    return `En asistencia administrativa, separa consulta de historial, pendientes y correcciones. Desde ${channelLabel}, empieza por identificar empleado, fecha y tipo de registro antes de aprobar o rechazar algo.${moduleClosing}`;
  }

  if (entry.id === 'asistencia-empleado') {
    if (/qr|escanear|camara|cámara|vencido|vencida/.test(message)) {
      return `Para registrar asistencia con QR desde ${channelLabel}, primero confirma permiso de camara, QR vigente y conexion. Si el QR vencio o no responde, no conviene insistir: genera o solicita un QR vigente y valida que la terminal este autorizada.${moduleClosing}`;
    }

    return `Para revisar asistencia como empleado, consulta primero el historial del dia: entrada, salida, estado y jornada. Si falta un registro, el siguiente paso es revisar si quedo pendiente para validacion administrativa.${moduleClosing}`;
  }

  if (entry.id === 'credencial') {
    if (/validar|verificar|qr/.test(message)) {
      return `Para validar una credencial desde ${channelLabel}, usa el verificador administrativo de QR, confirma que el usuario este activo y revisa vigencia. Si marca vencida o invalida, el siguiente paso es renovar credencial o revisar estado del empleado.${moduleClosing}`;
    }

    if (/contrato|cargado|pdf/.test(message)) {
      return `Para revisar contrato cargado desde ${channelLabel}, abre Documentos o el expediente del empleado, valida que exista PDF de contrato, estado vigente y coincidencia con el usuario correcto. Si no aparece, revisa si el contrato fue generado pero no asociado al expediente.${moduleClosing}`;
    }

    return `Para credencial, contrato o documentos, primero define si quieres consultar expediente, revisar contrato PDF o validar QR. Max debe guiarte por el flujo visible y no exponer detalles tecnicos internos.${moduleClosing}`;
  }

  if (entry.id === 'vacaciones') {
    if (/saldo|dias disponibles|disponibles/.test(message)) {
      return `Para revisar vacaciones, empieza por el saldo disponible y despues valida solicitudes recientes. Si el saldo no cuadra, compara periodos aprobados, dias solicitados y eventos reflejados en calendario.${moduleClosing}`;
    }

    if (/solicit|crear|pedir/.test(message)) {
      return `Para solicitar vacaciones desde ${channelLabel}, revisa saldo, captura fechas, valida cruces con incapacidades u otros periodos y envia la solicitud. Despues da seguimiento al estado para saber si quedo pendiente, aprobada o rechazada.${moduleClosing}`;
    }

    return `Vacaciones se revisa en tres capas: saldo disponible, solicitudes por estado y cruces en calendario laboral. Ese orden evita aprobar o diagnosticar con datos incompletos.${moduleClosing}`;
  }

  if (entry.id === 'nomina') {
    if (/no aparece|falta|no veo|recibo/.test(message)) {
      return `Si falta un recibo de nomina, revisa primero periodo, permiso del usuario y si el registro ya fue cargado administrativamente. Para reportarlo, conviene indicar empleado, periodo y fecha de pago esperada.${moduleClosing}`;
    }

    return `Para consultar nomina desde ${channelLabel}, abre el modulo, selecciona periodo y revisa estado, total y recibo disponible. Si el usuario no ve nomina, normalmente se valida permiso, periodo cargado o datos administrativos pendientes.${moduleClosing}`;
  }

  if (entry.id === 'calendario') {
    return `El calendario laboral sirve como vista consolidada: asistencia, vacaciones e incapacidades por mes y dia. Si algo no aparece ahi, el diagnostico correcto es revisar el modulo origen y confirmar que el evento este aprobado o registrado en el periodo correcto.${moduleClosing}`;
  }

  if (entry.id === 'terminal-admin') {
    return `La terminal de asistencia es un flujo controlado para registrar QR desde un dispositivo autorizado. No se mezcla con asistencia movil del empleado ni con verificacion de credenciales; primero valida codigo, dispositivo y sesion autorizada.${moduleClosing}`;
  }

  const intro = isProblem
    ? 'Te entiendo. Vamos por partes y lo resolvemos desde el flujo correcto.'
    : 'Revisemos ese flujo.';

  const channelContext =
    channel === 'mobile'
      ? ' Estoy tomando en cuenta que escribes desde la app movil.'
      : ' Estoy tomando en cuenta que escribes desde el portal web.';

  const closing =
    confidence === 'baja'
      ? ' Si despues de revisar estos datos no queda claro, dejamos un ticket con el contexto completo.'
      : moduleClosing;

  return `${intro} ${entry.respuesta}${channelContext}${closing}`;
}

function buildOperationalSteps(
  entry: ChatbotKnowledgeEntry,
  message: string,
  channel: ChatbotChannel
) {
  if (entry.id === 'usuarios-admin' && isUserPermissionsIntent(message) && !isAdminInvitationIntent(message)) {
    return adaptSteps([
      'Abre Usuarios y permisos desde el menu administrativo.',
      'Busca el usuario existente por nombre o correo y entra a su detalle.',
      'Modifica solo el rol o los modulos que necesita; no recrees la cuenta.',
      'Guarda cambios y pide cerrar sesion si el permiso no se refleja.',
    ], channel);
  }

  if (entry.id === 'incapacidades' && /aprob|rechaz/.test(message)) {
    return adaptSteps([
      'Abre Incapacidades y filtra las solicitudes pendientes.',
      'Selecciona la incapacidad y revisa empleado, fechas, dias calculados y comprobante.',
      'Lee la validacion automatica y observaciones antes de decidir.',
      'Aprueba si todo coincide o rechaza dejando el motivo administrativo.',
    ], channel);
  }

  if (entry.id === 'incapacidades' && /no le aparece|no aparece|aparezca|no ve|no sale/.test(message)) {
    return adaptSteps([
      'Busca si la incapacidad fue registrada para el empleado correcto.',
      'Confirma que el comprobante PDF quedo adjunto y legible.',
      'Revisa estado, fechas y observaciones de validacion.',
      'Si existe pero no se muestra, documenta usuario, folio y pantalla para soporte.',
    ], channel);
  }

  if (entry.id === 'asistencia-admin') {
    return adaptSteps([
      'Abre Pendientes de asistencia o el modulo de Asistencia administrativa.',
      'Filtra por empleado, fecha o estado pendiente.',
      'Valida tipo de registro, evidencia y consistencia con la jornada.',
      'Aprueba, rechaza o solicita correccion dejando criterio administrativo.',
    ], channel);
  }

  if (entry.id === 'asistencia-empleado' && /qr|escanear|camara|cámara|vencido|vencida/.test(message)) {
    return adaptSteps([
      'Abre Mi asistencia y confirma permiso de camara.',
      'Escanea un QR vigente y con buena iluminacion.',
      'Verifica que el registro del dia se actualice como entrada o salida.',
      'Si el QR vencio o no responde, solicita uno nuevo o valida terminal autorizada.',
    ], channel);
  }

  if (entry.id === 'credencial' && /validar|verificar|qr/.test(message)) {
    return adaptSteps([
      'Abre el verificador de credencial QR desde herramientas administrativas.',
      'Escanea o captura el QR de la credencial del empleado.',
      'Valida nombre, estado del usuario, vigencia y coincidencia con contrato activo.',
      'Si aparece vencida o invalida, solicita renovacion antes de aceptarla.',
    ], channel);
  }

  if (entry.id === 'credencial' && /contrato|cargado|pdf/.test(message)) {
    return adaptSteps([
      'Abre Documentos o el expediente del empleado.',
      'Revisa si existe contrato PDF asociado al usuario.',
      'Confirma estado del contrato, vigencia y coincidencia con el empleado correcto.',
      'Si no aparece, valida si fue generado pero no asociado al expediente.',
    ], channel);
  }

  if (entry.id === 'vacaciones') {
    return adaptSteps([
      'Abre Vacaciones y revisa dias disponibles.',
      'Consulta solicitudes recientes y su estado.',
      'Valida que no haya cruce con incapacidades u otros periodos.',
      'Si el saldo no cuadra, compara el calendario laboral y solicitudes aprobadas.',
    ], channel);
  }

  if (entry.id === 'nomina') {
    return adaptSteps([
      'Abre Nomina y selecciona el periodo correcto.',
      'Revisa estado, total y recibo disponible.',
      'Confirma que el usuario tenga permiso de nomina activo.',
      'Si falta un periodo, reporta empleado, periodo y fecha de pago esperada.',
    ], channel);
  }

  if (entry.id === 'calendario') {
    return adaptSteps([
      'Abre Calendario laboral.',
      'Selecciona mes y dia a revisar.',
      'Identifica si el evento viene de asistencia, vacaciones o incapacidades.',
      'Si falta informacion, revisa el modulo origen y el estado del evento.',
    ], channel);
  }

  if (entry.id === 'terminal-admin') {
    return adaptSteps([
      'Abre Autorizar Terminal desde el portal administrativo.',
      'Valida codigo, dispositivo y sesion de la terminal.',
      'Autoriza solo equipos controlados por la empresa.',
      'Si no carga, revisa conexion, sesion y codigo vigente.',
    ], channel);
  }

  return adaptSteps(entry.pasos, channel);
}

function adaptFollowUpQuestions(
  questions: string[],
  channel: ChatbotChannel
) {
  return questions
    .filter((item) => !/portal o app movil/i.test(item))
    .map((item) => {
      if (channel === 'mobile') {
        return item.replace(/portal web|portal|app movil/gi, 'app movil');
      }

      return item.replace(/app movil|movil/gi, 'portal web');
    });
}

function adaptSteps(steps: string[], channel: ChatbotChannel) {
  return steps
    .filter((item) => !/portal o app movil/i.test(item))
    .map((item) => {
      if (channel === 'mobile') {
        return item.replace(/portal web|portal|app movil/gi, 'app movil');
      }

      return item.replace(/app movil|movil/gi, 'portal web');
    });
}

function buildUnauthorizedAdminResponse(role: ChatbotRole): ChatbotResponse {
  return {
    asistente: ASSISTANT_NAME,
    categoria: 'Permisos',
    titulo: 'Funcion administrativa restringida',
    intent: 'permiso_admin',
    confianza: 'alta',
    respuesta:
      'Esa accion corresponde a herramientas administrativas. Tu sesion actual no tiene rol admin, por eso Max no debe guiarte a cambiar usuarios, permisos o revisiones administrativas.',
    pasos: [
      'Si necesitas esa accion, solicita apoyo a un administrador.',
      'Si tu cuenta deberia ser admin, pide que revisen tu rol y vuelve a iniciar sesion.',
      'No compartas credenciales para saltar permisos.',
    ],
    preguntas_seguimiento: [
      'Quieres que te explique que puede hacer tu rol actual?',
      'Quieres crear un ticket para solicitar revision de permisos?',
    ],
    acciones: [
      {
        label: 'Abrir soporte',
        target: 'Soporte',
        scope: 'both',
      },
    ],
    sugerencias: getSuggestions(role),
    requiere_escalamiento: true,
    puede_crear_ticket: true,
  };
}

function buildFallbackResponse(
  role: ChatbotRole,
  channel: ChatbotChannel
): ChatbotResponse {
  return {
    asistente: ASSISTANT_NAME,
    categoria: 'Soporte',
    titulo: 'Necesito un poco mas de contexto',
    intent: 'aclaracion',
    confianza: 'baja',
    respuesta:
      channel === 'mobile'
        ? 'Te leo desde la app movil. Para ayudarte bien, dime que intentabas hacer dentro de la pantalla actual y que parte no quedo clara. Primero lo resolvemos con pasos; si despues no queda solucionado, entonces puedo ayudarte a dejar un ticket con contexto.'
        : 'Te leo desde el portal web. Para ayudarte bien, dime que intentabas hacer dentro de la pantalla actual y que parte no quedo clara. Primero lo resolvemos con pasos; si despues no queda solucionado, entonces puedo ayudarte a dejar un ticket con contexto.',
    pasos:
      channel === 'mobile'
        ? [
            'Dime el nombre de la pantalla o apartado donde estas.',
            'Describe que intentabas hacer y en que paso te atoraste.',
            'Si aparece un mensaje de error, escribelo tal cual.',
            'Si con esos pasos no se resuelve, cerramos el caso creando un ticket con contexto.',
          ]
        : [
            'Dime el nombre de la pantalla o apartado donde estas.',
            'Describe que intentabas hacer y en que paso te atoraste.',
            'Si aparece un mensaje de error, escribelo tal cual.',
            'Si con esos pasos no se resuelve, cerramos el caso creando un ticket con contexto.',
          ],
    preguntas_seguimiento: [
      'En que pantalla ocurrio?',
      'Que esperabas que pasara y que paso realmente?',
      'Quieres crear un ticket con esta informacion?',
    ],
    acciones: [

    ],
    sugerencias: getSuggestions(role),
    requiere_escalamiento: true,
    puede_crear_ticket: true,
  };
}

function isTicketRequestMessage(message: string) {
  return isMaxCreateRequest(message) || /crear.*ticket|levantar.*ticket|abrir.*ticket|ticket.*contexto|no pude resolver|no se resolvio|sigue igual|no quedo|no funciono|no lo pude resolver/.test(message);
}

function isAffirmativeMessage(message: string) {
  return /^(si|sí|va|ok|dale|adelante|confirmo|confirmado|crealo|créalo|hazlo|de acuerdo|correcto)$/.test(message.trim());
}

function hasRecentTicketOffer(historial?: ChatbotMessageContext[]) {
  return (historial || [])
    .slice(-6)
    .some((item) =>
      /crear ticket|ticket con contexto|quieres que cree|quieres crear|puedo crear un ticket|crear_ticket/i.test(
        item.text || ''
      )
    );
}

function hasRecentTicketConfirmation(historial?: ChatbotMessageContext[]) {
  return (historial || [])
    .slice(-8)
    .some((item) =>
      item.author === 'assistant' &&
      /cree el ticket con folio|creé el ticket con folio|envie la consulta a soporte|envié la consulta a soporte|ticket con folio/i.test(
        item.text || ''
      )
    );
}

const MODULE_DETECTORS = [
  {
    module: 'Usuarios y permisos',
    pattern: /usuario|usuarios|permiso|permisos|admin|administrador|invitacion|invitar/,
  },
  {
    module: 'Incapacidades',
    pattern: /incapacidad|incapacidades|imss|comprobante/,
  },
  {
    module: 'Asistencia',
    pattern: /asistencia|pendiente|pendientes|entrada|salida|checador/,
  },
  {
    module: 'Credencial y documentos',
    pattern: /credencial|documento|documentos|contrato|expediente|qr/,
  },
  {
    module: 'Vacaciones',
    pattern: /vacacion|vacaciones/,
  },
  {
    module: 'Nomina',
    pattern: /nomina|nómina|pago|recibo|salario|sueldo/,
  },
  {
    module: 'Calendario laboral',
    pattern: /calendario|agenda|evento|eventos|mes|dia|día/,
  },
  {
    module: 'Terminal de asistencia',
    pattern: /terminal|autorizar terminal|codigo terminal|código terminal/,
  },
];

function detectModuleFromText(value: string) {
  return MODULE_DETECTORS.find((item) => item.pattern.test(value))?.module || 'Soporte';
}

function isTicketLifecycleMessage(value: string) {
  return isTicketRequestMessage(value) || isAffirmativeMessage(value);
}

function summarizeConversationForTicket(
  message: string,
  historial: ChatbotMessageContext[] | undefined,
  channel: ChatbotChannel
) {
  const userMessages = (historial || [])
    .filter((item) => item.author !== 'assistant')
    .map((item) => compactText(item.text))
    .filter(Boolean)
    .filter((item) => !isTicketLifecycleMessage(item))
    .slice(-6);
  const messageText = compactText(message);
  const allMessages = [...userMessages, messageText]
    .filter(Boolean)
    .filter((item) => !isTicketLifecycleMessage(item));
  const moduleHits = allMessages
    .map((item) => ({
      module: detectModuleFromText(item),
      text: item,
    }))
    .filter((item) => item.module !== 'Soporte');
  const latestModule = moduleHits[moduleHits.length - 1]?.module || 'Soporte';
  const otherModules = Array.from(
    new Set(moduleHits.map((item) => item.module).filter((item) => item !== latestModule))
  );
  const summaryMessages = (latestModule === 'Soporte'
    ? allMessages
    : moduleHits
        .filter((item) => item.module === latestModule)
        .map((item) => item.text)
  ).slice(-3);
  const joined = summaryMessages
    .filter(Boolean)
    .join(' | ');
  const channelLabel = channel === 'mobile' ? 'app movil' : 'portal web';
  const ambiguityNote = otherModules.length
    ? ` Tambien se hablaron antes otros temas (${otherModules.join(', ')}); uso el ultimo tema operativo para no mezclar el ticket.`
    : '';

  return {
    module: latestModule,
    channelLabel,
    summary:
      `${joined || 'El usuario solicito seguimiento desde Max, pero no hay suficiente detalle operativo en el historial.'}${ambiguityNote}`,
  };
}

function buildTicketAlreadyCreatedResponse(
  role: ChatbotRole,
  channel: ChatbotChannel
): ChatbotResponse {
  return {
    asistente: ASSISTANT_NAME,
    categoria: 'Soporte',
    titulo: 'Ticket ya creado',
    intent: 'ticket_contexto_ya_creado',
    confianza: 'alta',
    respuesta:
      channel === 'mobile'
        ? 'Ese ticket ya quedo creado con el contexto de la app movil. Si quieres revisar otro tema, seguimos en este chat o puedes iniciar uno nuevo.'
        : 'Ese ticket ya quedo creado con el contexto del portal web. Si quieres revisar otro tema, seguimos en este chat o puedes iniciar uno nuevo.',
    pasos: [
      'El folio ya fue confirmado por Max en esta conversacion.',
      'No creo otro ticket con el mismo contexto para evitar duplicados.',
      'Para otro problema, inicia nuevo chat o cuentame el nuevo caso.',
    ],
    preguntas_seguimiento: [
      'Quieres revisar otro tema?',
      'Quieres iniciar un nuevo chat?',
    ],
    acciones: [],
    sugerencias: getSuggestions(role),
    requiere_escalamiento: false,
    puede_crear_ticket: false,
  };
}

function buildTicketContextResponse(
  role: ChatbotRole,
  channel: ChatbotChannel,
  message: string,
  historial?: ChatbotMessageContext[],
  confirmed = false
): ChatbotResponse {
  const ticketContext = summarizeConversationForTicket(
    message,
    historial,
    channel
  );

  return {
    asistente: ASSISTANT_NAME,
    categoria: 'Soporte',
    titulo: confirmed ? 'Confirmacion de ticket' : 'Ticket con contexto preparado',
    intent: confirmed
      ? 'confirmacion_ticket_contexto'
      : 'preparar_ticket_contexto',
    confianza: 'alta',
    respuesta: confirmed
      ? 'Si. Ya tengo el contexto suficiente para continuar con el ticket sin volver a pedirte todo desde cero.'
      : 'Si. Puedo ayudarte a levantar el ticket con el contexto reciente de la conversacion. Antes de crearlo, dejo el resumen ordenado para que se envie con informacion util.',
    pasos: [
      `Canal detectado: ${ticketContext.channelLabel}.`,
      `Modulo probable: ${ticketContext.module}.`,
      `Resumen operativo: ${ticketContext.summary}.`,
      'Siguiente paso: confirma la creacion del ticket o usa el boton Crear ticket con contexto.',
    ],
    preguntas_seguimiento: [
      'Quieres crear el ticket ahora?',
      'Quieres agregar algun detalle antes de enviarlo?',
    ],
    acciones: [
      {
        label: 'Crear ticket con contexto',
        target: 'Soporte',
        scope: 'both',
      },
    ],
    sugerencias: getSuggestions(role),
    requiere_escalamiento: true,
    puede_crear_ticket: true,
  };
}

type ChatbotRuntimeRequest = {
  role?: string | null;
  mensaje?: string | null;
  historial?: ChatbotMessageContext[];
  canal?: string | null;
  usuarioId?: number | null;
};




function isProjectKnowledgeIntent(message: string) {
  return hasAny(message, [
    'que sabes del proyecto',
    'informacion del proyecto',
    'rutas',
    'endpoints',
    'modulos',
    'arquitectura',
    'tecnologias',
    'stack',
    'funcionalidades',
    'como esta hecho',
    'mapa del sistema',
  ]);
}

function buildProjectKnowledgeResponse(
  role: ChatbotRole,
  channel: ChatbotChannel,
  currentMessage = ''
): ChatbotResponse {
  const technicalIntent =
    role === 'admin' &&
    /diagnostico tecnico|debug|arquitectura interna|revision tecnica|infraestructura|stack tecnico/i.test(currentMessage);

  const safeTechnicalSummary = [
    'Uso internamente el mapa tecnico del proyecto para diagnosticar, pero no expongo identificadores internos, secretos ni detalles de infraestructura en una conversacion operativa.',
    'Para revisar un problema tecnico, dime el modulo afectado, el sintoma visible y el rol con el que ocurrio.',
    'Si necesitas trazabilidad tecnica formal, conviene levantar una tarea interna con evidencias y logs controlados.',
  ];

  return buildMaxResponse({
    categoria: 'Conocimiento del proyecto',
    titulo: 'Mapa funcional SMART RH',
    intent: technicalIntent ? 'diagnostico_tecnico_seguro' : 'conocimiento_operativo',
    confianza: 'alta',
    respuesta:
      channel === 'mobile'
        ? 'Tengo contexto funcional de SMART RH y se que estas consultando desde la app movil. Te voy a guiar por flujos visibles y permisos, sin exponer informacion tecnica interna.'
        : 'Tengo contexto funcional de SMART RH y se que estas consultando desde el portal web. Te voy a guiar por flujos visibles y permisos, sin exponer informacion tecnica interna.',
    pasos: technicalIntent ? safeTechnicalSummary : PROJECT_SAFE_OPERATIONAL_LINES,
    preguntas_seguimiento: [
      'Que modulo quieres revisar?',
      'Que rol estas usando en este momento?',
      'Quieres un flujo operativo o un diagnostico seguro del problema?',
    ],
    acciones: [],
    sugerencias: [
      'Usuarios',
      'Asistencia',
      'Incapacidades',
      'Empleado',
    ],
    requiere_escalamiento: false,
    puede_crear_ticket: false,
  });
}

function safeText(value: unknown, fallback = 'No registrado') {
  const text = String(value ?? '').trim();
  return text || fallback;
}

function formatDate(value: unknown) {
  if (!value) return 'No registrado';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toISOString().slice(0, 10);
}

function formatMoney(value: unknown) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 'No registrado';
  return number.toLocaleString('es-MX', {
    style: 'currency',
    currency: 'MXN',
  });
}

async function findEmployeeCandidates(
  lookup: EmployeeLookup,
  role: ChatbotRole,
  actorUserId: number
) {
  const { where, params } = buildEmployeeWhereClause(
    lookup,
    role,
    actorUserId
  );
  const [rows] = await pool.query(
    { timeout: 8000, sql: `SELECT
       u.id,
       u.nombre,
       u.apellido,
       u.correo,
       u.fecha_ingreso,
       u.dias_vacaciones_disponibles,
       u.activo,
       u.created_at,
       u.updated_at,
       u.foto_perfil_url,
       u.credencial_url,
       r.nombre AS role
     FROM usuarios u
     JOIN roles r ON r.id = u.rol_id
     WHERE ${where}
     ORDER BY u.id DESC
     LIMIT 5` },
    params
  );

  return rows as any[];
}

async function getEmployeeOperationalData(userId: number, role: ChatbotRole, focus: EmployeeDataFocus) {
  const [permisos] = await pool.query(
    { timeout: 8000, sql: `SELECT modulo, habilitado
     FROM usuario_modulos
     WHERE usuario_id = ?
     ORDER BY modulo ASC` },
    [userId]
  );

  const permissions = permisos as Array<{ modulo: string; habilitado: number }>;
  const allowed = (module: string) => role === 'admin' || (role === 'empleado' && permissions.some(item => item.modulo === module && Number(item.habilitado) === 1));
  const wanted = (module: string) => (focus === 'general' || focus === module || (focus === 'contrato' && module === 'contratos')) && allowed(module);
  const read = async (enabled: boolean, sql: string) => enabled ? (await pool.query({ sql, timeout: 8000 }, [userId]))[0] as any[] : [];
  const [contratos, nominas, vacaciones, asistencias, incapacidades] = await Promise.all([
  read(wanted('contratos'),
    `SELECT id, tipo_contrato, salario_base, fecha_inicio, fecha_fin, estado, contrato_pdf_url
     FROM contratos
     WHERE usuario_id = ?
     ORDER BY (estado = 'activo') DESC, id DESC
     LIMIT 2`,
  ),
  read(wanted('nomina'),
    `SELECT id, salario_base, deducciones, bonos, total, estado, periodo_inicio, periodo_fin
     FROM nominas
     WHERE usuario_id = ?
     ORDER BY periodo_fin DESC, id DESC
     LIMIT 3`,
  ),
  read(wanted('vacaciones'),
    `SELECT id, dias_disponibles, dias_solicitados, fecha_inicio, fecha_fin, estado
     FROM vacaciones
     WHERE usuario_id = ?
     ORDER BY id DESC
     LIMIT 3`,
  ),
  read(wanted('asistencia'),
    `SELECT id, fecha, hora_entrada, hora_salida, estado, duracion_registrada_segundos
     FROM asistencias
     WHERE usuario_id = ?
     ORDER BY fecha DESC, id DESC
     LIMIT 5`,
  ),
  read(focus === 'general' || focus === 'incapacidades',
    `SELECT id, fecha_inicio, fecha_fin, dias_calculados, estado, created_at
     FROM incapacidades
     WHERE usuario_id = ?
     ORDER BY created_at DESC, id DESC
     LIMIT 3`,
  ),
  ]);

  return {
    permisos: permisos as any[],
    contratos: contratos as any[],
    nominas: nominas as any[],
    vacaciones: vacaciones as any[],
    asistencias: asistencias as any[],
    incapacidades: incapacidades as any[],
    blocked: ['contratos', 'nomina', 'vacaciones', 'asistencia'].filter(module => !allowed(module)),
  };
}

function buildAmbiguousEmployeeResponse(
  role: ChatbotRole,
  candidates: any[],
  channel: ChatbotChannel
): ChatbotResponse {
  return {
    asistente: ASSISTANT_NAME,
    categoria: 'Datos de empleado',
    titulo: 'Seleccion de empleado',
    intent: 'seleccion_empleado',
    confianza: 'media',
    respuesta:
      channel === 'mobile'
        ? 'Encontre mas de una coincidencia. Para darte datos exactos desde la app movil, dime el ID o correo del empleado.'
        : 'Encontre mas de una coincidencia. Para darte datos exactos desde el portal web, dime el ID o correo del empleado.',
    pasos: candidates.map((user) =>
      `ID ${user.id}: ${safeText(user.nombre)} ${safeText(user.apellido, '')} · ${safeText(user.correo)} · rol ${safeText(user.role)}`
    ),
    preguntas_seguimiento: [
      'Cual ID o correo quieres consultar?',
      'Quieres ver perfil general, contrato, asistencia o vacaciones?',
    ],
    acciones: [],
    sugerencias: getSuggestions(role),
    requiere_escalamiento: false,
    puede_crear_ticket: false,
  };
}

type EmployeeDataFocus =
  | 'general'
  | 'contrato'
  | 'nomina'
  | 'vacaciones'
  | 'asistencia'
  | 'incapacidades'
  | 'permisos';

function detectEmployeeDataFocus(message: string): EmployeeDataFocus {
  if (/contrato|contratos|pdf|documento laboral/.test(message)) return 'contrato';
  if (/nomina|nómina|recibo|pago|salario|sueldo/.test(message)) return 'nomina';
  if (/vacacion|vacaciones|dias disponibles|saldo/.test(message)) return 'vacaciones';
  if (/asistencia|entrada|salida|jornada|checador/.test(message)) return 'asistencia';
  if (/incapacidad|incapacidades|imss|comprobante/.test(message)) return 'incapacidades';
  if (/permiso|permisos|modulo|modulos|rol|roles/.test(message)) return 'permisos';

  return 'general';
}

function buildEmployeeResponse(
  role: ChatbotRole,
  channel: ChatbotChannel,
  user: any,
  data: {
    permisos: any[];
    contratos: any[];
    nominas: any[];
    vacaciones: any[];
    asistencias: any[];
    incapacidades: any[];
    blocked?: string[];
  },
  messageWithContext: string
): ChatbotResponse {
  const nombreCompleto = `${safeText(user.nombre)} ${safeText(user.apellido, '')}`.trim();
  const contrato = data.contratos[0];
  const nomina = data.nominas[0];
  const focus = detectEmployeeDataFocus(messageWithContext);
  const permisosActivos = data.permisos
    .filter((item) => Number(item.habilitado) === 1)
    .map((item) => item.modulo);
  const permisosInactivos = data.permisos
    .filter((item) => Number(item.habilitado) !== 1)
    .map((item) => item.modulo);
  const commonActions =
    role === 'admin'
      ? [
          {
            label: 'Usuarios en portal',
            target: '/portal/usuarios',
            scope: 'web' as const,
          },
          {
            label: 'Usuarios y permisos',
            target: 'AdminUsuarios',
            scope: 'mobile' as const,
          },
        ]
      : [];
  const baseEmployeeLine = `Empleado: ${nombreCompleto} · ID ${user.id} · correo ${safeText(user.correo)}.`;
  const module = focus === 'contrato' ? 'contratos' : focus;
  if (data.blocked?.includes(module)) return buildMaxResponse({
    categoria: 'Permisos', titulo: 'Módulo no habilitado', intent: 'consulta_modulo_restringido', confianza: 'alta',
    respuesta: `Tu sesión no tiene acceso al módulo ${module}. No consulté sus registros ni puedo habilitarlo desde el chat.`,
    pasos: ['Pide al administrador que revise los módulos habilitados de tu cuenta.'], sugerencias: ['Mis permisos', 'Qué puedes hacer'],
  });

  if (focus === 'contrato') {
    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: `Contrato de ${nombreCompleto}`,
      intent: 'consulta_empleado_contrato',
      confianza: 'alta',
      respuesta:
        contrato
          ? `Encontre contrato registrado para ${nombreCompleto}. Te dejo el estado permitido para tu sesion desde ${channel === 'mobile' ? 'la app movil' : 'el portal web'}.`
          : `No encontre contrato registrado para ${nombreCompleto} en los datos disponibles para tu sesion.`,
      pasos: [
        baseEmployeeLine,
        contrato
          ? `Contrato: ${safeText(contrato.tipo_contrato)} · estado ${safeText(contrato.estado)} · salario ${formatMoney(contrato.salario_base)} · vigencia ${formatDate(contrato.fecha_inicio)} a ${formatDate(contrato.fecha_fin)}.`
          : 'Contrato: no hay contrato registrado.',
        contrato?.contrato_pdf_url
          ? 'PDF: existe archivo de contrato asociado al expediente.'
          : 'PDF: no hay archivo de contrato asociado o no esta disponible.',
        'Si el contrato deberia existir, revisa Documentos o solicita regenerar/asociar el PDF al expediente correcto.',
      ],
      preguntas_seguimiento: [
        'Quieres revisar documentos del empleado?',
        'Quieres revisar permisos o estado del usuario?',
      ],
      acciones: commonActions,
      sugerencias: ['Documentos', 'Permisos', 'Incapacidades'],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (focus === 'incapacidades') {
    const incapacidadLines = data.incapacidades.length
      ? data.incapacidades.map((item) =>
          `#${item.id}: ${safeText(item.estado)} · ${formatDate(item.fecha_inicio)} a ${formatDate(item.fecha_fin)} · ${item.dias_calculados} dia(s).`
        )
      : ['No hay incapacidades recientes registradas para este empleado.'];

    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: `Incapacidades de ${nombreCompleto}`,
      intent: 'consulta_empleado_incapacidades',
      confianza: 'alta',
      respuesta:
        `Revise incapacidades recientes de ${nombreCompleto}. Si vas a aprobar o rechazar, usa estos datos solo como contexto y valida el comprobante antes de decidir.`,
      pasos: [baseEmployeeLine, ...incapacidadLines],
      preguntas_seguimiento: [
        'Quieres revisar el flujo para aprobar o rechazar?',
        'Quieres buscar otra incapacidad por folio?',
      ],
      acciones: commonActions,
      sugerencias: ['Aprobar incapacidad', 'Contrato', 'Asistencia'],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (focus === 'asistencia') {
    const attendanceLines = data.asistencias.length
      ? data.asistencias.map((item) =>
          `${formatDate(item.fecha)} · ${safeText(item.estado)} · entrada ${safeText(item.hora_entrada, 'N/A')} · salida ${safeText(item.hora_salida, 'N/A')}.`
        )
      : ['No hay registros recientes de asistencia para este empleado.'];

    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: `Asistencia de ${nombreCompleto}`,
      intent: 'consulta_empleado_asistencia',
      confianza: 'alta',
      respuesta:
        `Revise asistencia reciente de ${nombreCompleto}. Si hay un pendiente, conviene validar fecha, tipo de registro y evidencia antes de aprobar o rechazar.`,
      pasos: [baseEmployeeLine, ...attendanceLines],
      preguntas_seguimiento: [
        'Quieres revisar pendientes de asistencia?',
        'Quieres consultar contrato o permisos del empleado?',
      ],
      acciones: commonActions,
      sugerencias: ['Pendientes', 'Contrato', 'Permisos'],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (focus === 'vacaciones') {
    const vacationLines = data.vacaciones.length
      ? data.vacaciones.map((item) =>
          `#${item.id}: ${safeText(item.estado)} · ${formatDate(item.fecha_inicio)} a ${formatDate(item.fecha_fin)} · ${item.dias_solicitados} dia(s).`
        )
      : ['No hay solicitudes recientes de vacaciones para este empleado.'];

    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: `Vacaciones de ${nombreCompleto}`,
      intent: 'consulta_empleado_vacaciones',
      confianza: 'alta',
      respuesta:
        `Revise vacaciones de ${nombreCompleto}. El saldo visible es ${Number(user.dias_vacaciones_disponibles ?? 0)} dia(s); valida solicitudes aprobadas si el saldo no coincide.`,
      pasos: [baseEmployeeLine, ...vacationLines],
      preguntas_seguimiento: [
        'Quieres revisar calendario laboral?',
        'Quieres consultar incapacidades para descartar cruces?',
      ],
      acciones: commonActions,
      sugerencias: ['Calendario', 'Incapacidades', 'Asistencia'],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (focus === 'nomina') {
    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: `Nomina de ${nombreCompleto}`,
      intent: 'consulta_empleado_nomina',
      confianza: 'alta',
      respuesta:
        nomina
          ? `Encontre nomina reciente de ${nombreCompleto}. Te muestro el resumen permitido por tu sesion.`
          : `No encontre nomina reciente para ${nombreCompleto} en los datos disponibles para tu sesion.`,
      pasos: [
        baseEmployeeLine,
        nomina
          ? `Ultima nomina: periodo ${formatDate(nomina.periodo_inicio)} a ${formatDate(nomina.periodo_fin)} · estado ${safeText(nomina.estado)} · total ${formatMoney(nomina.total)}.`
          : 'Nomina: no hay registros recientes.',
        'Si falta un periodo, reporta periodo esperado, fecha de pago y empleado.',
      ],
      preguntas_seguimiento: [
        'Quieres revisar permisos de nomina?',
        'Quieres revisar contrato para comparar salario base?',
      ],
      acciones: commonActions,
      sugerencias: ['Contrato', 'Permisos', 'Nomina'],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (focus === 'permisos') {
    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: `Permisos de ${nombreCompleto}`,
      intent: 'consulta_empleado_permisos',
      confianza: 'alta',
      respuesta:
        `Revise rol y modulos de ${nombreCompleto}. Para modificar permisos, cambia solo los modulos necesarios y evita recrear la cuenta.`,
      pasos: [
        baseEmployeeLine,
        `Rol: ${safeText(user.role)} · estado: ${Number(user.activo) === 1 ? 'activo' : 'inactivo'}.`,
        permisosActivos.length
          ? `Modulos activos: ${permisosActivos.join(', ')}.`
          : 'Modulos activos: no hay permisos activos registrados.',
        permisosInactivos.length
          ? `Modulos desactivados: ${permisosInactivos.join(', ')}.`
          : 'Modulos desactivados: sin bloqueos registrados por modulo.',
      ],
      preguntas_seguimiento: [
        'Quieres cambiar rol o solo modulos?',
        'Quieres revisar el flujo para modificar permisos sin afectar la cuenta?',
      ],
      acciones: commonActions,
      sugerencias: ['Cambiar permisos', 'Contrato', 'Asistencia'],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  const pasos = [
    baseEmployeeLine,
    `Rol: ${safeText(user.role)} · estado: ${Number(user.activo) === 1 ? 'activo' : 'inactivo'} · ingreso: ${formatDate(user.fecha_ingreso)}.`,
    'Datos de contacto: ocultos por privacidad en el resumen general.',
    `Vacaciones disponibles: ${Number(user.dias_vacaciones_disponibles ?? 0)} dia(s).`,
    contrato
      ? `Contrato: ${safeText(contrato.tipo_contrato)} · estado ${safeText(contrato.estado)} · salario ${formatMoney(contrato.salario_base)} · vigencia ${formatDate(contrato.fecha_inicio)} a ${formatDate(contrato.fecha_fin)}.`
      : 'Contrato: no hay contrato registrado.',
    nomina
      ? `Ultima nomina: periodo ${formatDate(nomina.periodo_inicio)} a ${formatDate(nomina.periodo_fin)} · estado ${safeText(nomina.estado)} · total ${formatMoney(nomina.total)}.`
      : 'Nomina: no hay registros recientes.',
    permisosActivos.length
      ? `Modulos activos: ${permisosActivos.join(', ')}.`
      : 'Modulos activos: no hay permisos activos registrados.',
    permisosInactivos.length
      ? `Modulos desactivados: ${permisosInactivos.join(', ')}.`
      : 'Modulos desactivados: sin bloqueos registrados por modulo.',
  ];

  if (data.vacaciones.length) {
    pasos.push(
      `Vacaciones recientes: ${data.vacaciones
        .map((item) => `#${item.id} ${safeText(item.estado)} ${formatDate(item.fecha_inicio)}-${formatDate(item.fecha_fin)} (${item.dias_solicitados} dia(s))`)
        .join(' | ')}.`
    );
  }

  if (data.asistencias.length) {
    pasos.push(
      `Asistencia reciente: ${data.asistencias
        .map((item) => `${formatDate(item.fecha)} ${safeText(item.estado)} entrada ${safeText(item.hora_entrada, 'N/A')} salida ${safeText(item.hora_salida, 'N/A')}`)
        .join(' | ')}.`
    );
  }

  if (data.incapacidades.length) {
    pasos.push(
      `Incapacidades recientes: ${data.incapacidades
        .map((item) => `#${item.id} ${safeText(item.estado)} ${formatDate(item.fecha_inicio)}-${formatDate(item.fecha_fin)} (${item.dias_calculados} dia(s))`)
        .join(' | ')}.`
    );
  }

  return {
    asistente: ASSISTANT_NAME,
    categoria: 'Datos de empleado',
    titulo: `Resumen de ${nombreCompleto}`,
    intent: 'consulta_empleado',
    confianza: 'alta',
    respuesta:
      channel === 'mobile'
        ? `Encontre el expediente de ${nombreCompleto}. Te doy el resumen permitido para tu sesion desde la app movil.`
        : `Encontre el expediente de ${nombreCompleto}. Te doy el resumen permitido para tu sesion desde el portal web.`,
    pasos: pasos.filter(line => {
      const block = data.blocked || [];
      return !(block.includes('contratos') && /^Contrato:/.test(line)) &&
        !(block.includes('nomina') && /^(?:Ultima nomina|Nomina):/.test(line)) &&
        !(block.includes('vacaciones') && /^Vacaciones/.test(line)) &&
        !(block.includes('asistencia') && /^Asistencia/.test(line));
    }).concat(data.blocked?.length ? [`Módulos no habilitados: ${data.blocked.join(', ')}. No se consultaron sus registros.`] : []),
    preguntas_seguimiento: [
      'Quieres revisar solo contrato, nomina, vacaciones, asistencia o incapacidades?',
      role === 'admin'
        ? 'Quieres abrir Usuarios y permisos para ajustar rol o modulos?'
        : 'Quieres que revise algun dato de tu propio perfil?',
    ],
    acciones: commonActions,
    sugerencias: [
      'Contrato',
      'Nomina',
      'Vacaciones',
      'Asistencia',
    ],
    requiere_escalamiento: false,
    puede_crear_ticket: false,
  };
}

async function buildEmployeeDataResponse(
  data: ChatbotRuntimeRequest,
  role: ChatbotRole,
  channel: ChatbotChannel,
  messageWithContext: string
): Promise<ChatbotResponse | null> {
  let lookup = extractEmployeeLookup(messageWithContext);
  const selfRequest = /\b(mi|mis|me quedan?|tengo|propio)\b/.test(messageWithContext) &&
    /saldo|disponible|cuantos|consulta|muestra|dame|resumen|datos|permisos|historial|ultim|recibo/.test(messageWithContext) &&
    !/\b(como|donde|registrar|escanear|solicitar|crear)\b/.test(messageWithContext);
  if (selfRequest && !lookup && Number(data.usuarioId) > 0) lookup = { id: Number(data.usuarioId) };

  if (!isEmployeeDataIntent(messageWithContext) && !selfRequest) {
    if (!shouldAskEmployeeIdentifier(messageWithContext)) {
      return null;
    }

    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: 'Falta identificar al empleado',
      intent: 'solicitar_identificador_empleado',
      confianza: 'media',
      respuesta:
        channel === 'mobile'
          ? 'Puedo ayudarte a consultar datos de empleado desde la app movil, pero necesito identificarlo con precision para no mostrar informacion equivocada.'
          : 'Puedo ayudarte a consultar datos de empleado desde el portal web, pero necesito identificarlo con precision para no mostrar informacion equivocada.',
      pasos: [
        'Escribe el ID del empleado si lo tienes.',
        'Tambien puedes usar su correo institucional.',
        'Si solo tienes el nombre, escribe nombre y apellido completos.',
      ],
      preguntas_seguimiento: [
        'Cual es el ID, correo o nombre completo del empleado?',
      ],
      acciones: [],
      sugerencias: [
        'Buscar por ID',
        'Buscar por correo',
        'Buscar por nombre',
      ],
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (!lookup) {
    return null;
  }

  const actorUserId = Number(data.usuarioId);
  if (!canQueryEmployeeData(role, actorUserId)) {
    return null;
  }

  const restricted = () => buildMaxResponse({ categoria: 'Permisos', titulo: 'Consulta de datos propios', intent: 'consulta_tercero_restringida', confianza: 'alta',
    respuesta: 'Solo puedo consultar tus propios datos con los permisos de tu sesión. No puedo confirmar información de otra persona.', pasos: ['Para tus datos, escribe «consulta mis permisos», «mi saldo de vacaciones» o «mi última nómina».'] });
  if (role !== 'admin' && lookup.id && lookup.id !== actorUserId) return restricted();

  const candidates = await findEmployeeCandidates(lookup, role, actorUserId);

  if (candidates.length === 0) {
    return {
      asistente: ASSISTANT_NAME,
      categoria: 'Datos de empleado',
      titulo: 'Empleado no encontrado',
      intent: 'consulta_empleado_sin_resultado',
      confianza: 'media',
      respuesta:
        'No encontre un empleado con ese dato. Para buscarlo necesito ID, correo o nombre completo tal como esta registrado.',
      pasos: [
        'Intenta con el correo institucional del empleado.',
        'O usa el ID del usuario si lo tienes disponible.',
        'Si estas buscando a otra persona y no eres admin, Max no puede mostrar datos de terceros.',
      ],
      preguntas_seguimiento: [
        'Cual es el correo o ID del empleado?',
      ],
      acciones: [],
      sugerencias: getSuggestions(role),
      requiere_escalamiento: false,
      puede_crear_ticket: false,
    };
  }

  if (candidates.length > 1) {
    return buildAmbiguousEmployeeResponse(role, candidates, channel);
  }

  const [user] = candidates;
  if (role !== 'admin' && ((lookup.correo && compactText(lookup.correo) !== compactText(user.correo)) ||
    (lookup.nombre && !compactText(`${user.nombre} ${user.apellido}`).includes(compactText(lookup.nombre))))) return restricted();
  const operationalData = await getEmployeeOperationalData(Number(user.id), role, detectEmployeeDataFocus(messageWithContext));

  return buildEmployeeResponse(
    role,
    channel,
    user,
    operationalData,
    messageWithContext
  );
}

export function obtenerSugerenciasChatbot(role?: string | null) {
  const normalizedRole = normalizeRole(role);
  return getSuggestions(normalizedRole);
}

export function responderChatbot(data: {
  role?: string | null;
  mensaje?: string | null;
  historial?: ChatbotMessageContext[];
  canal?: string | null;
}): ChatbotResponse {
  const role = normalizeRole(data.role);
  const channel = normalizeChannel(data.canal);
  const rawMessage = String(data.mensaje || '').trim();
  const mensaje = compactText(rawMessage);
  const messageWithContext = buildMaxIntentMessage(
    rawMessage,
    data.historial
  );

  if (!mensaje) {
    throw new AppError('El mensaje es obligatorio', 400);
  }

  if (
    isAffirmativeMessage(mensaje) &&
    hasRecentTicketConfirmation(data.historial)
  ) {
    return buildTicketAlreadyCreatedResponse(role, channel);
  }

  const confirmsTicket =
    isAffirmativeMessage(mensaje) && hasRecentTicketOffer(data.historial);

  if (isTicketRequestMessage(mensaje) || confirmsTicket) {
    return buildTicketContextResponse(
      role,
      channel,
      rawMessage,
      data.historial,
      confirmsTicket
    );
  }

  if (!isEmployeeDataIntent(messageWithContext)) {
    const currentKnowledge = answerProductQuestion({ mensaje: rawMessage, role, canal: channel, historial: data.historial });
    if (currentKnowledge) return currentKnowledge;
  }

  const conversational = buildConversationResponse(role, mensaje, channel);
  if (conversational) {
    return conversational;
  }

  const adminIntent = hasAny(messageWithContext, [
    'administro usuarios',
    'usuarios y permisos',
    'invitar administrador',
    'nuevo administrador',
    'agregar administrador',
    'crear administrador',
    'mandar invitacion',
    'enviar invitacion',
    'invitar usuario',
    'aprobar asistencia',
    'rechazar asistencia',
    'verificar credencial',
    'credencial qr',
    'revision admin',
    'autorizar terminal',
  ]);

  if (adminIntent && role !== 'admin') {
    return buildUnauthorizedAdminResponse(role);
  }

  const entries = KNOWLEDGE_BASE.filter((entry) =>
    canUseEntry(entry, role) || (role === 'admin' && entry.id === 'asistencia-empleado' && /(?:mi asistencia|registrar mi|marcar mi|escaneo.*qr)/.test(mensaje))
  );

  const resolvedEntryId = resolveDirectEntryId(messageWithContext);
  const directEntryId = role === 'admin' && resolvedEntryId === 'asistencia-empleado' && !/(?:mi asistencia|registrar mi|marcar mi|escaneo.*qr)/.test(mensaje) ? 'asistencia-admin' : resolvedEntryId;

  const ranked = entries
    .map((entry) => ({
      entry,
      score:
        scoreEntry(entry, mensaje) * 2 +
        scoreEntry(entry, messageWithContext) +
        (entry.id === directEntryId ? 120 : 0),
    }))
    .sort((a, b) => b.score - a.score);

  const best = ranked[0];

  if (!best || best.score <= 8) {
    return buildFallbackResponse(role, channel);
  }

  const isProblem = hasAny(messageWithContext, PROBLEM_WORDS);
  const confidence = confidenceFromScore(best.score);

  return {
    asistente: ASSISTANT_NAME,
    categoria: best.entry.categoria,
    titulo: best.entry.titulo,
    intent: best.entry.categoria === 'Acceso' || isProblem ? 'diagnostico' : confidence === 'baja' ? 'escalamiento' : 'orientacion',
    confianza: confidence,
    respuesta: buildNaturalAnswer(
      best.entry,
      isProblem,
      confidence,
      channel,
      messageWithContext
    ),
    pasos: buildOperationalSteps(best.entry, messageWithContext, channel),
    preguntas_seguimiento: adaptFollowUpQuestions(
      best.entry.preguntas_seguimiento,
      channel
    ),
    acciones: best.entry.acciones,
    sugerencias: best.entry.preguntas_seguimiento.length
      ? adaptFollowUpQuestions(best.entry.preguntas_seguimiento, channel)
      : getSuggestions(role),
    requiere_escalamiento: confidence === 'baja',
    puede_crear_ticket: confidence === 'baja' || best.entry.id === 'soporte',
  };
}

export async function responderChatbotConDatos(
  data: ChatbotRuntimeRequest
): Promise<ChatbotResponse> {
  const role = normalizeRole(data.role);
  const channel = normalizeChannel(data.canal);
  const rawMessage = String(data.mensaje || '').trim();
  const messageWithContext = buildMaxIntentMessage(
    rawMessage,
    data.historial
  );

  if (!rawMessage) {
    throw new AppError('El mensaje es obligatorio', 400);
  }

  const photoReport = await answerMissingPhotoQuery({ ...data, mensaje: rawMessage, role, canal: channel });
  if (photoReport) return photoReport;

  if (!isEmployeeDataIntent(messageWithContext)) {
    const currentKnowledge = answerProductQuestion({ mensaje: rawMessage, role, canal: channel, historial: data.historial });
    if (currentKnowledge) return currentKnowledge;
  }

  if (isProjectKnowledgeIntent(compactText(rawMessage))) {
    return buildProjectKnowledgeResponse(role, channel, rawMessage);
  }

  const isOperationalIncapacityFlow =
    /incapacidades?|incapacidad/.test(messageWithContext) &&
    /pendiente|pendientes|revisar|revision|aprobar|rechazar/.test(messageWithContext) &&
    !/correo|id\s*\d+|informacion|datos|perfil|resumen|detalle|estatus|estado|expediente/.test(messageWithContext);

  if (isOperationalIncapacityFlow) {
    return responderChatbot(data);
  }

  let employeeDataResponse;
  try {
    employeeDataResponse = await buildEmployeeDataResponse(data, role, channel, messageWithContext);
  } catch {
    throw new AppError('No pude confirmar la consulta de datos en este momento. No he cambiado ningún registro. Intenta de nuevo más tarde o abre el módulo correspondiente.', 503);
  }

  if (employeeDataResponse) {
    return employeeDataResponse;
  }

  return responderChatbot(data);
}

export async function crearTicketDesdeChatbot(data: {
  usuario_id: number;
  mensaje: string;
  respuesta: ChatbotResponse;
}) {
  const mensaje = String(data.mensaje || '').trim();

  if (!mensaje) {
    throw new AppError('El mensaje es obligatorio', 400);
  }

  return crearTicketSoporte({
    usuario_id: data.usuario_id,
    categoria: 'Chatbot SMART RH',
    prioridad: data.respuesta.requiere_escalamiento ? 'media' : 'baja',
    titulo: `Consulta con Max: ${data.respuesta.categoria}`.slice(
      0,
      120
    ),
    descripcion: buildMaxTicketDescription(mensaje, data.respuesta),
    metadata: {
      origen: 'max_chatbot',
      asistente: ASSISTANT_NAME,
      categoria_respuesta: data.respuesta.categoria,
      intent: data.respuesta.intent,
      confianza: data.respuesta.confianza,
      requiere_escalamiento: data.respuesta.requiere_escalamiento,
    },
  });
}
