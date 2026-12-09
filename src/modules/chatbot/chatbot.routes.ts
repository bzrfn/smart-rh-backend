import { Router } from 'express';
import { requireRole } from '../../middlewares/requireRole.js';
import { authJwt } from '../../middlewares/authJwt.js';
import {
  responderChatbotController,
  descargarPersonasSinFotoController,
  eliminarConversacionMaxController,
  sugerenciasChatbotController,
} from './chatbot.controller.js';

export const chatbotRoutes = Router();

chatbotRoutes.get(
  '/sugerencias',
  authJwt,
  sugerenciasChatbotController
);

chatbotRoutes.post(
  '/mensaje',
  authJwt,
  responderChatbotController
);

chatbotRoutes.delete('/conversaciones/:id', authJwt, eliminarConversacionMaxController);
chatbotRoutes.delete('/conversaciones', authJwt, eliminarConversacionMaxController);

chatbotRoutes.get('/reportes/personas-sin-foto.pdf', authJwt, requireRole('admin'), descargarPersonasSinFotoController);
