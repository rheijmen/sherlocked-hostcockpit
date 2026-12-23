import { handleAdmin } from '../../../lib/admin.js';
export const GET = (req) => handleAdmin(req, 'integrations');
