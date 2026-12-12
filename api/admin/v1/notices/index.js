import { handleAdmin } from '../../../../lib/admin.js';
export const GET = (req) => handleAdmin(req, 'notices');
export const POST = (req) => handleAdmin(req, 'notices');
