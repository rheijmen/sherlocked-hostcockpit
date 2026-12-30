import { handleAdmin } from '../../../lib/admin.js';
export const GET = (req) => handleAdmin(req, 'game-messages');
export const PUT = (req) => handleAdmin(req, 'game-messages');
