import { handleAdmin } from '../../../../lib/admin.js';
export const GET = (req) => handleAdmin(req, 'notice');
export const PATCH = (req) => handleAdmin(req, 'notice');
export const DELETE = (req) => handleAdmin(req, 'notice');
