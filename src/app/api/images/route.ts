import { api, json, readBytes } from '@/lib/http';
import { MAX_IMAGE_BYTES } from '@/lib/constants';
import { saveImage } from '@/lib/images';

// The request body is the image file itself.
export const POST = api(async (req, user) => json(await saveImage(user, await readBytes(req, MAX_IMAGE_BYTES)), 201));
