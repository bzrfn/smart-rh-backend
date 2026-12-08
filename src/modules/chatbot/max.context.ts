import type { ChatbotMessageContext } from './chatbot.types.js';
import { isOperationalFlowIntent } from './max.intent.js';
import { extractEmployeeLookup, isEmployeeDataIntent } from './max.entities.js';

function compactText(value?: string | null) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export function buildMaxContextMessage(
  message: string,
  historial?: ChatbotMessageContext[]
) {
  const recentContext = (historial || [])
    .slice(-4)
    .map((item) => item.text)
    .filter(Boolean)
    .map(compactText)
    .join(' ');

  return compactText([recentContext, message].filter(Boolean).join(' '));
}

function isEmployeeLookupContinuation(message: string) {
  return (
    /^(?:id\s*#?\s*)?\d{1,8}$/.test(message) ||
    /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(message) ||
    /^(?:su\s+)?correo\s+(?:es|seria|sería)\s+[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(message) ||
    /^(?:el\s+)?id\s+(?:es|seria|sería)\s*\d{1,8}$/.test(message)
  );
}

export function buildMaxIntentMessage(
  message: string,
  historial?: ChatbotMessageContext[]
) {
  const currentMessage = compactText(message);

  // A newly supplied identifier must override older people and assistant text.
  if (/^(?:id\s*#?\s*)?\d{1,8}$/.test(currentMessage)) {
    const id = currentMessage.match(/\d+/)?.[0];
    const last = [...(historial || [])].reverse().find(item => item.author === 'user' && isEmployeeDataIntent(compactText(item.text)));
    const focus = compactText(last?.text).match(/contrato|nomina|vacaciones|asistencia|incapacidades|permisos/)?.[0] || 'datos';
    return `consulta ${focus} del empleado id ${id}`;
  }

  // Follow up about the last explicitly identified person; never use a client
  // supplied assistant answer as an identity or as evidence of authorization.
  if (/^(?:y\s+)?(?:su|sus|el de|la de|y\s+(?:el|la))\b/.test(currentMessage) || /^(?:contrato|nomina|vacaciones|asistencia|incapacidades|permisos)[?.!]*$/.test(currentMessage)) {
    const last = [...(historial || [])].slice(-10).reverse().find(item => item.author === 'user' && isEmployeeDataIntent(compactText(item.text)));
    const lookup = last && extractEmployeeLookup(compactText(last.text));
    if (lookup) return `consulta ${currentMessage} ${lookup.id ? `empleado id ${lookup.id}` : lookup.correo ? lookup.correo : `del empleado llamado ${lookup.nombre}`}`;
  }

  if (!historial?.length) {
    return currentMessage;
  }

  if (isOperationalFlowIntent(currentMessage)) {
    return currentMessage;
  }

  if (!isEmployeeLookupContinuation(currentMessage)) {
    if (/^(ya |sigue |aun |todavia |eso |no aparece|no se muestra|el registro|la solicitud|y si |pero )/.test(currentMessage)) {
      const previous = [...historial].reverse().find(item => item.author === 'user' && isOperationalFlowIntent(compactText(item.text)));
      if (previous) return compactText(`${previous.text} ${message}`);
    }
    return currentMessage;
  }

  return buildMaxContextMessage(message, historial);
}
