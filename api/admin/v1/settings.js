import { handleAdmin } from '../../../lib/admin.js';
export const GET = (req) => handleAdmin(req, 'settings');
export const PUT = (req) => handleAdmin(req, 'settings');
