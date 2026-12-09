import { handleAdmin } from '../../../../lib/admin.js';
export const DELETE = (req) => handleAdmin(req, 'notice');
export const GET = (req) => handleAdmin(req, 'notice');
